/**
 * api_rhv.js — port de rhv-webapp/api.py.
 *
 * Todas las llamadas salen del service worker (único contexto con host_permissions
 * y sin CORS). AUTH/AGENDA/DETALLE siguen normalizando los errores a valores vacíos.
 * EVENTS no: distingue "respondió sin eventos" de "no respondió" (ver
 * obtenerEventosServidor), porque de eso dependen los reintentos y el estado del dashboard.
 */

import { ENDPOINTS, TIMEOUTS, MAX_WORKERS, RETRY } from './constants.js';

/** URL con el placeholder reemplazado y encodeado. */
function buildUrl(template, value) {
  return template.replace(/\{[a-z_]+\}/i, encodeURIComponent(String(value)));
}

/** Espera asíncrona; 0 se resuelve en el próximo tick. */
function dormir(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** ¿Conviene reintentar dentro del mismo pase? Solo 429 y 5xx. */
function esReintentable(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

/**
 * Espera indicada por `Retry-After` (segundos o fecha HTTP).
 * @returns {number|null} ms a esperar, o null si no conviene reintentar en el pase
 */
function esperarAntesDeReintentar(res) {
  const raw = res.headers?.get?.('retry-after');
  if (!raw) return RETRY.BASE_MS;

  const segundos = Number(raw);
  let ms;
  if (Number.isFinite(segundos) && segundos >= 0) {
    ms = segundos * 1000;
  } else {
    const fecha = Date.parse(raw);
    if (!Number.isFinite(fecha)) return RETRY.BASE_MS;
    ms = Math.max(0, fecha - Date.now());
  }

  return ms > RETRY.MAX_RETRY_AFTER_MS ? null : ms;
}

/**
 * Libera `{guilds:[{id,name,premium}]}`.
 * @returns {Promise<Array<{id:string,name:string,premium:boolean}>>} [] si falla
 */
export async function obtenerServidoresUsuario(accessToken) {
  try {
    const res = await fetch(buildUrl(ENDPOINTS.AUTH, accessToken), {
      signal: AbortSignal.timeout(TIMEOUTS.AUTH),
    });
    if (!res.ok) return [];

    const data = await res.json();
    const guilds = Array.isArray(data?.guilds) ? data.guilds : [];

    return guilds.map(g => ({
      id: String(g.id),
      name: g.name ?? String(g.id),
      premium: Boolean(g.premium),
    }));
  } catch (err) {
    console.warn('[RHV] AUTH falló:', err?.message ?? err);
    return [];
  }
}

/**
 * Eventos de un servidor.
 *
 * `ok:true` significa que el servidor respondió: `events` puede ser `[]` (no tiene
 * raids) y eso NO es un fallo. `ok:false` cubre timeout, red, HTTP no-2xx y JSON roto.
 * Un 429/5xx se reintenta una vez dentro del pase (RETRY.INTENTOS_EXTRA), respetando
 * `Retry-After` con cap; el timeout no se reintenta acá.
 *
 * @param {string|number} serverId
 * @param {string} accessToken
 * @returns {Promise<{ok:boolean, events:Array, status:number, ms:number, error:string|null, intentos:number}>}
 */
export async function obtenerEventosServidor(serverId, accessToken) {
  const inicio = Date.now();
  let intentos = 0;
  let ultimo = { status: 0, error: 'red' };

  while (intentos <= RETRY.INTENTOS_EXTRA) {
    intentos += 1;
    try {
      const res = await fetch(ENDPOINTS.EVENTS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serverid: serverId, accessToken }),
        signal: AbortSignal.timeout(TIMEOUTS.EVENTS), // señal nueva en cada intento
      });

      if (!res.ok) {
        ultimo = { status: res.status, error: `http_${res.status}` };

        const espera = intentos <= RETRY.INTENTOS_EXTRA && esReintentable(res.status)
          ? esperarAntesDeReintentar(res)
          : null;
        if (espera === null) break; // sin reintento (o Retry-After por encima del cap)

        console.warn(`[RHV] EVENTS ${res.status} (server ${serverId}); reintento en ${espera} ms`);
        await dormir(espera);
        continue;
      }

      let data;
      try {
        data = await res.json();
      } catch (err) {
        return { ok: false, events: [], status: res.status, ms: Date.now() - inicio, error: 'json_invalido', intentos };
      }

      if (!Array.isArray(data?.events)) {
        return { ok: false, events: [], status: res.status, ms: Date.now() - inicio, error: 'json_invalido', intentos };
      }

      return { ok: true, events: data.events, status: res.status, ms: Date.now() - inicio, error: null, intentos };
    } catch (err) {
      // TimeoutError = AbortSignal vencido; el resto es red/parse.
      const error = err?.name === 'TimeoutError' ? 'timeout' : 'red';
      return { ok: false, events: [], status: 0, ms: Date.now() - inicio, error, intentos };
    }
  }

  return { ok: false, events: [], status: ultimo.status, ms: Date.now() - inicio, error: ultimo.error, intentos };
}

/**
 * Agenda del usuario: mapa {raidId: item} de eventos futuros donde está anotado.
 * @returns {Promise<Record<string, object>>} {} si no hay apiKey o falla
 */
