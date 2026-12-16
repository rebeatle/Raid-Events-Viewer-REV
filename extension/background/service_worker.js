/**
 * Service worker — coordinador central de la extensión.
 *
 * Es el único contexto con acceso cross-origin y a chrome.* en background:
 * todo fetch a raid-helper.xyz sale de acá (las páginas son chrome-extension://
 * y tendrían CORS si llamaran directo).
 *
 * Mensajes soportados (ver modules/constants.js):
 *   RH_TOKEN_CAPTURED  (content script)  → verifica, guarda y notifica
 *   RH_VERIFICAR       (config)          → {ok, servidores} | {ok:false, error}
 *   RH_EVENTOS         (dashboard)       → {ok, eventos, fallidos, vacios, diagnostico}
 *   RH_REINTENTAR      (dashboard)       → {ok, eventos, fallidos, vacios, diagnostico}
 *   RH_DETALLE         (dashboard)       → {ok, detalle} | {ok:false, error}
 *   RH_ALARM_SYNC      (dashboard)       → {ok, programadas}
 *   RH_ALARM_CONFIG    (config)          → {ok, minutos, programadas}
 *   RH_WOW_EXPORT      (dashboard)       → {ok, ...} | {ok:false, motivo}
 *
 * Además, una alarma propia (`rhv_refresh`, cada 15 min) ejecuta el mismo
 * pipeline de eventos + alarmas + exportación sin depender del dashboard.
 */

import { MSG, STORAGE_KEYS, ALARM, CACHE, DETALLE, REFRESH_MS } from '../modules/constants.js';
import { get, set, remove } from '../modules/storage.js';
import { normalizarToken } from '../modules/token.js';
import {
  obtenerServidoresUsuario,
  obtenerTodosLosEventos,
  obtenerDetalleEvento,
} from '../modules/api_rhv.js';
import {
  buildDataLuaConStats,
  decidirExportacion,
  planearDetalles,
  prepararEventos,
  prepararFallidos,
  siguienteGeneratedAt,
  MOTIVO,
  MAX_EVENTOS,
  ROSTER_SCOPE,
} from '../modules/wow_export.js';
import {
  leerCarpeta,
  consultarPermiso,
  esCarpetaValida,
  escribirDataLua,
} from '../modules/wow_fs.js';

const NOTIF_ID = 'rhv_token_capturado';
const NOTIF_PERMISO = 'rhv_permiso_carpeta';

/** Tokens que se están verificando ahora mismo (evita verificaciones duplicadas). */
const enVerificacion = new Set();

// ── Ciclo de vida ────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(({ reason }) => {
  console.info(`[RHV] Extensión ${reason === 'install' ? 'instalada' : 'actualizada'}.`);
  arrancar().catch(err => console.error('[RHV] Error en el arranque:', err));
});

chrome.runtime.onStartup.addListener(() => {
  // Al iniciar Chrome el permiso de la carpeta puede haberse perdido: avisar una vez.
  arrancar({ notificarPermiso: true }).catch(err => console.error('[RHV] Error en el arranque:', err));
});

/**
 * Arranque común (instalación, actualización o inicio de Chrome).
 * Reprograma alarmas, deja activo el refresco de fondo y avisa si falta permiso.
 * @param {{notificarPermiso?: boolean}} [opciones]
 */
async function arrancar({ notificarPermiso = false } = {}) {
  await programarRefresh();
  await reprogramarAlarmas();

  const permiso = await revisarPermisoCarpeta();
  if (notificarPermiso && permiso.necesita) {
    await notificarPermisoCarpeta();
  }

  // No esperar 15 minutos para la primera exportación tras reiniciar Chrome.
  await refrescarEnSegundoPlano({ motivo: 'startup' });
}

// ── Notificaciones ───────────────────────────────────────────────
chrome.notifications.onClicked.addListener((id) => {
  if (id === NOTIF_ID) {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/dashboard.html') });
    chrome.notifications.clear(id);
    return;
  }

  if (id === NOTIF_PERMISO) {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/dashboard.html?wow=1') });
    chrome.notifications.clear(id);
    return;
  }

  // Alarma de raid: abrir el dashboard con el modal de esa raid.
  if (id.startsWith(ALARM.NOTIF_PREFIX)) {
    const raidId = id.slice(ALARM.NOTIF_PREFIX.length);
    chrome.tabs.create({
      url: chrome.runtime.getURL(`pages/dashboard.html?raid=${encodeURIComponent(raidId)}`),
    });
    chrome.notifications.clear(id);
  }
});

