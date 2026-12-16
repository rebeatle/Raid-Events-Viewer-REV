/**
 * Dashboard — port de rhv-webapp/static/app.js.
 *
 * Cambios respecto del original:
 *   · localStorage → chrome.storage.local (async).
 *   · fetch('/api/...') → mensajes al service worker (RH_EVENTS / RH_DETALLE).
 *   · i18n compartido (modules/i18n.js) en vez de STRINGS inline.
 *   · Sin la alarma Pro original (rhv://); v1.2 agrega alarma por notificación.
 */

import { get, set } from '../modules/storage.js';
import { STORAGE_KEYS, MSG, REFRESH_MS } from '../modules/constants.js';
import { initLang, getLang, setLang, t } from '../modules/i18n.js';
import {
  leerCarpeta,
  guardarCarpeta,
  consultarPermiso,
  pedirPermiso,
  esCarpetaValida,
} from '../modules/wow_fs.js';

// ── Estado ──────────────────────────────────────────────────────
let _allEvents      = [];
let _fallidos       = [];
let _accessToken    = '';
let _apiKey         = '';
let _apiKeyDismissed = false;
let _refreshTimer   = null;
let _countdownTimer = null;
let _retryTimer     = null;
let _tokenExpired   = false;
let _totalServidores = 0;
let _cargados        = 0;
let _loading         = false;
let _retrying        = false;
let _loadError       = false;
let _nextRefreshAt   = 0;
let _firstHintUntil  = 0;
let _filtersTimer    = null;
let _savedServer     = '';
let _alarmMin        = 0;
let _alarmCount      = 0;
// Exportación a WoW
let _wowEnabled      = false;
let _wowHandle       = null;
let _wowPerm         = 'prompt';
let _wowState        = null;
let _wowExporting    = false;
let _wowPending      = false;
let _wowRoster       = false;
let _wowScope        = 'mine';

// ── Init ────────────────────────────────────────────────────────
async function init() {
  try {
    await initLang();
  } catch (err) {
    console.error('[RHV] No se pudo leer el idioma:', err);
  }

  try {
    _accessToken     = (await get(STORAGE_KEYS.TOKEN))  || '';
    _apiKey          = (await get(STORAGE_KEYS.APIKEY)) || '';
    _apiKeyDismissed = Boolean(await get(STORAGE_KEYS.HINT_APIKEY));
  } catch (err) {
    console.error('[RHV] No se pudo leer el storage:', err);
  }

  if (!_accessToken) {
    window.location.replace('config.html');
    return;
  }

  await loadFilters();
  setupEventListeners();
  _firstHintUntil = Date.now() + 20_000;
  applyLang();
  updateNotice();
  await refreshAlarmBadge();
  await loadWowConfig();
  _countdownTimer = setInterval(updateStatusBar, 1000);
  await loadEvents();
  openRaidFromUrl();
  openWowFromUrl();
}

/** Mensajería al service worker (devuelve la respuesta como Promise). */
function ask(type, payload) {
  return chrome.runtime.sendMessage({ type, ...payload });
}

// ── Idioma ──────────────────────────────────────────────────────
async function toggleLang() {
  await setLang(getLang() === 'es' ? 'en' : 'es');
  applyLang();
  // Reconstruye el select: sus opciones se generan por JS y pierden data-i18n-opt.
  updateServerSelect();
  renderTable(getFilteredEvents());
}

function applyLang() {
  document.documentElement.lang = getLang();

  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-opt]').forEach(el => {
    el.textContent = t(el.dataset.i18nOpt);
  });

  document.getElementById('inp-buscar').placeholder = t('placeholderBuscar');
  document.getElementById('inp-fecha').placeholder  = t('placeholderFecha');
  document.getElementById('btn-lang').textContent   = `🌐 ${getLang().toUpperCase()}`;
  document.getElementById('notice-close').title     = t('noticeClose');
  renderAlarmBadge();
  renderWowPanel();
  updateStatusBar();
}

// ── Indicador de alarma ─────────────────────────────────────────
/**
 * Lee la anticipación configurada y cuántos avisos hay programados, y pinta
 * el badge del header. Si la alarma está desactivada, el badge no se muestra.
 */
async function refreshAlarmBadge() {
  let min  = 0;
  let mapa = {};
  try {
    min  = Number(await get(STORAGE_KEYS.ALARM_MIN)) || 0;
    mapa = (await get(STORAGE_KEYS.ALARM_RAIDS)) || {};
  } catch (err) {
    console.warn('[RHV] No se pudo leer la alarma:', err?.message ?? err);
  }

  _alarmMin = min;
  const ahora = Date.now();
  _alarmCount = Object.values(mapa).filter(raid => {
    const inicio = Number(raid?.unixtime) * 1000;
    return Number.isFinite(inicio) && inicio > ahora;
  }).length;

  renderAlarmBadge();
}

