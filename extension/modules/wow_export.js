/**
 * wow_export.js — genera `Data.lua` para el addon de WoW (Parte A del SPEC).
 *
 * Funciones puras y sin `chrome.*` para poder probarlas en Node. El contrato
 * exacto está en `Docs/DATA_FORMAT.md` del addon; acá solo se produce el texto.
 *
 * La pieza crítica es `serializarStringLua`: los títulos vienen de Discord y
 * WoW **ejecuta** el archivo, así que una cadena mal escapada sería inyección
 * de código Lua dentro del juego.
 *
 * Nota sobre `id`: se escribe siempre como string. Si la API de Raid Helper
 * entregara el id como número JSON de 19 dígitos, `JSON.parse` ya lo habría
 * redondeado antes de llegar acá; el valor sigue siendo estable entre
 * exportaciones (no rompe el diff del addon), pero no se puede recuperar el
 * original. Por eso el contrato exige id string.
 */

export const DATA_SCHEMA = 1;

/** Tope del contrato (los más próximos primero). */
export const MAX_EVENTOS = 500;

/** Longitudes máximas del contrato. */
export const LIMITES = {
  title: 120,
  server: 60,
  leader: 60,
  url: 300,
  source: 40,
  id: 40,
};

/** El addon tolera hasta 30 min de retraso; más viejo se descarta. */
export const GRACIA_PASADO_SEG = 30 * 60;

/**
 * Detalle/roster (propuesta `PROPUESTA_DETALLE_ROSTER.md` del addon).
 * Los topes son del contrato: el addon asume que nunca llegan más.
 */
export const MAX_DETALLE_EVENTOS = 100;

export const LIMITES_DETALLE = {
  description: 500,
  roster: 60,
  name: 40,
  class: 20,
  spec: 30,
  role: 20,
  status: 12,
  note: 80,
};

/** Un detalle más viejo que esto se vuelve a pedir a la API. */
export const DETALLE_TTL_MS = 30 * 60 * 1000;

/** Cuántos detalles nuevos se piden por pase (el resto queda para el siguiente). */
export const MAX_DETALLE_POR_PASE = 10;

/** Alcance del roster: solo las raids del usuario o todas las exportadas. */
export const ROSTER_SCOPE = { MINE: 'mine', ALL: 'all' };

/**
 * Deja el texto como UTF-8 válido: los pares sustitutos sueltos de JS no se
 * pueden escribir en UTF-8 y producirían un archivo corrupto.
 * @param {unknown} valor
 * @returns {string}
 */
export function normalizarUtf8(valor) {
  const texto = String(valor ?? '');
  return new TextDecoder('utf-8', { fatal: false }).decode(new TextEncoder().encode(texto));
}

/**
 * Recorta por puntos de código (no por unidades UTF-16) para no partir emojis.
 * @param {unknown} valor
 * @param {number} maximo
 * @returns {string}
 */
export function recortar(valor, maximo) {
  const texto = normalizarUtf8(valor);
  const puntos = Array.from(texto);
  return puntos.length > maximo ? puntos.slice(0, maximo).join('') : texto;
}

/**
 * Serializa un string como literal Lua 5.1 entre comillas dobles.
 *
 * Reglas 1-5 de DATA_FORMAT.md: escapa `\`, `"`, salto de línea, retorno y
 * tabulador; cualquier control (<32 o 127) va como `\ddd` decimal. No usa `\u`
 * ni `\x` (Lua 5.1 no los entiende) y deja el resto del UTF-8 tal cual.
 *
 * @param {unknown} valor
 * @returns {string} literal listo para el archivo, con comillas incluidas
 */
export function serializarStringLua(valor) {
  const texto = normalizarUtf8(valor);
  let salida = '"';

  for (const caracter of texto) {
    const codigo = caracter.codePointAt(0);

    if (caracter === '\\') salida += '\\\\';
    else if (caracter === '"') salida += '\\"';
    else if (caracter === '\n') salida += '\\n';
    else if (caracter === '\r') salida += '\\r';
    else if (caracter === '\t') salida += '\\t';
    else if (codigo < 32 || codigo === 127) salida += '\\' + String(codigo).padStart(3, '0');
    else salida += caracter;
  }

  return salida + '"';
}