export async function obtenerIdsMiAgenda(apiKey) {
  if (!apiKey) return {};

  const ahora = Math.floor(Date.now() / 1000);
  try {
    const res = await fetch(buildUrl(ENDPOINTS.AGENDA, apiKey), {
      signal: AbortSignal.timeout(TIMEOUTS.AGENDA),
    });
    if (!res.ok) return {};

    const datos = await res.json();
    if (!Array.isArray(datos)) return {};

    const mapa = {};
    for (const evento of datos) {
      if (Number(evento?.startTime ?? 0) > ahora) {
        mapa[String(evento.id)] = evento;
      }
    }
    return mapa;
  } catch (err) {
    console.warn('[RHV] AGENDA falló:', err?.message ?? err);
    return {};
  }
}

/**
 * Detalle completo de un evento.
 * @returns {Promise<object|null>} null si falla
 */
export async function obtenerDetalleEvento(raidId, accessToken) {
  try {
    const res = await fetch(buildUrl(ENDPOINTS.DETALLE, raidId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken }),
      signal: AbortSignal.timeout(TIMEOUTS.DETALLE),
    });
    if (!res.ok) return null;

    return await res.json();
  } catch (err) {
    console.warn('[RHV] DETALLE falló:', err?.message ?? err);
    return null;
  }
}

/**
 * Ejecuta `fn` sobre `items` con un máximo de `limite` en vuelo,
 * preservando el orden. Equivale a ThreadPoolExecutor(max_workers=4).
 * @template T, R
 * @param {T[]} items
 * @param {number} limite
 * @param {(item: T, index: number) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
async function mapConLimite(items, limite, fn) {
  const resultados = new Array(items.length);
  let siguiente = 0;

  const workers = Array.from({ length: Math.min(limite, items.length) }, async () => {
    while (true) {
      const i = siguiente;
      siguiente += 1;
      if (i >= items.length) return;
      try {
        resultados[i] = await fn(items[i], i);
      } catch (err) {
        console.warn('[RHV] Worker falló:', err?.message ?? err);
        resultados[i] = undefined;
      }
    }
  });

  await Promise.all(workers);
  return resultados;
}

/**
 * Consulta todos los servidores en paralelo (máx. 4) y arma la lista unificada.
 * Port de obtener_todos_los_eventos: descarta pasados, inyecta _servidor/_anotado/_signup
 * y ordena por unixtime.
 *
 * `fallidos` son solo los servidores que no respondieron; `vacios` los que respondieron
 * sin eventos. `diagnostico` deja status/duración/motivo por servidor para depurar.
 *
 * @param {Array<{id:string,name:string}>} servidores
 * @param {string} accessToken
 * @param {string|null} apiKey
 * @returns {Promise<{eventos: Array, fallidos: string[], vacios: string[], diagnostico: Array}>}
 */
export async function obtenerTodosLosEventos(servidores, accessToken, apiKey = null) {
  const ahora = Math.floor(Date.now() / 1000);

  // La agenda se pide en paralelo con los servidores (no altera el resultado).
  const [miAgenda, resultados] = await Promise.all([
    obtenerIdsMiAgenda(apiKey),
    mapConLimite(servidores, MAX_WORKERS, (guild) => obtenerEventosServidor(guild.id, accessToken)),
  ]);

  const todos = [];
  const fallidos = [];
  const vacios = [];
  const diagnostico = [];

  servidores.forEach((guild, i) => {
    // mapConLimite devuelve undefined solo si el worker lanzó: se cuenta como fallo interno.
    const r = resultados[i] ?? { ok: false, events: [], status: 0, ms: 0, error: 'interno', intentos: 0 };

    diagnostico.push({
      servidor: guild.name,
      id: guild.id,
      ok: r.ok,
      status: r.status,
      ms: r.ms,
      error: r.error,
      intentos: r.intentos,
    });

    if (!r.ok) {
      fallidos.push(guild.name);
      return;
    }
    if (!r.events.length) {
      vacios.push(guild.name); // respondió: no es un fallo
      return;
    }

    for (const ev of r.events) {
      if (Number(ev?.unixtime ?? 0) > ahora) {
        const raidId = String(ev.raidId ?? '');
        const signupInfo = miAgenda[raidId];
        const signupLista = Array.isArray(signupInfo?.signUps) ? signupInfo.signUps : [];

        ev._servidor = guild.name;
        ev._anotado = Boolean(signupInfo);
        ev._signup = signupLista.length ? signupLista[0] : null;

        todos.push(ev);
      }
    }
  });

  // Diagnóstico sin ruido: resumen visible, detalle por servidor solo en nivel "Verbose".
  console.info(`[RHV] eventos: ${servidores.length} servidor(es) · ${vacios.length} sin eventos · ${fallidos.length} sin respuesta`);
  for (const d of diagnostico) {
    const estado = d.ok ? `ok ${d.status}` : `falló ${d.error}`;
    console.debug(`[RHV] ${d.servidor}: ${estado} · ${d.ms} ms · ${d.intentos} intento/s`);
  }
  for (const nombre of fallidos) {
    const d = diagnostico.find(x => x.servidor === nombre);
    if (d) {
      console.warn(`[RHV] ${d.servidor} falló: ${d.error} (status ${d.status}, ${d.ms} ms, ${d.intentos} intento/s)`);
    }
  }

  todos.sort((a, b) => Number(a.unixtime) - Number(b.unixtime));
  return { eventos: todos, fallidos, vacios, diagnostico };
}
