/**
 * Constantes compartidas de la extensión.
 *
 * Port de rhv-webapp/config.py (endpoints) + el contrato de mensajería
 * entre páginas / content scripts y el service worker.
 *
 * Este archivo no tiene dependencias: lo importan service worker, páginas
 * y (a futuro) el bridge de captura de token.
 */

// ── Endpoints de Raid Helper (API no documentada, reverse-engineered) ──
export const ENDPOINTS = {
  AUTH:    'https://raid-helper.xyz/api/auth/{access_token}',
  EVENTS:  'https://raid-helper.xyz/api/events/',
  AGENDA:  'https://raid-helper.xyz/api/v4/users/{api_key}/events',
  DETALLE: 'https://raid-helper.xyz/api/event/{raid_id}',
};

// ── Tipos de mensaje dirigidos al service worker ──
export const MSG = {
  TOKEN_CAPTURED: 'RH_TOKEN_CAPTURED',
  VERIFICAR:      'RH_VERIFICAR',
  EVENTOS:        'RH_EVENTOS',
  REINTENTAR:     'RH_REINTENTAR',
  DETALLE:        'RH_DETALLE',
  ALARM_SYNC:     'RH_ALARM_SYNC',
  ALARM_CONFIG:   'RH_ALARM_CONFIG',
  WOW_EXPORT:     'RH_WOW_EXPORT',
};

// ── Claves de chrome.storage.local ──
export const STORAGE_KEYS = {
  TOKEN:  'rhv_token',
  APIKEY: 'rhv_apikey',
  LANG:   'rhv_lang',
  // Aviso del dashboard ("falta tu API key") ya descartado por el usuario.
  HINT_APIKEY: 'rhv_hint_apikey',
  // Alarma de raids: anticipación global, raids programadas y avisos ya emitidos.
  ALARM_MIN:     'rhv_alarm_min',
  ALARM_RAIDS:   'rhv_alarm_raids',
  ALARM_AVISADOS:'rhv_alarm_avisados',
  // Caché de la lista de servidores y filtros del dashboard.
  GUILDS_CACHE:  'rhv_guilds_cache',
  FILTERS:       'rhv_filters',
  // Exportación al addon de WoW (Parte A del SPEC del addon).
  WOW_ENABLED:   'rhv_wow_enabled',
  WOW_FOLDER:    'rhv_wow_folder',
  WOW_STATE:     'rhv_wow_state',
  WOW_GEN:       'rhv_wow_gen',
  // Detalle/roster: interruptor, alcance y caché de detalles por raidId.
  WOW_ROSTER:        'rhv_wow_roster',
  WOW_ROSTER_SCOPE:  'rhv_wow_roster_scope',
  WOW_DETAIL_CACHE:  'rhv_wow_detail_cache',
  // Refresco en segundo plano (alarma del SW) y latido del dashboard abierto.
  REFRESH_STATE:  'rhv_refresh_state',
  DASHBOARD_SEEN: 'rhv_dashboard_seen',
};

// ── Timeouts por endpoint (ms) — espejo de los timeout= de api.py ──
export const TIMEOUTS = {
  AUTH:    10_000,
  EVENTS:  15_000,
  AGENDA:  10_000,
  DETALLE: 10_000,
};

// ── Refresco del dashboard: 15 min (el comentario original decía "5 min") ──
export const REFRESH_MS = 15 * 60 * 1000;

// ── Concurrencia máxima al consultar servidores (MAX_WORKERS = 4 en api.py) ──
export const MAX_WORKERS = 4;

// ── Reintento interno por servidor (429/5xx antes de declararlo fallido) ──
// Un timeout no se reintenta acá: ya gastó TIMEOUTS.EVENTS y el dashboard
// vuelve a probar a los 5 s. INTENTOS_EXTRA = 0 deja una sola llamada.
export const RETRY = {
  INTENTOS_EXTRA: 1,
  BASE_MS: 1000,            // espera si el error no trae Retry-After
  MAX_RETRY_AFTER_MS: 5000, // por encima de esto conviene el reintento del dashboard
};

// ── Cachés locales ──
export const CACHE = {
  // La lista de guilds cambia poco; 30 min evita pedirla en cada refresh/reintento.
  GUILDS_TTL_MS: 30 * 60 * 1000,
};

// ── Detalle/roster para el addon de WoW ──
// Cada raid es una petición extra a la API: se piden pocas por pase y con
// concurrencia baja para no generar 429. El TTL vive en `wow_export.js`
// (DETALLE_TTL_MS) junto al resto del contrato del addon.
export const DETALLE = {
  POR_PASE:      10,  // detalles nuevos por exportación
  CONCURRENCIA:  2,   // peticiones simultáneas
  MAX_CACHE:     200, // raids con detalle guardado en chrome.storage.local
};

// ── Alarma de raids: aviso X minutos antes del inicio ──
export const ALARM = {
  // Las alarmas y las notificaciones usan prefijos distintos para no confundirse.
  NAME_PREFIX:  'rhv_alarm_raid_',
  NOTIF_PREFIX: 'rhv_raid_',
  MIN_MINUTOS:  1,
  MAX_MINUTOS:  1440,
  // Chrome limita la cantidad de alarmas por extensión; se programan las más próximas.
  MAX_ALARMAS:  100,
  // Refresco de eventos en segundo plano (no depende del dashboard).
  REFRESH_NAME: 'rhv_refresh',
  REFRESH_MIN:  15,
};