/**
 * Convierte un evento de la extensión al registro del contrato.
 * Devuelve `null` si no se puede representar (sin id o sin hora válida).
 *
 * @param {object} ev evento tal como lo arma `obtenerTodosLosEventos`
 * @param {number} ahoraSeg segundos Unix de la exportación
 * @returns {null | {id:string, t:number, title:string, server:string, leader?:string,
 *   signups?:number, me?:boolean, url?:string}}
 */
export function mapearEvento(ev, ahoraSeg) {
  if (!ev) return null;

  const id = recortar(ev.raidId ?? '', LIMITES.id).trim();
  if (!id) return null;

  const t = Math.trunc(Number(ev.unixtime));
  if (!Number.isFinite(t) || t <= 0) return null;
  if (t < ahoraSeg - GRACIA_PASADO_SEG) return null;

  const titulo = recortar(ev.displayTitle ?? ev.title ?? '', LIMITES.title);
  const servidor = recortar(ev._servidor ?? ev.server ?? '', LIMITES.server);

  const evento = {
    id,
    t,
    title: titulo || '—',
    server: servidor || '?',
  };

  const lider = recortar(ev.leader ?? ev.leadername ?? '', LIMITES.leader);
  if (lider) evento.leader = lider;

  const inscritos = Math.trunc(Number(ev.signupcount ?? ev.signups));
  if (Number.isFinite(inscritos) && inscritos >= 0) evento.signups = inscritos;

  if (ev._anotado === true) evento.me = true;

  if (typeof ev.url === 'string' && /^https:\/\//i.test(ev.url)) {
    const url = recortar(ev.url, LIMITES.url);
    if (url) evento.url = url;
  }

  return evento;
}

/**
 * Normaliza, deduplica, ordena y recorta la lista de eventos.
 * Exportado para poder registrar en el log cuántos se descartaron/recortaron.
 *
 * @param {Array<object>} eventos
 * @param {number} ahoraSeg
 * @returns {{eventos: Array<object>, descartados: number, recortados: number, duplicados: number}}
 */
export function prepararEventos(eventos, ahoraSeg) {
  const lista = [];
  const vistos = new Set();
  let descartados = 0;
  let duplicados = 0;

  for (const ev of Array.isArray(eventos) ? eventos : []) {
    const mapeado = mapearEvento(ev, ahoraSeg);
    if (!mapeado) {
      descartados += 1;
      continue;
    }
    if (vistos.has(mapeado.id)) {
      duplicados += 1;
      continue;
    }
    vistos.add(mapeado.id);
    lista.push(mapeado);
  }

  lista.sort((a, b) => a.t - b.t);

  const recortados = Math.max(0, lista.length - MAX_EVENTOS);
  return {
    eventos: recortados ? lista.slice(0, MAX_EVENTOS) : lista,
    descartados,
    recortados,
    duplicados,
  };
}

/**
 * `generatedAt` monótono: nunca repite ni retrocede (el addon ignora un archivo
 * más viejo que el anterior).
 * @param {number} anterior último valor exportado (0 si no hay)
 * @param {number} ahoraSeg segundos Unix actuales
 * @returns {number}
 */
export function siguienteGeneratedAt(anterior, ahoraSeg) {
  const ahora = Math.trunc(Number(ahoraSeg));
  if (!Number.isFinite(ahora)) throw new TypeError('ahoraSeg inválido');
  const previo = Math.trunc(Number(anterior) || 0);
  return ahora > previo ? ahora : previo + 1;
}

/**
 * Arma dentro del archivo la lista de servidores fallidos, sin vacíos ni repetidos.
 * @param {Array<unknown>} fallidos
 * @returns {string[]}
 */
export function prepararFallidos(fallidos) {
  const salida = [];
  const vistos = new Set();

  for (const nombre of Array.isArray(fallidos) ? fallidos : []) {
    const limpio = recortar(nombre, LIMITES.server).trim();
    if (!limpio || vistos.has(limpio)) continue;
    vistos.add(limpio);
    salida.push(limpio);
  }

  return salida;
}

// ── Detalle / roster ────────────────────────────────────────────

/**
 * Normaliza el estado de un anotado tal como lo entrega Raid Helper: titulares
 * vienen con `status = "primary"` y los estados especiales con
 * `status = "default"` + el estado en `class` (`Bench`, `Tentative`, ...).
 *
 * @param {object} signup
 * @returns {'primary'|'bench'|'tentative'|'late'|'absence'|'other'}
 */