// ── Alarmas ──────────────────────────────────────────────────────
chrome.alarms.onAlarm.addListener((alarm) => {
  // Refresco de fondo: eventos + alarmas de raids + exportación, sin pestaña abierta.
  if (alarm?.name === ALARM.REFRESH_NAME) {
    refrescarEnSegundoPlano({ motivo: 'alarm' }).catch(err => {
      console.error('[RHV] Error en el refresco de fondo:', err);
    });
    return;
  }

  if (!alarm?.name?.startsWith(ALARM.NAME_PREFIX)) return;
  manejarAlarmaRaid(alarm.name).catch(err => {
    console.error('[RHV] Error procesando alarma de raid:', err);
  });
});

// ── Caché de guilds ──────────────────────────────────────────────

/**
 * Huella no reversible del token para invalidar la caché si el token cambia.
 * No se guarda el token dos veces: alcanza con detectar que es otro.
 * @param {string} token
 * @returns {string}
 */
function fingerprintToken(token) {
  let h = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16)}:${token.length}`;
}

async function guardarCacheGuildas(token, servidores) {
  await set(STORAGE_KEYS.GUILDS_CACHE, {
    fp: fingerprintToken(token),
    servidores,
    ts: Date.now(),
  });
}

/**
 * Devuelve la lista de servidores del usuario, desde la caché si sigue vigente.
 * @param {string} token
 * @returns {Promise<{servidores: Array, desdeCache: boolean}>}
 */
async function obtenerServidoresConCache(token) {
  const fp = fingerprintToken(token);
  const cache = await get(STORAGE_KEYS.GUILDS_CACHE);

  if (
    cache &&
    cache.fp === fp &&
    Array.isArray(cache.servidores) &&
    cache.servidores.length &&
    Date.now() - Number(cache.ts) < CACHE.GUILDS_TTL_MS
  ) {
    return { servidores: cache.servidores, desdeCache: true };
  }

  const servidores = await obtenerServidoresUsuario(token);
  if (servidores.length) await guardarCacheGuildas(token, servidores);
  return { servidores, desdeCache: false };
}

// ── Mensajería ───────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message?.type;

  // La captura es fire-and-forget: se responde al instante y se procesa aparte.
  if (type === MSG.TOKEN_CAPTURED) {
    sendResponse({ ok: true });
    manejarTokenCapturado(message.token).catch(err => {
      console.error('[RHV] Error procesando token capturado:', err);
    });
    return false;
  }

  if (!Object.values(MSG).includes(type)) {
    console.warn('[RHV] Mensaje desconocido:', type);
    sendResponse({ ok: false, error: 'mensaje_desconocido' });
    return false;
  }

  // Respuesta asíncrona: hay que devolver true para mantener el canal abierto.
  (async () => {
    try {
      sendResponse(await manejarMensaje(type, message));
    } catch (err) {
      console.error(`[RHV] Error en ${type}:`, err);
      sendResponse({ ok: false, error: 'error_interno' });
    }
  })();
  return true;
});

/**
 * Router de mensajes con respuesta.
 * @param {string} type
 * @param {object} msg
 */
async function manejarMensaje(type, msg) {
  switch (type) {
    case MSG.VERIFICAR: {
      // Tolera que la página mande la línea completa {"accessToken":"..."}.
      const token = normalizarToken(msg.token);
      if (!token) return { ok: false, error: 'token_vacio' };

      const servidores = await obtenerServidoresUsuario(token);
      if (!servidores.length) return { ok: false, error: 'token_invalido' };

      return { ok: true, servidores, token };
    }

    case MSG.EVENTOS: {
      const token = String(msg.accessToken ?? '').trim();
      const apiKey = String(msg.apiKey ?? '').trim() || null;
      if (!token) return { ok: false, error: 'token_vacio' };
      return cargarEventos(token, apiKey);
    }

    case MSG.REINTENTAR: {
      const token = String(msg.accessToken ?? '').trim();
      const apiKey = String(msg.apiKey ?? '').trim() || null;
      const nombres = Array.isArray(msg.fallidos) ? msg.fallidos : [];

      if (!token || !nombres.length) return { ok: true, eventos: [], fallidos: [], vacios: [], diagnostico: [] };

      // Port de /api/reintentar: re-resuelve nombres → ids y consulta solo esos.
      // Usa la caché: un reintento a los 5 s no debe repetir el AUTH.
      const { servidores: todos } = await obtenerServidoresConCache(token);
      if (!todos.length) return { ok: true, eventos: [], fallidos: nombres, vacios: [], diagnostico: [] };

      const pendientes = new Set(nombres);
      const aReintentar = todos.filter(g => pendientes.has(g.name));

      if (!aReintentar.length) return { ok: true, eventos: [], fallidos: [], vacios: [], diagnostico: [] };

      const { eventos, fallidos, vacios, diagnostico } = await obtenerTodosLosEventos(aReintentar, token, apiKey);
      return { ok: true, eventos, fallidos, vacios, diagnostico };
    }

    case MSG.DETALLE: {
      const token = String(msg.accessToken ?? '').trim();
      const raidId = String(msg.raidId ?? '').trim();
      if (!token || !raidId) return { ok: false, error: 'datos_incompletos' };

      const detalle = await obtenerDetalleEvento(raidId, token);
      if (!detalle) return { ok: false, error: 'detalle_no_disponible' };

      return { ok: true, detalle };
    }

    case MSG.ALARM_SYNC: {
      const raids = Array.isArray(msg.raids) ? msg.raids : [];
      return sincronizarAlarmas(raids);
    }

    case MSG.ALARM_CONFIG: {
      const minutos = normalizarMinutos(msg.minutos);
      await set(STORAGE_KEYS.ALARM_MIN, minutos);
      const programadas = await reprogramarAlarmas();
      return { ok: true, minutos, programadas };
    }

    case MSG.WOW_EXPORT:
      return exportarDataLua(msg);

    default:
      return { ok: false, error: 'mensaje_desconocido' };
  }
}

/**
 * Pipeline de eventos compartido por el dashboard (RH_EVENTOS) y el refresco de
 * fondo. Devuelve el mismo contrato que ya consume la UI.
 * @param {string} token
 * @param {string|null} apiKey
 */
async function cargarEventos(token, apiKey) {
  const { servidores, desdeCache } = await obtenerServidoresConCache(token);
  if (!servidores.length) return { ok: false, error: 'token_expirado' };

  const { eventos, fallidos, vacios, diagnostico } = await obtenerTodosLosEventos(servidores, token, apiKey);

  // Con caché, un token vencido no se nota en el AUTH. Si fallaron todos los
  // servidores, se revalida el token para no mostrar "servidores caídos".
  // Los vacíos no cuentan como fallidos: respondieron, solo no tienen raids.
  if (desdeCache && fallidos.length === servidores.length) {
    const frescos = await obtenerServidoresUsuario(token);
    if (!frescos.length) {
      await remove(STORAGE_KEYS.GUILDS_CACHE);
      return { ok: false, error: 'token_expirado' };
    }
    await guardarCacheGuildas(token, frescos);
  }

  return { ok: true, eventos, fallidos, vacios, diagnostico, totalServidores: servidores.length };
}

/**
 * Verifica un token capturado y, si es válido, lo guarda y notifica.
 * El sitio repite accessToken en cada POST events/, así que se deduplica
 * contra el token guardado y contra las verificaciones en curso.
 * @param {string} tokenRaw
 */
async function manejarTokenCapturado(tokenRaw) {
  const token = normalizarToken(tokenRaw);
  if (!token || enVerificacion.has(token)) return;

  // Se marca antes del primer await para que dos capturas simultáneas del mismo
  // token no disparen dos verificaciones ni dos notificaciones.
  enVerificacion.add(token);
  try {
    const guardado = await get(STORAGE_KEYS.TOKEN);
    if (guardado === token) return;

    const servidores = await obtenerServidoresUsuario(token);
    if (!servidores.length) {
      console.info('[RHV] Token capturado inválido; se descarta.');
      return;
    }

    await set(STORAGE_KEYS.TOKEN, token);
    await notificarCaptura(servidores.length);
    console.info(`[RHV] Token guardado (${servidores.length} servidor/es).`);
  } finally {
    enVerificacion.delete(token);
  }
}

/**
 * Notificación de éxito. El idioma se lee de storage (el SW no usa i18n.js
 * porque ese módulo toca `document`).
 * @param {number} nServidores
 */
async function notificarCaptura(nServidores) {
  let lang = null;
  try {
    lang = await get(STORAGE_KEYS.LANG);
  } catch (err) {
    console.warn('[RHV] No se pudo leer el idioma:', err);
  }
  const es = lang !== 'en';

  try {
    await chrome.notifications.create(NOTIF_ID, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('static/icons/icon128.png'),
      title: es ? 'Token capturado ✅' : 'Token captured ✅',
      message: es
        ? `${nServidores} servidor(es) disponible(s). Abrí el dashboard para ver tus eventos.`
        : `${nServidores} server(s) available. Open the dashboard to see your events.`,
      priority: 1,
    });
  } catch (err) {
    console.warn('[RHV] No se pudo mostrar la notificación:', err);
  }
}

// ── Alarmas de raids ─────────────────────────────────────────────

/**
 * Normaliza la anticipación configurada: 0 = desactivada, 1..1440 minutos.
 * @param {unknown} valor
 * @returns {number}
 */
function normalizarMinutos(valor) {
  const n = Math.floor(Number(valor));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(ALARM.MAX_MINUTOS, Math.max(ALARM.MIN_MINUTOS, n));
}

/**
 * Convierte la lista mínima que manda el dashboard en un mapa por raidId.
 * Solo guarda lo necesario para construir la notificación.
 * @param {Array<{raidId:string, unixtime:number, title?:string, server?:string}>} raids
 */
function construirMapaAlarmas(raids) {
  const mapa = {};
  for (const r of raids) {
    const raidId = String(r?.raidId ?? '').trim();
    const unixtime = parseInt(r?.unixtime, 10);
    if (!raidId || !Number.isFinite(unixtime)) continue;
    mapa[raidId] = {
      unixtime,
      title:  String(r?.title  ?? ''),
      server: String(r?.server ?? ''),
    };
  }
  return mapa;
}

/**
 * Guarda el mapa de raids y reprograma todas las alarmas.
 * La llama el dashboard tras cada carga o reintento exitoso.
 * @param {Array<object>} raids
 */
async function sincronizarAlarmas(raids) {
  const mapa = construirMapaAlarmas(raids);
  await set(STORAGE_KEYS.ALARM_RAIDS, mapa);
  await limpiarAvisados(mapa);
  const programadas = await reprogramarAlarmas(mapa);
  return { ok: true, programadas };
}

/**
 * Borra los avisos ya emitidos que ya no corresponden (raid cancelada,
 * reprogramada o pasada) para que el storage no crezca sin control.
 * @param {object} mapa
 */
async function limpiarAvisados(mapa) {
  const avisados = (await get(STORAGE_KEYS.ALARM_AVISADOS)) || {};
  const ahora = Date.now();
  const limpio = {};

  for (const [raidId, unixtime] of Object.entries(avisados)) {
    const raid = mapa[raidId];
    if (raid && raid.unixtime === unixtime && raid.unixtime * 1000 > ahora) {
      limpio[raidId] = unixtime;
    }
  }

  await set(STORAGE_KEYS.ALARM_AVISADOS, limpio);
}

/**
 * Borra y recrea las alarmas de raids según la anticipación actual.
 * Las raids cuya ventana de aviso ya pasó no se programan (evita avisos
 * inmediatos al abrir el dashboard).
 * @param {object} [mapaExistente]
 * @returns {Promise<number>} cantidad de alarmas programadas
 */
async function reprogramarAlarmas(mapaExistente) {
  const mapa = mapaExistente || (await get(STORAGE_KEYS.ALARM_RAIDS)) || {};
  const minutos = normalizarMinutos(await get(STORAGE_KEYS.ALARM_MIN));

  const existentes = await chrome.alarms.getAll();
  for (const a of existentes) {
    if (a.name.startsWith(ALARM.NAME_PREFIX)) await chrome.alarms.clear(a.name);
  }

  if (!minutos) return 0;

  const ahora = Date.now();
  const pendientes = [];

  for (const [raidId, raid] of Object.entries(mapa)) {
    const startMs = Number(raid.unixtime) * 1000;
    if (!Number.isFinite(startMs)) continue;

    const fireAt = startMs - minutos * 60_000;
    if (fireAt <= ahora) continue;

    pendientes.push({ raidId, fireAt });
  }

  // Las más próximas primero, hasta el límite de alarmas de Chrome.
  pendientes.sort((a, b) => a.fireAt - b.fireAt);
  for (const { raidId, fireAt } of pendientes.slice(0, ALARM.MAX_ALARMAS)) {
    chrome.alarms.create(ALARM.NAME_PREFIX + raidId, { when: fireAt });
  }

  return Math.min(pendientes.length, ALARM.MAX_ALARMAS);
}

/**
 * Handler de una alarma de raid: muestra la notificación una sola vez.
 * @param {string} nombre
 */
async function manejarAlarmaRaid(nombre) {
  const raidId = nombre.slice(ALARM.NAME_PREFIX.length);
  const mapa = (await get(STORAGE_KEYS.ALARM_RAIDS)) || {};
  const raid = mapa[raidId];
  if (!raid) return;

  const startMs = Number(raid.unixtime) * 1000;
  const ahora = Date.now();
  if (!Number.isFinite(startMs) || startMs <= ahora) return; // la raid ya empezó

  const minutos = normalizarMinutos(await get(STORAGE_KEYS.ALARM_MIN));
  if (!minutos) return;

  const avisados = (await get(STORAGE_KEYS.ALARM_AVISADOS)) || {};
  if (avisados[raidId] === raid.unixtime) return;

  let lang = null;
  try {
    lang = await get(STORAGE_KEYS.LANG);
  } catch (err) {
    console.warn('[RHV] No se pudo leer el idioma:', err);
  }
  const es = lang !== 'en';
  const falta = Math.max(1, Math.round((startMs - ahora) / 60_000));
  const hora = formatHoraLocal(startMs);

  try {
    await chrome.notifications.create(ALARM.NOTIF_PREFIX + raidId, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('static/icons/icon128.png'),
      title: es ? `Raid en ${falta} min` : `Raid in ${falta} min`,
      message: `${raid.title || (es ? 'Raid sin título' : 'Untitled raid')} · ${raid.server || '?'} · ${hora}`,
      priority: 2,
    });

    avisados[raidId] = raid.unixtime;
    await set(STORAGE_KEYS.ALARM_AVISADOS, avisados);
  } catch (err) {
    console.warn('[RHV] No se pudo mostrar la alarma de raid:', err);
  }
}

/**
 * Hora local HH:MM para el cuerpo de la notificación.
 * @param {number} ms
 */
function formatHoraLocal(ms) {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

// ── Exportación a WoW ────────────────────────────────────────────

/** Versión de la extensión para el campo `source` (solo informativo). */
function versionExtension() {
  try {
    return chrome.runtime.getManifest?.().version || '';
  } catch {
    return '';
  }
}

/**
 * Traduce el error de la File System Access API a un motivo estable para la UI.
 * @param {unknown} err
 * @returns {string}
 */
function motivoErrorFs(err) {
  switch (err?.name) {
    case 'NotFoundError':
    case 'TypeMismatchError':
      return MOTIVO.FOLDER_INVALID; // carpeta movida, borrada o ya no es la del addon
    case 'NotAllowedError':
    case 'SecurityError':
      return MOTIVO.NEEDS_PERMISSION;
    case 'QuotaExceededError':
    case 'NoModificationAllowedError':
    case 'InvalidModificationError':
    default:
      return MOTIVO.WRITE_FAILED;
  }
}

/**
 * Guarda el último error sin perder la última exportación correcta, para que el
 * dashboard pueda mostrar "última exportación: hh:mm" y el motivo del fallo.
 * @param {string} codigo
 */
async function registrarErrorExport(codigo) {
  const previo = (await get(STORAGE_KEYS.WOW_STATE)) || {};
  await set(STORAGE_KEYS.WOW_STATE, {
    lastOk: previo.lastOk ?? null,
    lastError: { code: codigo, at: Date.now() },
  });
}

// ── Detalle/roster (opcional) ────────────────────────────────────

/** Lee la caché de detalles `{raidId: {at, detalle}}` de storage. */
async function leerCacheDetalles() {
  try {
    const cache = await get(STORAGE_KEYS.WOW_DETAIL_CACHE);
    return cache && typeof cache === 'object' ? cache : {};
  } catch (err) {
    console.warn('[RHV] No se pudo leer la caché de detalles:', err);
    return {};
  }
}

/** Deja en la caché solo los detalles de raids vigentes, los más recientes. */
function podarCacheDetalles(cache, idsVigentes) {
  const vigentes = new Set(Array.isArray(idsVigentes) ? idsVigentes : []);
  return Object.entries(cache || {})
    .filter(([id, entrada]) => vigentes.has(id) && entrada?.detalle)
    .sort((a, b) => (Number(b[1]?.at) || 0) - (Number(a[1]?.at) || 0))
    .slice(0, DETALLE.MAX_CACHE)
    .reduce((acc, [id, entrada]) => { acc[id] = entrada; return acc; }, {});
}

/**
 * Pide detalles con concurrencia acotada. Un fallo se omite: la raid se exporta
 * sin `detail` y se reintenta en un pase posterior.
 * @param {string[]} ids
 * @param {string} token
 * @returns {Promise<Object<string,object>>}
 */
async function pedirDetalles(ids, token) {
  const salida = {};
  let siguiente = 0;

  const trabajadores = Array.from({ length: Math.min(DETALLE.CONCURRENCIA, ids.length) }, async () => {
    while (siguiente < ids.length) {
      const id = ids[siguiente];
      siguiente += 1;
      const detalle = await obtenerDetalleEvento(id, token);
      if (detalle) salida[id] = detalle;
    }
  });

  await Promise.all(trabajadores);
  return salida;
}

/**
 * Resuelve los detalles de la exportación: reutiliza la caché y pide a la API
 * solo lo que falta, con tope por pase. Sin token o con el roster apagado
 * devuelve vacío (la exportación sigue, solo sin `detail`).
 *
 * @param {Array<object>} eventosMapeados eventos ya normalizados por `prepararEventos`
 * @param {string} token
 */
async function resolverDetalles(eventosMapeados, token) {
  let habilitado = false;
  let scope = ROSTER_SCOPE.MINE;

  try {
    habilitado = Boolean(await get(STORAGE_KEYS.WOW_ROSTER));
    scope = (await get(STORAGE_KEYS.WOW_ROSTER_SCOPE)) === ROSTER_SCOPE.ALL
      ? ROSTER_SCOPE.ALL
      : ROSTER_SCOPE.MINE;
  } catch (err) {
    console.warn('[RHV] No se pudo leer la configuración del roster:', err);
    return { detalles: {}, pedidos: 0, pendientes: 0, objetivo: 0 };
  }

  if (!habilitado || !token) return { detalles: {}, pedidos: 0, pendientes: 0, objetivo: 0 };

  const cache = await leerCacheDetalles();
  const plan = planearDetalles(eventosMapeados, {
    scope,
    cache,
    ahoraMs: Date.now(),
    limite: DETALLE.POR_PASE,
  });

  const detalles = { ...plan.usar };
  if (!plan.pedir.length) {
    return { detalles, pedidos: 0, pendientes: plan.pendientes, objetivo: plan.objetivo };
  }

  const nuevos = await pedirDetalles(plan.pedir, token);
  const at = Date.now();
  for (const [id, detalle] of Object.entries(nuevos)) {
    detalles[id] = detalle;
    cache[id] = { at, detalle };
  }

  try {
    await set(
      STORAGE_KEYS.WOW_DETAIL_CACHE,
      podarCacheDetalles(cache, eventosMapeados.map(ev => ev.id)),
    );
  } catch (err) {
    console.warn('[RHV] No se pudo guardar la caché de detalles:', err);
  }

  return {
    detalles,
    pedidos: Object.keys(nuevos).length,
    pendientes: Math.max(0, plan.pendientes - Object.keys(nuevos).length),
    objetivo: plan.objetivo,
  };
}

/**
 * Escribe `Data.lua` si la configuración y el resultado del refresco lo permiten.
 * Lo llama el dashboard después de cada carga completa o reintento con datos
 * fusionados. El handle vive en IndexedDB y el SW escribe sin pestaña abierta.
 *
 * @param {object} msg
 * @param {Array<object>} [msg.eventos]
 * @param {Array<string>} [msg.fallidos]
 * @param {number} [msg.totalServidores]
 */
async function exportarDataLua(msg) {
  const eventos = Array.isArray(msg.eventos) ? msg.eventos : [];
  const fallidos = Array.isArray(msg.fallidos) ? msg.fallidos : [];
  const totalServidores = Number(msg.totalServidores) || 0;

  let habilitado = false;
  let handle = null;
  let permiso = 'prompt';

  try {
    habilitado = Boolean(await get(STORAGE_KEYS.WOW_ENABLED));
  } catch (err) {
    console.warn('[RHV] No se pudo leer el interruptor de exportación:', err);
    return { ok: false, motivo: MOTIVO.DISABLED };
  }
  // Desactivado: ni siquiera se toca IndexedDB.
  if (!habilitado) return { ok: false, motivo: MOTIVO.DISABLED };

  try {
    handle = await leerCarpeta();
    if (handle) permiso = await consultarPermiso(handle);
  } catch (err) {
    console.warn('[RHV] No se pudo leer la carpeta del addon:', err);
    return { ok: false, motivo: MOTIVO.NO_FOLDER };
  }

  const decision = decidirExportacion({
    habilitado,
    hayCarpeta: Boolean(handle),
    permiso,
    totalServidores,
    fallidos,
  });

  if (!decision.exportar) {
    // Los motivos que el usuario puede resolver se guardan para que el dashboard
    // explique por qué no se actualizó el archivo. Sin carpeta/desactivado no se
    // registra nada: el panel ya lo muestra por configuración.
    if (decision.motivo === MOTIVO.ALL_FAILED || decision.motivo === MOTIVO.NEEDS_PERMISSION) {
      await registrarErrorExport(decision.motivo).catch(() => {});
    }
    return { ok: false, motivo: decision.motivo };
  }

  const ahoraSeg = Math.floor(Date.now() / 1000);
  const anterior = Number(await get(STORAGE_KEYS.WOW_GEN)) || 0;
  const generatedAt = siguienteGeneratedAt(anterior, ahoraSeg);
  const stats = prepararEventos(eventos, generatedAt);

  // Detalle/roster: se pide después de decidir exportar (no se gasta API si no
  // se va a escribir) y antes de generar el archivo.
  let token = '';
  try {
    token = String((await get(STORAGE_KEYS.TOKEN)) ?? '').trim();
  } catch (err) {
    console.warn('[RHV] No se pudo leer el token para el roster:', err);
  }
  const roster = await resolverDetalles(stats.eventos, token);

  let generado;
  try {
    generado = buildDataLuaConStats({
      eventos,
      fallidos,
      totalServidores,
      version: versionExtension(),
      detalles: roster.detalles,
      ahoraSeg: generatedAt,
    });
  } catch (err) {
    console.error('[RHV] No se pudo generar Data.lua:', err);
    await registrarErrorExport(MOTIVO.WRITE_FAILED).catch(() => {});
    return { ok: false, motivo: MOTIVO.WRITE_FAILED };
  }

  const texto = generado.texto;

  try {
    if (!(await esCarpetaValida(handle))) {
      await registrarErrorExport(MOTIVO.FOLDER_INVALID);
      return { ok: false, motivo: MOTIVO.FOLDER_INVALID };
    }

    const { bytes, ms } = await escribirDataLua(handle, texto);

    // Persistir después de escribir: si el SW muere entre medio, el próximo
    // generatedAt se recalcula igual mayor que el guardado.
    await set(STORAGE_KEYS.WOW_GEN, generatedAt);

    const lastOk = {
      at: Date.now(),
      generatedAt,
      events: stats.eventos.length,
      failed: prepararFallidos(fallidos).length,
      total: totalServidores,
      roster: generado.stats.detalles,
      bytes,
      ms,
    };
    await set(STORAGE_KEYS.WOW_STATE, { lastOk, lastError: null });

    const extras = [
      stats.descartados ? `${stats.descartados} descartados` : '',
      stats.duplicados ? `${stats.duplicados} duplicados` : '',
      stats.recortados ? `${stats.recortados} recortados (tope ${MAX_EVENTOS})` : '',
      generado.stats.detalles ? `${generado.stats.detalles} con roster` : '',
      roster.pendientes ? `${roster.pendientes} detalle(s) pendientes` : '',
      generado.stats.detallesRecortados ? `${generado.stats.detallesRecortados} detalle(s) recortados` : '',
      generado.stats.rosterRecortados ? `${generado.stats.rosterRecortados} anotado(s) recortados` : '',
      generado.stats.descripcionesRecortadas ? `${generado.stats.descripcionesRecortadas} descripción(es) recortadas` : '',
      generado.stats.detallesOmitidos ? `${generado.stats.detallesOmitidos} detalle(s) vacíos` : '',
    ].filter(Boolean).join(', ');
    console.info(
      `[RHV] Data.lua exportado: ${lastOk.events} evento(s), ${bytes} bytes, ${ms} ms` +
      (extras ? ` · ${extras}` : ''),
    );

    return { ok: true, ...lastOk };
  } catch (err) {
    const motivo = motivoErrorFs(err);
    console.warn('[RHV] No se pudo exportar Data.lua:', err?.name ?? err);
    await registrarErrorExport(motivo).catch(() => {});
    return { ok: false, motivo };
  }
}

// ── Refresco en segundo plano ───────────────────────────────────

/**
 * Deja programado el refresco de fondo. Chrome puede borrar las alarmas al
 * reiniciarse, así que se recrea en onInstalled/onStartup.
 */
function programarRefresh() {
  chrome.alarms.create(ALARM.REFRESH_NAME, { periodInMinutes: ALARM.REFRESH_MIN });
}

/**
 * Convierte los eventos en la lista mínima que consume `sincronizarAlarmas`.
 * Mismo criterio que el dashboard: solo raids futuras donde está anotado.
 * @param {Array<object>} eventos
 */
function raidsParaAlarmas(eventos) {
  return (Array.isArray(eventos) ? eventos : [])
    .filter(ev => ev?._anotado === true)
    .filter(ev => Number(ev?.unixtime) * 1000 > Date.now())
    .map(ev => ({
      raidId:   String(ev?.raidId ?? ''),
      unixtime: parseInt(ev?.unixtime, 10),
      title:    String(ev?.displayTitle ?? ev?.title ?? ''),
      server:   String(ev?._servidor ?? ''),
    }))
    .filter(r => r.raidId && Number.isFinite(r.unixtime));
}

/**
 * Refresca eventos y, si corresponde, exporta Data.lua y reprograma las
 * alarmas de raids sin depender de una pestaña abierta.
 *
 * Se salta el pase si no hay consumidores (exportación desactivada y alarma de
 * raids apagada) o si el dashboard está abierto y ya está refrescando.
 *
 * @param {{motivo?: 'startup'|'alarm'}} [opciones]
 */
async function refrescarEnSegundoPlano({ motivo = 'alarm' } = {}) {
  let token = '';
  let apiKey = '';
  let wowEnabled = false;
  let alarmMin = 0;
  let dashboardSeen = 0;

  try {
    token         = String((await get(STORAGE_KEYS.TOKEN))  ?? '').trim();
    apiKey        = String((await get(STORAGE_KEYS.APIKEY)) ?? '').trim();
    wowEnabled    = Boolean(await get(STORAGE_KEYS.WOW_ENABLED));
    alarmMin      = normalizarMinutos(await get(STORAGE_KEYS.ALARM_MIN));
    dashboardSeen = Number(await get(STORAGE_KEYS.DASHBOARD_SEEN)) || 0;
  } catch (err) {
    console.warn('[RHV] No se pudo leer el estado para el refresco de fondo:', err);
    return { ok: false, motivo: 'storage' };
  }

  if (!token) return { ok: false, motivo: 'sin_token' };
  if (!wowEnabled && !alarmMin) return { ok: false, motivo: 'sin_consumidores' };

  // El dashboard abierto refresca por su cuenta: no duplicar el gasto de API.
  // Margen de 1 min para que, al cerrarlo, el próximo pase no quede demasiado lejos.
  if (motivo === 'alarm' && Date.now() - dashboardSeen < REFRESH_MS - 60_000) {
    return { ok: false, motivo: 'dashboard_activo' };
  }

  // Exportación activa con el permiso perdido: si la alarma de raids está
  // apagada, no hay razón para gastar el fetch.
  if (wowEnabled && !alarmMin) {
    const permiso = await revisarPermisoCarpeta();
    if (permiso.necesita) return { ok: false, motivo: MOTIVO.NEEDS_PERMISSION };
  }

  const data = await cargarEventos(token, apiKey || null);
  if (!data.ok) {
    try {
      await set(STORAGE_KEYS.REFRESH_STATE, {
        at: Date.now(),
        motivo,
        ok: false,
        error: data.error || 'error',
      });
    } catch (err) {
      console.warn('[RHV] No se pudo guardar el estado del refresco:', err);
    }
    console.warn(`[RHV] Refresco de fondo (${motivo}) sin datos: ${data.error || 'error'}`);
    return { ok: false, motivo: data.error || 'error' };
  }

  // Mantener las alarmas de raids al día aunque el dashboard esté cerrado.
  await sincronizarAlarmas(raidsParaAlarmas(data.eventos)).catch(err => {
    console.warn('[RHV] No se pudieron sincronizar las alarmas de fondo:', err);
  });

  let exportacion = null;
  if (wowEnabled) {
    exportacion = await exportarDataLua({
      eventos:         data.eventos,
      fallidos:        data.fallidos,
      totalServidores: data.totalServidores,
    });
  }

  const estado = {
    at: Date.now(),
    motivo,
    ok: true,
    events: data.eventos.length,
    failed: data.fallidos.length,
    empty: data.vacios.length,
    total: data.totalServidores,
    exported: exportacion?.ok === true,
    exportMotivo: exportacion && !exportacion.ok ? exportacion.motivo : null,
  };

  try {
    await set(STORAGE_KEYS.REFRESH_STATE, estado);
  } catch (err) {
    console.warn('[RHV] No se pudo guardar el estado del refresco:', err);
  }

  console.info(
    `[RHV] Refresco de fondo (${motivo}): ${estado.events}/${estado.total} evento(s)` +
    ` · ${estado.failed} fallido(s)` +
    (wowEnabled ? ` · exportación ${estado.exported ? 'ok' : `no (${estado.exportMotivo})`}` : ''),
  );

  return { ok: true, ...estado };
}

/**
 * Revisa el permiso de la carpeta del addon y refleja el problema en el badge.
 * @returns {Promise<{necesita:boolean, hayCarpeta:boolean, permiso:string}>}
 */
async function revisarPermisoCarpeta() {
  let habilitado = false;
  let handle = null;
  let permiso = 'prompt';

  try {
    habilitado = Boolean(await get(STORAGE_KEYS.WOW_ENABLED));
    if (habilitado) {
      handle = await leerCarpeta();
      if (handle) permiso = await consultarPermiso(handle);
    }
  } catch (err) {
    console.warn('[RHV] No se pudo verificar el permiso de la carpeta:', err);
  }

  const necesita = habilitado && Boolean(handle) && permiso !== 'granted';
  actualizarBadgePermiso(necesita);

  if (necesita) {
    await registrarErrorExport(MOTIVO.NEEDS_PERMISSION).catch(() => {});
  }

  return { necesita, hayCarpeta: Boolean(handle), permiso };
}

/** Badge "!" en el icono mientras falte el permiso de la carpeta. */
function actualizarBadgePermiso(mostrar) {
  try {
    chrome.action?.setBadgeText?.({ text: mostrar ? '!' : '' })?.catch?.(() => {});
    if (mostrar) {
      chrome.action?.setBadgeBackgroundColor?.({ color: '#d97706' })?.catch?.(() => {});
    }
  } catch (err) {
    console.warn('[RHV] No se pudo actualizar el badge:', err);
  }
}

/** Aviso único al iniciar Chrome si el permiso de la carpeta ya no está. */
async function notificarPermisoCarpeta() {
  let lang = null;
  try {
    lang = await get(STORAGE_KEYS.LANG);
  } catch (err) {
    console.warn('[RHV] No se pudo leer el idioma:', err);
  }
  const es = lang !== 'en';

  try {
    await chrome.notifications.create(NOTIF_PERMISO, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('static/icons/icon128.png'),
      title: es ? 'REV: reconectá la carpeta del addon' : 'REV: reconnect the addon folder',
      message: es
        ? 'Chrome no conservó el permiso para escribir Data.lua. Abrí REV, tocá "Reconectar carpeta" y elegí "Dar siempre acceso".'
        : 'Chrome did not keep the permission to write Data.lua. Open REV, click "Reconnect folder" and choose "Always allow".',
      priority: 2,
    });
  } catch (err) {
    console.warn('[RHV] No se pudo mostrar el aviso de permiso:', err);
  }
}