/** Texto, tooltip y visibilidad del badge según el idioma activo. */
function renderAlarmBadge() {
  const badge = document.getElementById('alarm-badge');
  if (!badge) return;

  badge.classList.toggle('hidden', _alarmMin <= 0);
  if (_alarmMin <= 0) return;

  badge.textContent = `⏰ ${t('alarmBadge', { n: _alarmMin })}`;
  if (!_apiKey) {
    // Sin API key no hay forma de saber en qué raids está anotado: no se programa nada.
    badge.title = t('alarmBadgeTitleNoKey', { n: _alarmMin });
    return;
  }
  badge.title = _alarmCount > 0
    ? t('alarmBadgeTitleOn', { n: _alarmMin, c: _alarmCount })
    : t('alarmBadgeTitleNone', { n: _alarmMin });
}

/**
 * Aviso de API key faltante. Se muestra solo si no hay API key y el usuario no lo
 * descartó: explica por qué la columna ✅ Inscrito puede parecer vacía.
 */
function updateNotice() {
  const show = !_apiKey && !_apiKeyDismissed;
  document.getElementById('apikey-notice').classList.toggle('hidden', !show);
}

async function dismissNotice() {
  _apiKeyDismissed = true;
  updateNotice();
  try {
    await set(STORAGE_KEYS.HINT_APIKEY, true);
  } catch (err) {
    console.warn('[RHV] No se pudo guardar el aviso descartado:', err);
  }
}

// ── Carga de eventos ────────────────────────────────────────────
function cancelRetry() {
  if (_retryTimer) { clearTimeout(_retryTimer); _retryTimer = null; }
}

/**
 * Latido del dashboard: mientras esté abierto, el service worker no repite el
 * fetch de la alarma de fondo (evita duplicar llamadas a la API).
 */
function marcarDashboardActivo() {
  set(STORAGE_KEYS.DASHBOARD_SEEN, Date.now()).catch(() => {});
}

async function loadEvents() {
  cancelRetry();
  clearTimeout(_refreshTimer);
  _refreshTimer = null;
  _nextRefreshAt = 0;
  _loading = true;
  _loadError = false;
  marcarDashboardActivo();

  setStatus('loading');
  showLoading(true);
  updateStatusBar();

  try {
    const data = await ask(MSG.EVENTOS, {
      accessToken: _accessToken,
      apiKey:      _apiKey || '',
    });

    if (!data?.ok) {
      if (data?.error === 'token_expirado') {
        _tokenExpired = true;
        setStatus('expired');
        showEmpty('expired');
      } else {
        _loadError = true;
        setStatus('error');
      }
      return;
    }

    _tokenExpired = false;
    _allEvents    = data.eventos  || [];
    _fallidos     = data.fallidos || [];

    const conEventos = new Set(_allEvents.map(ev => ev._servidor).filter(Boolean));
    _totalServidores = Number.isFinite(data.totalServidores)
      ? data.totalServidores
      : conEventos.size + _fallidos.length;
    _cargados = Math.max(0, _totalServidores - _fallidos.length);

    updateServerSelect();
    renderTable(getFilteredEvents());
    setStatus('ok');
    syncAlarms();
    exportToWow();

    // Primer reintento silencioso 5 s después de terminar la carga.
    if (_fallidos.length > 0) {
      _retryTimer = setTimeout(() => retryFallidos(0), 5000);
    }
  } catch (err) {
    console.error('[RHV] Error cargando eventos:', err);
    _loadError = true;
    setStatus('error');
  } finally {
    _loading = false;
    showLoading(false);
    scheduleNextRefresh();
    updateStatusBar();
  }
}

/** Programa el próximo refresh automático y reinicia la cuenta regresiva. */
function scheduleNextRefresh() {
  clearTimeout(_refreshTimer);
  _nextRefreshAt = Date.now() + REFRESH_MS;
  _refreshTimer = setTimeout(loadEvents, REFRESH_MS);
}

/** Abre el modal de una raid si el dashboard se abrió desde una notificación. */
function openRaidFromUrl() {
  const raidId = new URLSearchParams(window.location.search).get('raid');
  if (!raidId || _tokenExpired) return;
  const ev = _allEvents.find(e => String(e.raidId) === String(raidId));
  openModal(raidId, ev);
}