export function normalizarEstadoSignup(signup) {
  const estado = String(signup?.status ?? '').trim().toLowerCase();
  const clase  = String(signup?.class  ?? '').trim().toLowerCase();

  if (estado === 'primary') return 'primary';

  if (estado === 'default') {
    switch (clase) {
      case 'bench':     return 'bench';
      case 'tentative': return 'tentative';
      case 'late':      return 'late';
      case 'absence':   return 'absence';
      default:          return 'other';
    }
  }

  return 'other';
}

/**
 * Convierte un anotado al registro del contrato. `name` es obligatorio: sin
 * nombre la entrada no sirve para el addon y se descarta.
 *
 * @param {object} signup
 * @returns {null | {name:string, class?:string, spec?:string, role?:string,
 *   status:string, position?:number, note?:string}}
 */
export function mapearSignup(signup) {
  const nombre = recortar(signup?.name ?? '', LIMITES_DETALLE.name).trim();
  if (!nombre) return null;

  const item = { name: nombre, status: normalizarEstadoSignup(signup) };

  const clase = recortar(signup?.class ?? '', LIMITES_DETALLE.class).trim();
  if (clase) item.class = clase;

  const spec = recortar(signup?.spec ?? '', LIMITES_DETALLE.spec).trim();
  if (spec) item.spec = spec;

  const rol = recortar(signup?.role ?? '', LIMITES_DETALLE.role).trim();
  if (rol) item.role = rol;

  const posicion = Math.trunc(Number(signup?.position));
  if (Number.isFinite(posicion) && posicion > 0) item.position = posicion;

  const nota = recortar(signup?.note ?? '', LIMITES_DETALLE.note).trim();
  if (nota) item.note = nota;

  return item;
}

/**
 * Convierte el detalle crudo de la API en el bloque `detail` del contrato.
 * Devuelve `null` si no hay nada útil (ni descripción ni roster): así no se
 * escribe una tabla vacía por cada raid.
 *
 * @param {object} detalle respuesta de `obtenerDetalleEvento`
 * @param {number} ahoraMs momento de la consulta (para `detailAt`)
 * @returns {null | {detail: object, recortadosRoster: number, descripcionRecortada: boolean}}
 */
export function mapearDetalle(detalle, ahoraMs = Date.now()) {
  if (!detalle || typeof detalle !== 'object') return null;

  const crudos = Array.isArray(detalle.signups) ? detalle.signups : [];
  const roster = [];
  let recortadosRoster = 0;

  for (const signup of crudos) {
    if (roster.length >= LIMITES_DETALLE.roster) {
      recortadosRoster += 1;
      continue;
    }
    const item = mapearSignup(signup);
    if (item) roster.push(item);
  }

  const texto = normalizarUtf8(detalle.description ?? '');
  const description = recortar(texto, LIMITES_DETALLE.description);
  const descripcionRecortada = description !== texto;

  if (!roster.length && !description) return null;

  const detail = { detailAt: Math.trunc(Number(ahoraMs) / 1000) };
  if (description) detail.description = description;
  detail.roster = roster;

  return { detail, recortadosRoster, descripcionRecortada };
}

/**
 * Decide para qué eventos hace falta pedir el detalle y cuáles ya tienen uno
 * fresco en la caché. Función pura: el service worker la usa antes de llamar a
 * la API y los tests la cubren sin `chrome.*`.
 *
 * Prioridad: primero las raids donde el usuario está anotado y después las más
 * próximas. Las que exceden `limite` quedan como `pendientes` para el próximo
 * pase (el addon las muestra sin `detail` hasta entonces).
 *
 * @param {Array<object>} eventos ya mapeados por `mapearEvento`
 * @param {object} [opciones]
 * @param {'mine'|'all'} [opciones.scope]
 * @param {Object<string,{at:number,detalle:object}>} [opciones.cache]
 * @param {number} [opciones.ahoraMs]
 * @param {number} [opciones.limite]
 * @param {number} [opciones.ttlMs]
 * @returns {{usar: Object<string,object>, pedir: string[], pendientes: number, objetivo: number}}
 */
export function planearDetalles(eventos, {
  scope = ROSTER_SCOPE.MINE,
  cache = {},
  ahoraMs = Date.now(),
  limite = MAX_DETALLE_POR_PASE,
  ttlMs = DETALLE_TTL_MS,
} = {}) {
  const objetivos = (Array.isArray(eventos) ? eventos : [])
    .filter(ev => ev && ev.id)
    .filter(ev => scope === ROSTER_SCOPE.ALL || ev.me === true)
    .sort((a, b) => (Number(b.me === true) - Number(a.me === true)) || (a.t - b.t));

  const usar = {};
  const pedir = [];
  let pendientes = 0;

  for (const ev of objetivos) {
    const entrada = cache?.[ev.id];
    const fresco = entrada
      && entrada.detalle
      && Number.isFinite(Number(entrada.at))
      && ahoraMs - Number(entrada.at) <= ttlMs;

    if (fresco) {
      usar[ev.id] = entrada.detalle;
      continue;
    }

    pendientes += 1;
    if (pedir.length < Math.max(0, limite)) pedir.push(ev.id);
  }

  return { usar, pedir, pendientes, objetivo: objetivos.length };
}

/** Motivos por los que una exportación se escribe o se omite. */
export const MOTIVO = {
  OK:              'ok',
  DISABLED:        'disabled',
  NO_FOLDER:       'no_folder',
  NEEDS_PERMISSION:'needs_permission',
  NO_DATA:         'no_data',
  ALL_FAILED:      'all_failed',
  FOLDER_INVALID:  'folder_invalid',
  WRITE_FAILED:    'write_failed',
};

/**
 * Decide si corresponde escribir `Data.lua`. Función pura: el service worker
 * la usa antes de tocar el disco y los tests la cubren sin `chrome.*`.
 *
 * Reglas de A3:
 *   · desactivado o sin carpeta → no se escribe nada;
 *   · permiso distinto de `granted` → no (requiere gesto del usuario);
 *   · cero servidores consultados → no (evita vaciar un archivo bueno);
 *   · todos los servidores fallaron → no (se conserva el archivo anterior).
 *
 * @param {object} estado
 * @param {boolean} [estado.habilitado]
 * @param {boolean} [estado.hayCarpeta]
 * @param {string}  [estado.permiso] 'granted' | 'prompt' | 'denied'
 * @param {number}  [estado.totalServidores]
 * @param {Array<unknown>} [estado.fallidos]
 * @returns {{exportar: boolean, motivo: string}}
 */
export function decidirExportacion({
  habilitado = false,
  hayCarpeta = false,
  permiso = 'prompt',
  totalServidores = 0,
  fallidos = [],
} = {}) {
  if (!habilitado) return { exportar: false, motivo: MOTIVO.DISABLED };
  if (!hayCarpeta) return { exportar: false, motivo: MOTIVO.NO_FOLDER };
  if (permiso !== 'granted') return { exportar: false, motivo: MOTIVO.NEEDS_PERMISSION };

  const total = Math.max(0, Math.trunc(Number(totalServidores) || 0));
  if (total <= 0) return { exportar: false, motivo: MOTIVO.NO_DATA };

  const fallidosN = Array.isArray(fallidos) ? fallidos.length : 0;
  if (fallidosN >= total) return { exportar: false, motivo: MOTIVO.ALL_FAILED };

  return { exportar: true, motivo: MOTIVO.OK };
}

/**
 * Escribe un bloque `detail` dentro de un evento.
 * @param {string[]} lineas
 * @param {object} detail bloque ya mapeado por `mapearDetalle`
 */
function escribirDetalle(lineas, detail) {
  lineas.push('      detail = {');
  lineas.push(`        detailAt = ${detail.detailAt},`);
  if (detail.description !== undefined) {
    lineas.push(`        description = ${serializarStringLua(detail.description)},`);
  }

  if (!detail.roster.length) {
    lineas.push('        roster = {},');
  } else {
    lineas.push('        roster = {');
    for (const m of detail.roster) {
      lineas.push('          {');
      lineas.push(`            name = ${serializarStringLua(m.name)},`);
      if (m.class !== undefined) lineas.push(`            class = ${serializarStringLua(m.class)},`);
      if (m.spec !== undefined) lineas.push(`            spec = ${serializarStringLua(m.spec)},`);
      if (m.role !== undefined) lineas.push(`            role = ${serializarStringLua(m.role)},`);
      lineas.push(`            status = ${serializarStringLua(m.status)},`);
      if (m.position !== undefined) lineas.push(`            position = ${m.position},`);
      if (m.note !== undefined) lineas.push(`            note = ${serializarStringLua(m.note)},`);
      lineas.push('          },');
    }
    lineas.push('        },');
  }

  lineas.push('      },');
}