/** Si se abrió desde el aviso de permiso, deja el panel de WoW a la vista. */
function openWowFromUrl() {
  if (new URLSearchParams(window.location.search).get('wow') !== '1') return;
  document.getElementById('wow-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/**
 * Pinta la barra superior de estado: carga, servidores fallidos y cuenta
 * regresiva al próximo refresh automático.
 */
function updateStatusBar() {
  const bar       = document.getElementById('load-status');
  const icon      = document.getElementById('load-status-icon');
  const main      = document.getElementById('load-status-main');
  const countdown = document.getElementById('load-status-countdown');
  const hint      = document.getElementById('load-status-hint');
  const retryBtn  = document.getElementById('load-status-retry');

  if (!bar) return;

  if (_tokenExpired) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');

  const min = Math.round(REFRESH_MS / 60_000);

  if (_loading) {
    icon.textContent = '⏳';
    main.textContent = _totalServidores
      ? t('loadUpdating', { c: _cargados, m: _totalServidores })
      : t('loadLoading');
  } else if (_retrying) {
    icon.textContent = '🔁';
    main.textContent = t('loadRetrying', { f: _fallidos.length });
  } else if (_loadError) {
    icon.textContent = '⚠';
    main.textContent = t('loadError');
  } else if (_fallidos.length) {
    icon.textContent = '⚠';
    main.textContent = t('loadFallidos', { f: _fallidos.length });
  } else {
    icon.textContent = '🔄';
    main.textContent = t('loadAutoEvery', { min });
  }

  const restante = _nextRefreshAt ? Math.max(0, _nextRefreshAt - Date.now()) : 0;
  countdown.textContent = _nextRefreshAt ? t('loadNextIn', { time: formatCountdown(restante) }) : '';

  retryBtn.classList.toggle('hidden', !((_fallidos.length || _loadError) && !_loading && !_retrying));

  const mostrarHint = Date.now() < _firstHintUntil;
  hint.classList.toggle('hidden', !mostrarHint);
  if (mostrarHint) hint.textContent = t('loadHintFirst', { min });
}

/** Formatea milisegundos como mm:ss. */
function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** Manda al service worker las raids futuras donde el usuario está anotado. */
async function syncAlarms() {
  const raids = _allEvents
    .filter(ev => ev._anotado === true)
    .filter(ev => parseInt(ev.unixtime, 10) * 1000 > Date.now())
    .map(ev => ({
      raidId:   String(ev.raidId ?? ''),
      unixtime: parseInt(ev.unixtime, 10),
      title:    ev.displayTitle || ev.title || '',
      server:   ev._servidor || '',
    }))
    .filter(r => r.raidId && Number.isFinite(r.unixtime));

  try {
    await ask(MSG.ALARM_SYNC, { raids });
  } catch (err) {
    console.warn('[RHV] No se pudieron sincronizar las alarmas:', err?.message ?? err);
  }

  // El conteo de avisos programados cambia con cada sincronización.
  await refreshAlarmBadge();
}

// ── Exportar a WoW ──────────────────────────────────────────────
/**
 * Lee si la exportación está activa, la carpeta elegida (IndexedDB) y su
 * permiso. La carpeta la comparte el service worker para escribir Data.lua.
 */
async function loadWowConfig() {
  try {
    _wowEnabled = Boolean(await get(STORAGE_KEYS.WOW_ENABLED));
    _wowRoster  = Boolean(await get(STORAGE_KEYS.WOW_ROSTER));
    _wowScope   = (await get(STORAGE_KEYS.WOW_ROSTER_SCOPE)) === 'all' ? 'all' : 'mine';
    _wowState   = (await get(STORAGE_KEYS.WOW_STATE)) || null;
    _wowHandle  = await leerCarpeta();
    if (_wowHandle) {
      try {
        _wowPerm = await consultarPermiso(_wowHandle);
      } catch {
        _wowPerm = 'denied';
      }
    }
  } catch (err) {
    console.warn('[RHV] No se pudo leer la configuración de WoW:', err?.message ?? err);
  }
  renderWowPanel();
}

/** Vuelve a leer el estado persistido (lo escribe el service worker). */
async function refreshWowState() {
  try {
    _wowEnabled = Boolean(await get(STORAGE_KEYS.WOW_ENABLED));
    _wowRoster  = Boolean(await get(STORAGE_KEYS.WOW_ROSTER));
    _wowScope   = (await get(STORAGE_KEYS.WOW_ROSTER_SCOPE)) === 'all' ? 'all' : 'mine';
    _wowState   = (await get(STORAGE_KEYS.WOW_STATE)) || null;
    if (_wowHandle) {
      try {
        _wowPerm = await consultarPermiso(_wowHandle);
      } catch {
        _wowPerm = 'denied';
      }
    }
  } catch (err) {
    console.warn('[RHV] No se pudo leer el estado de WoW:', err?.message ?? err);
  }
  renderWowPanel();
}

/** Quita el badge y el aviso de permiso pendiente una vez reconectada la carpeta. */
function limpiarAvisoPermiso() {
  try {
    chrome.action?.setBadgeText?.({ text: '' })?.catch?.(() => {});
    chrome.notifications?.clear?.('rhv_permiso_carpeta')?.catch?.(() => {});
  } catch {
    /* la UI no depende de esto */
  }
}

/** Texto, botón y estado del panel según configuración y último intento. */
function renderWowPanel() {
  const check = document.getElementById('wow-enabled');
  const btn   = document.getElementById('wow-folder');
  const state = document.getElementById('wow-state');
  if (!check || !btn || !state) return;

  check.checked = _wowEnabled;

  // Roster: interruptor y alcance. Sin exportación activa quedan deshabilitados.
  const rosterCheck = document.getElementById('wow-roster');
  const scopeSel    = document.getElementById('wow-roster-scope');
  const rosterHelp  = document.getElementById('wow-roster-help');

  if (rosterCheck && scopeSel) {
    rosterCheck.checked  = _wowRoster;
    rosterCheck.disabled = !_wowEnabled;
    scopeSel.value       = _wowScope;
    scopeSel.disabled    = !_wowEnabled || !_wowRoster;
  }

  if (rosterHelp) {
    const aviso = _wowRoster && _wowScope === 'all';
    rosterHelp.textContent = t(aviso ? 'wowRosterWarn' : 'wowRosterHelp');
    rosterHelp.classList.toggle('wow-warn', aviso);
  }

  const errorVigente = wowErrorVigente();

  if (!_wowHandle) btn.textContent = t('wowPick');
  else if (_wowPerm !== 'granted' || (_wowState?.lastError?.code === 'folder_invalid' && errorVigente)) {
    btn.textContent = t('wowReconnect');
  } else btn.textContent = t('wowChange');

  state.classList.remove('ok', 'err');

  let texto;
  if (!_wowEnabled) {
    texto = t('wowStateOff');
  } else if (!_wowHandle) {
    texto = t('wowNoFolder');
  } else if (_wowPerm !== 'granted') {
    texto = t('wowNeedsPermission');
    state.classList.add('err');
  } else if (errorVigente) {
    texto = wowErrorText(_wowState.lastError.code);
    state.classList.add('err');
  } else if (_wowState?.lastOk) {
    texto = t('wowLast', {
      time: formatHoraExport(_wowState.lastOk.at),
      n: _wowState.lastOk.events,
    });
    state.classList.add('ok');
  } else {
    texto = t('wowNever');
  }

  state.textContent = texto;
}

/** Hay un error más reciente que la última exportación correcta. */
function wowErrorVigente() {
  return Boolean(
    _wowState?.lastError
    && (!_wowState.lastOk || _wowState.lastError.at > _wowState.lastOk.at),
  );
}

function wowErrorText(code) {
  switch (code) {
    case 'all_failed':       return t('wowErrAllFailed');
    case 'folder_invalid':   return t('wowErrFolderInvalid');
    case 'needs_permission': return t('wowNeedsPermission');
    case 'pick_failed':      return t('wowErrPick');
    case 'no_folder':        return t('wowNoFolder');
    case 'write_failed':
    default:                 return t('wowErrWrite');
  }
}

/** HH:MM si fue hoy; dd/mm HH:MM si es de otro día. */
function formatHoraExport(ms) {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ahora = new Date();
  const mismoDia = d.getFullYear() === ahora.getFullYear()
    && d.getMonth() === ahora.getMonth()
    && d.getDate() === ahora.getDate();
  if (mismoDia) return `${hh}:${mi}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${hh}:${mi}`;
}

/** Solo los campos que consume el exportador: reduce el mensaje al SW. */
function eventosParaExportar(eventos) {
  return eventos.map(ev => ({
    raidId:       ev.raidId,
    unixtime:     ev.unixtime,
    title:        ev.title,
    displayTitle: ev.displayTitle,
    server:       ev.server,
    _servidor:    ev._servidor,
    leader:       ev.leader,
    leadername:   ev.leadername,
    signupcount:  ev.signupcount,
    _anotado:     ev._anotado,
    url:          ev.url,
  }));
}

/** Pide al SW que escriba Data.lua con el estado actual del dashboard. */
async function exportToWow() {
  if (!_wowEnabled || !_wowHandle || _wowPerm !== 'granted') {
    renderWowPanel();
    return;
  }
  // Sin servidores consultados o con el token vencido no hay datos confiables.
  if (_totalServidores <= 0 || _tokenExpired) return;
  // Si ya hay una escritura en curso, se reintenta una vez al terminar.
  if (_wowExporting) {
    _wowPending = true;
    return;
  }

  _wowExporting = true;
  try {
    do {
      _wowPending = false;
      await ask(MSG.WOW_EXPORT, {
        eventos:         eventosParaExportar(_allEvents),
        fallidos:        _fallidos,
        totalServidores: _totalServidores,
      });
    } while (_wowPending);
  } catch (err) {
    console.warn('[RHV] No se pudo exportar a WoW:', err?.message ?? err);
  } finally {
    _wowExporting = false;
    await refreshWowState();
  }
}

/** Interruptor del panel. */
async function onWowToggle() {
  _wowEnabled = document.getElementById('wow-enabled').checked;
  try {
    await set(STORAGE_KEYS.WOW_ENABLED, _wowEnabled);
  } catch (err) {
    console.warn('[RHV] No se pudo guardar el interruptor de WoW:', err);
  }
  renderWowPanel();
  if (_wowEnabled) exportToWow();
}

/** Interruptor del roster/detalle dentro de la exportación. */
async function onWowRosterToggle() {
  _wowRoster = document.getElementById('wow-roster').checked;
  try {
    await set(STORAGE_KEYS.WOW_ROSTER, _wowRoster);
  } catch (err) {
    console.warn('[RHV] No se pudo guardar el interruptor del roster:', err);
  }
  renderWowPanel();
  if (_wowEnabled) exportToWow();
}

/** Cambio de alcance: solo las raids del usuario o todas. */
async function onWowScopeChange() {
  const valor = document.getElementById('wow-roster-scope').value;
  _wowScope = valor === 'all' ? 'all' : 'mine';
  try {
    await set(STORAGE_KEYS.WOW_ROSTER_SCOPE, _wowScope);
  } catch (err) {
    console.warn('[RHV] No se pudo guardar el alcance del roster:', err);
  }
  renderWowPanel();
  if (_wowEnabled && _wowRoster) exportToWow();
}

/**
 * Elegir/reemplazar la carpeta. Requiere gesto del usuario (lo es el clic).
 * Valida `RaidEventsViewer.toc` antes de guardarla.
 */
async function pickWowFolder() {
  if (typeof window.showDirectoryPicker !== 'function') {
    _wowState = { lastOk: _wowState?.lastOk ?? null, lastError: { code: 'pick_failed', at: Date.now() } };
    renderWowPanel();
    return;
  }

  let handle;
  try {
    handle = await window.showDirectoryPicker({ id: 'rev-wow', mode: 'readwrite' });
  } catch (err) {
    if (err?.name === 'AbortError') return; // el usuario canceló
    console.warn('[RHV] No se pudo abrir el selector de carpetas:', err);
    _wowState = { lastOk: _wowState?.lastOk ?? null, lastError: { code: 'pick_failed', at: Date.now() } };
    renderWowPanel();
    return;
  }

  let valida = false;
  try { valida = await esCarpetaValida(handle); } catch { valida = false; }
  if (!valida) {
    _wowState = { lastOk: _wowState?.lastOk ?? null, lastError: { code: 'folder_invalid', at: Date.now() } };
    renderWowPanel();
    return;
  }

  let permiso = 'prompt';
  try { permiso = await consultarPermiso(handle); } catch { permiso = 'prompt'; }
  if (permiso !== 'granted') {
    try { permiso = await pedirPermiso(handle); } catch { permiso = 'denied'; }
  }
  if (permiso !== 'granted') {
    _wowState = { lastOk: _wowState?.lastOk ?? null, lastError: { code: 'needs_permission', at: Date.now() } };
    renderWowPanel();
    return;
  }

  try {
    await guardarCarpeta(handle);
  } catch (err) {
    console.warn('[RHV] No se pudo guardar la carpeta del addon:', err);
    _wowState = { lastOk: _wowState?.lastOk ?? null, lastError: { code: 'write_failed', at: Date.now() } };
    renderWowPanel();
    return;
  }

  _wowHandle  = handle;
  _wowPerm    = 'granted';
  _wowEnabled = true;
  if (_wowState?.lastError && ['folder_invalid', 'needs_permission', 'pick_failed', 'no_folder'].includes(_wowState.lastError.code)) {
    _wowState = { lastOk: _wowState.lastOk ?? null, lastError: null };
  }
  try { await set(STORAGE_KEYS.WOW_ENABLED, true); } catch { /* noop */ }
  limpiarAvisoPermiso();

  renderWowPanel();
  exportToWow();
}

/** Pide permiso de nuevo sobre la carpeta ya elegida (gesto del usuario). */
async function reconnectWowFolder() {
  let permiso = 'denied';
  try {
    permiso = await pedirPermiso(_wowHandle);
  } catch (err) {
    console.warn('[RHV] No se pudo pedir permiso para la carpeta:', err);
  }
  _wowPerm = permiso;

  if (permiso === 'granted') {
    if (_wowState?.lastError?.code === 'needs_permission') {
      _wowState = { lastOk: _wowState.lastOk ?? null, lastError: null };
    }
    limpiarAvisoPermiso();
    renderWowPanel();
    exportToWow();
    return;
  }

  renderWowPanel();
}

// ── Filtros ─────────────────────────────────────────────────────
function getFilteredEvents() {
  const dias     = document.getElementById('sel-dias').value;
  const servidor = document.getElementById('sel-servidor').value;
  const texto    = document.getElementById('inp-buscar').value.trim().toLowerCase();
  const fecha    = document.getElementById('inp-fecha').value.trim();

  const ahora  = Date.now() / 1000;
  const limite = dias === '0' ? Infinity : ahora + parseInt(dias, 10) * 86400;

  return _allEvents.filter(ev => {
    const unixtime = parseInt(ev.unixtime, 10);

    // Período
    if (unixtime > limite) return false;

    // Servidor (match exacto contra las opciones cargadas)
    if (servidor && ev._servidor !== servidor) return false;

    // Texto libre
    if (texto) {
      const title  = (ev.displayTitle || ev.title || '').toLowerCase();
      const srv    = (ev._servidor || '').toLowerCase();
      const leader = (ev.leader || ev.leadername || '').toLowerCase();
      if (!title.includes(texto) && !srv.includes(texto) && !leader.includes(texto)) return false;
    }

    // Fecha exacta dd/mm o dd/mm/aaaa
    if (fecha) {
      const dt   = new Date(unixtime * 1000);
      const dd   = String(dt.getDate()).padStart(2, '0');
      const mm   = String(dt.getMonth() + 1).padStart(2, '0');
      const yyyy = String(dt.getFullYear());
      const parts = fecha.split('/');
      if (parts.length === 2) {
        if (dd !== parts[0] || mm !== parts[1]) return false;
      } else if (parts.length === 3) {
        if (dd !== parts[0] || mm !== parts[1] || yyyy !== parts[2]) return false;
      }
    }

    return true;
  });
}

function updateServerSelect() {
  const select = document.getElementById('sel-servidor');
  const prev   = select.value || _savedServer;

  const names = [...new Set(_allEvents.map(ev => ev._servidor).filter(Boolean))].sort();

  select.innerHTML = `<option value="">${escHtml(t('todosServ'))}</option>`;
  names.forEach(name => {
    const opt = document.createElement('option');
    opt.value       = name;
    opt.textContent = name;
    select.appendChild(opt);
  });

  if (names.includes(prev)) select.value = prev;
}

// ── Persistencia de filtros ─────────────────────────────────────
async function loadFilters() {
  let saved = null;
  try {
    saved = await get(STORAGE_KEYS.FILTERS);
  } catch (err) {
    console.warn('[RHV] No se pudieron leer los filtros:', err);
  }
  if (!saved || typeof saved !== 'object') return;

  if (['7', '14', '30', '0'].includes(saved.dias)) {
    document.getElementById('sel-dias').value = saved.dias;
  }
  if (typeof saved.texto === 'string') document.getElementById('inp-buscar').value = saved.texto;
  if (typeof saved.fecha === 'string') document.getElementById('inp-fecha').value = saved.fecha;
  _savedServer = typeof saved.servidor === 'string' ? saved.servidor : '';
}

function saveFilters() {
  _savedServer = document.getElementById('sel-servidor').value;

  const datos = {
    dias:     document.getElementById('sel-dias').value,
    servidor: _savedServer,
    texto:    document.getElementById('inp-buscar').value,
    fecha:    document.getElementById('inp-fecha').value,
  };

  clearTimeout(_filtersTimer);
  _filtersTimer = setTimeout(() => {
    set(STORAGE_KEYS.FILTERS, datos).catch(err => {
      console.warn('[RHV] No se pudieron guardar los filtros:', err);
    });
  }, 300);
}

// ── Render de la tabla ──────────────────────────────────────────
function getColorClass(unixtime) {
  const dt       = new Date(unixtime * 1000);
  const evDay    = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const now      = new Date();
  const today    = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((evDay - today) / 86400000);
  if (diffDays === 0) return 'color-today';
  if (diffDays === 1) return 'color-tomorrow';
  if (diffDays <= 7)  return 'color-week';
  return 'color-later';
}

function formatFecha(unixtime) {
  const dt      = new Date(unixtime * 1000);
  const days    = t('dayNames');
  const dayName = days[dt.getDay()];
  const dd      = String(dt.getDate()).padStart(2, '0');
  const mm      = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy    = dt.getFullYear();
  return `${dayName} ${dd}/${mm}/${yyyy}`;
}

function formatHora(unixtime) {
  const dt = new Date(unixtime * 1000);
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

function renderTable(eventos) {
  const tbody   = document.getElementById('eventos-body');
  const emptyEl = document.getElementById('empty-state');
  const tableEl = document.getElementById('eventos-table');

  tbody.innerHTML = '';

  if (!eventos.length) {
    tableEl.style.display = 'none';
    showEmpty('filter');
    return;
  }

  tableEl.style.display = '';
  emptyEl.classList.add('hidden');

  eventos.forEach(ev => {
    const signup   = ev._signup;
    const rol      = signup ? `${signup.name || ''} · ${signup.specName || ''}` : '';
    const inscrito = ev._anotado ? '✅' : '';
    const titulo   = (ev.displayTitle || ev.title || '—').substring(0, 40);
    const servidor = (ev._servidor || '?').substring(0, 22);

    const tr = document.createElement('tr');
    tr.className = getColorClass(parseInt(ev.unixtime, 10));
    tr.innerHTML = `
      <td class="col-inscrito">${inscrito}</td>
      <td>${formatFecha(parseInt(ev.unixtime, 10))}</td>
      <td class="col-hora">${formatHora(parseInt(ev.unixtime, 10))}</td>
      <td>${escHtml(servidor)}</td>
      <td>${escHtml(titulo)}</td>
      <td class="col-partic">${escHtml(ev.signupcount ?? '?')}</td>
      <td>${escHtml(rol)}</td>
    `;
    tr.addEventListener('click', () => openModal(ev.raidId, ev));
    tbody.appendChild(tr);
  });
}

// ── Reintento silencioso de servidores fallidos ─────────────────
async function retryFallidos(attempt) {
  if (!_fallidos.length) return;

  cancelRetry();
  _retrying = true;
  updateStatusBar();
  const fallidosAntes = _fallidos.length;

  try {
    const data = await ask(MSG.REINTENTAR, {
      accessToken: _accessToken,
      apiKey:      _apiKey || '',
      fallidos:    _fallidos,
    });

    if (data?.ok && data.eventos?.length) {
      // Merge sin duplicados por raidId.
      const existingIds = new Set(_allEvents.map(ev => String(ev.raidId)));
      const nuevos      = data.eventos.filter(ev => !existingIds.has(String(ev.raidId)));
      if (nuevos.length) {
        _allEvents = [..._allEvents, ...nuevos].sort((a, b) => a.unixtime - b.unixtime);
        updateServerSelect();
        renderTable(getFilteredEvents());
      }
    }
    _fallidos = data?.fallidos || [];
    _cargados = Math.max(0, _totalServidores - _fallidos.length);
    setStatus('ok');
    syncAlarms();
    // Solo exportar si el reintento trajo algo o despejó un servidor.
    if (data?.ok && (data.eventos?.length || _fallidos.length < fallidosAntes)) exportToWow();
  } catch (err) {
    // Silencioso a propósito: es un reintento de fondo.
    console.warn('[RHV] Reintento falló:', err?.message ?? err);
  } finally {
    _retrying = false;
    updateStatusBar();
    if (_fallidos.length > 0 && attempt < 2) {
      _retryTimer = setTimeout(() => retryFallidos(attempt + 1), 20000);
    }
  }
}

// ── Modal ───────────────────────────────────────────────────────
async function openModal(raidId, ev) {
  const overlay = document.getElementById('modal-overlay');
  const content = document.getElementById('modal-content');

  overlay.classList.remove('hidden');
  content.innerHTML = '<div class="spinner spinner-center"></div>';

  try {
    const data = await ask(MSG.DETALLE, {
      accessToken: _accessToken,
      raidId: String(raidId),
    });

    if (data?.ok) {
      renderModal(data.detalle, ev?._signup);
    } else {
      content.innerHTML = `<p class="modal-error">${t('statusError')}</p>`;
    }
  } catch (err) {
    console.error('[RHV] Error cargando detalle:', err);
    content.innerHTML = `<p class="modal-error">${t('statusError')}</p>`;
  }
}

function renderModal(detalle, signup) {
  const content = document.getElementById('modal-content');
  const fecha   = formatFechaDetalle(parseInt(detalle.unixtime || 0, 10));
  const desc    = (detalle.description || '').trim() || t('detSinDesc');
  const titulo  = detalle.displayTitle || detalle.title || '?';

  let html = '';

  // Banner de inscripción
  if (signup) {
    const name  = signup.name      || '?';
    const spec  = signup.specName  || '?';
    const clase = signup.className || '?';
    html += `
      <div class="modal-signup-banner">
        ${t('inscritoLabel')} <strong>${escHtml(name)}</strong>
        · <strong>${escHtml(spec)}</strong>
        · <span class="signup-spec">${escHtml(clase)}</span>
      </div>`;
  }

  html += `<div class="modal-title">${escHtml(titulo)}</div>`;

  html += `<div class="modal-meta">
    <span class="meta-label">${t('detServidor')}:</span> <span>${escHtml(detalle.servername || '?')}</span>
    <span class="meta-label">${t('detFecha')}:</span>     <span>${fecha}</span>
    <span class="meta-label">${t('detLider')}:</span>     <span>${escHtml(detalle.leadername || '?')}</span>
    <span class="meta-label">${t('detCanal')}:</span>     <span>#${escHtml(detalle.channelName || '?')}</span>
    <span class="meta-label">${t('detRaidId')}:</span>    <span>${escHtml(String(detalle.raidid || '?'))}</span>
  </div>`;

  html += `
    <div class="modal-desc-label">${t('detDesc')}</div>
    <div class="modal-desc">${escHtml(desc)}</div>`;

  const signups = detalle.signups || [];
  if (signups.length) {
    html += renderSignups(signups);
  } else {
    html += `<p class="modal-empty">${t('detSinAnotados')}</p>`;
  }

  html += `<div class="modal-esc-hint">${t('detEsc')}</div>`;
  content.innerHTML = html;
}

function renderSignups(signups) {
  const ROLES = ['Tanks', 'Healers', 'Melee', 'Ranged'];
  const ROLE_CLASS = { Tanks: 'role-tanks', Healers: 'role-healers', Melee: 'role-melee', Ranged: 'role-ranged' };

  const primaryByRole = {};
  let totalPrimary = 0;

  signups.forEach(s => {
    if (s.status !== 'primary') return;
    totalPrimary++;
    const role = s.role || 'Other';
    if (!primaryByRole[role]) primaryByRole[role] = [];
    primaryByRole[role].push(s);
  });

  let html = '<div class="signups-section">';

  ROLES.forEach(role => {
    const members = primaryByRole[role];
    if (!members) return;
    members.sort((a, b) => (a.position || 99) - (b.position || 99));

    const cssClass = ROLE_CLASS[role] || 'role-other';
    html += `<div class="role-group ${cssClass}">
      <div class="role-header">── ${escHtml(role)} (${members.length}) ──</div>`;

    members.forEach(m => {
      const note = m.note ? ` <span class="signup-note">(${escHtml(m.note)})</span>` : '';
      html += `<div class="signup-row">
        <span class="signup-pos">${m.position ?? '?'}</span>
        <span class="signup-name">${escHtml(m.name || '?')}</span>
        <span class="signup-spec">${escHtml(m.class || '')} / ${escHtml(m.spec || '')}</span>
        ${note}
      </div>`;
    });

    html += '</div>';
  });

  // Bench / Tentative / Late / Absence
  ['Bench', 'Tentative', 'Late', 'Absence'].forEach(estado => {
    const extras = signups.filter(s =>
      s.status === 'default' && (s.class || '').toLowerCase() === estado.toLowerCase()
    );
    if (!extras.length) return;

    html += `<div class="role-group role-other">
      <div class="role-header">── ${estado} (${extras.length}) ──</div>`;
    extras.forEach(m => {
      html += `<div class="signup-row">
        <span class="signup-name signup-name--muted">${escHtml(m.name || '?')}</span>
      </div>`;
    });
    html += '</div>';
  });

  html += '</div>';
  html += `<div class="modal-total">${t('detTotal', { n: totalPrimary })}</div>`;
  return html;
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
  document.getElementById('modal-content').innerHTML = '';
}

// ── Helpers de UI ───────────────────────────────────────────────
function showLoading(show) {
  document.getElementById('loading-overlay').classList.toggle('hidden', !show);
}

function showEmpty(type) {
  const el  = document.getElementById('empty-state');
  const msg = document.getElementById('empty-msg');

  document.getElementById('eventos-table').style.display = 'none';
  msg.textContent = type === 'expired' ? t('emptyExpired') : t('emptyFilter');
  el.classList.remove('hidden');
}

function setStatus(state) {
  const badge = document.getElementById('status-badge');
  badge.className = 'status-badge';

  if (state === 'loading') {
    badge.classList.add('loading');
    badge.textContent = t('statusLoading');
  } else if (state === 'expired') {
    badge.classList.add('error');
    badge.textContent = t('statusExpired');
  } else if (state === 'error') {
    badge.classList.add('error');
    badge.textContent = t('statusError');
  } else {
    badge.classList.add('ok');
    const aviso = _fallidos.length ? t('statusFallidos', { f: _fallidos.length }) : '';
    badge.textContent = t('statusOk', { n: _allEvents.length }) + aviso;
  }
}

function formatFechaDetalle(unixtime) {
  if (!unixtime) return '?';
  const dt = new Date(unixtime * 1000);
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mi = String(dt.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${dt.getFullYear()} ${hh}:${mi}`;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Listeners ───────────────────────────────────────────────────
function setupEventListeners() {
  ['sel-dias', 'sel-servidor'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => {
      saveFilters();
      renderTable(getFilteredEvents());
    });
  });

  let debounceTimer;
  ['inp-buscar', 'inp-fecha'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => {
      saveFilters();
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => renderTable(getFilteredEvents()), 180);
    });
  });

  document.getElementById('btn-reload').addEventListener('click', () => loadEvents());
  document.getElementById('load-status-retry').addEventListener('click', () => {
    if (_fallidos.length) retryFallidos(0);
    else loadEvents();
  });
  document.getElementById('btn-config').addEventListener('click', () => {
    window.location.href = 'config.html';
  });

  // El badge de alarma abre Config, donde se cambia la anticipación.
  document.getElementById('alarm-badge').addEventListener('click', () => {
    window.location.href = 'config.html';
  });

  // Exportar a WoW: interruptor y carpeta.
  document.getElementById('wow-enabled').addEventListener('change', onWowToggle);
  document.getElementById('wow-roster').addEventListener('change', onWowRosterToggle);
  document.getElementById('wow-roster-scope').addEventListener('change', onWowScopeChange);
  document.getElementById('wow-folder').addEventListener('click', () => {
    if (_wowHandle && _wowPerm !== 'granted') reconnectWowFolder();
    else pickWowFolder();
  });

  // Config guarda la alarma en otra pestaña: reflejarlo sin recargar.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[STORAGE_KEYS.ALARM_MIN] || changes[STORAGE_KEYS.ALARM_RAIDS]) refreshAlarmBadge();
    if (changes[STORAGE_KEYS.WOW_STATE] || changes[STORAGE_KEYS.WOW_ENABLED]) refreshWowState();
  });
  document.getElementById('btn-info').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/info.html') });
  });
  document.getElementById('btn-lang').addEventListener('click', toggleLang);

  const overlay = document.getElementById('modal-overlay');
  overlay.addEventListener('click', e => {
    if (e.target === overlay) closeModal();
  });
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });

  // Aviso de API key
  document.getElementById('notice-help').addEventListener('click', () => {
    window.location.href = 'config.html?focus=apikey';
  });
  document.getElementById('notice-close').addEventListener('click', dismissNotice);
}

init();