/**
 * Genera `Data.lua` y devuelve, además del texto, las cuentas para el log.
 *
 * @param {object} opciones
 * @param {Array<object>} [opciones.eventos] eventos de la extensión
 * @param {Array<string>} [opciones.fallidos] servidores que no respondieron
 * @param {number} [opciones.totalServidores] guilds consultadas
 * @param {string} [opciones.version] versión de la extensión (para `source`)
 * @param {Object<string,object>} [opciones.detalles] raidId → detalle crudo de la API
 * @param {number} opciones.ahoraSeg segundos Unix de la exportación
 * @param {number} [opciones.ahoraMs] milisegundos de la consulta (para `detailAt`)
 * @returns {{texto: string, stats: object}}
 */
export function buildDataLuaConStats({
  eventos = [],
  fallidos = [],
  totalServidores = 0,
  version = '',
  detalles = {},
  ahoraSeg,
  ahoraMs = Date.now(),
} = {}) {
  const generatedAt = Math.trunc(Number(ahoraSeg));
  if (!Number.isFinite(generatedAt) || generatedAt < 0) {
    throw new TypeError('ahoraSeg inválido');
  }

  const { eventos: lista, descartados, recortados, duplicados } = prepararEventos(eventos, generatedAt);
  const fallidosLimpios = prepararFallidos(fallidos);
  const total = Math.max(0, Math.trunc(Number(totalServidores) || 0));
  const source = version ? `REV ${recortar(version, LIMITES.source)}` : '';
  const mapaDetalles = detalles && typeof detalles === 'object' ? detalles : {};

  const stats = {
    descartados,
    recortados,
    duplicados,
    detalles: 0,
    detallesOmitidos: 0,
    detallesRecortados: 0,
    descripcionesRecortadas: 0,
    rosterRecortados: 0,
  };

  const lineas = ['REV_DATA = {', `  schema = ${DATA_SCHEMA},`, `  generatedAt = ${generatedAt},`];

  if (source) lineas.push(`  source = ${serializarStringLua(source)},`);

  const fallidosLua = fallidosLimpios.length
    ? `{ ${fallidosLimpios.map(serializarStringLua).join(', ')} }`
    : '{}';
  lineas.push(`  servers = { total = ${total}, failed = ${fallidosLua} },`);

  if (!lista.length) {
    lineas.push('  events = {},');
  } else {
    lineas.push('  events = {');
    for (const ev of lista) {
      const crudo = mapaDetalles[ev.id];
      const mapeado = crudo ? mapearDetalle(crudo, ahoraMs) : null;

      if (crudo && !mapeado) stats.detallesOmitidos += 1;

      let detail = null;
      if (mapeado) {
        if (stats.detalles >= MAX_DETALLE_EVENTOS) {
          stats.detallesRecortados += 1;
        } else {
          detail = mapeado.detail;
          stats.detalles += 1;
          stats.rosterRecortados += mapeado.recortadosRoster;
          if (mapeado.descripcionRecortada) stats.descripcionesRecortadas += 1;
        }
      }

      lineas.push('    {');
      lineas.push(`      id = ${serializarStringLua(ev.id)},`);
      lineas.push(`      t = ${ev.t},`);
      lineas.push(`      title = ${serializarStringLua(ev.title)},`);
      lineas.push(`      server = ${serializarStringLua(ev.server)},`);
      if (ev.leader !== undefined) lineas.push(`      leader = ${serializarStringLua(ev.leader)},`);
      if (ev.signups !== undefined) lineas.push(`      signups = ${ev.signups},`);
      if (ev.me !== undefined) lineas.push(`      me = ${ev.me ? 'true' : 'false'},`);
      if (ev.url !== undefined) lineas.push(`      url = ${serializarStringLua(ev.url)},`);
      if (detail) escribirDetalle(lineas, detail);
      lineas.push('    },');
    }
    lineas.push('  },');
  }

  lineas.push('}', '');
  return { texto: lineas.join('\n'), stats };
}

/**
 * Genera el contenido completo de `Data.lua`.
 *
 * @param {object} opciones mismas opciones que `buildDataLuaConStats`
 * @returns {string}
 */
export function buildDataLua(opciones) {
  return buildDataLuaConStats(opciones).texto;
}
