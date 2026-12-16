/**
 * Configuración — port del <script> inline de rhv-webapp/templates/config.html.
 *
 * Dos modos:
 *   · Wizard (sin token): paso 1 con dos guías —automática primero, manual después—
 *     → paso 2 API key opcional → paso 3 listo.
 *   · Settings (con token): menú para actualizar token / API key o cerrar sesión.
 *
 * La guía automática sondea storage cada 3 s: si el service worker capturó el token
 * mientras esta pestaña estaba abierta, la página avanza sola al paso 2.
 *
 * Los nombres de DevTools ("Network", "Payload") se resuelven con getDevtoolsTerms(),
 * que usa el idioma de la UI del navegador y no el toggle de la extensión: el usuario
 * tiene que encontrar en pantalla la pestaña que dice la guía.
 */

import { get, set, remove } from '../modules/storage.js';
import { STORAGE_KEYS, MSG, ALARM } from '../modules/constants.js';
import { initLang, getLang, setLang, t, getDevtoolsTerms } from '../modules/i18n.js';
import { normalizarToken } from '../modules/token.js';

const DASHBOARD_URL = 'dashboard.html';
const POLL_MS = 3000;

let _servidores      = [];
let _settingsMode    = false;
let _apiKeyActual    = '';
let _alarmMin        = 0;
let _apikeyCancel    = false; // el botón secundario del paso 2 actúa como "Cancelar"
let _guide           = 'auto';
let _pollTimer       = null;
let _procesando      = false;

// ── Init ────────────────────────────────────────────────────────
async function init() {
  try {
    await initLang();
  } catch (err) {
    console.error('[RHV] No se pudo leer el idioma:', err);
  }

  try {
    _apiKeyActual = (await get(STORAGE_KEYS.APIKEY)) || '';
    _alarmMin     = Number(await get(STORAGE_KEYS.ALARM_MIN)) || 0;
    _settingsMode = Boolean(await get(STORAGE_KEYS.TOKEN));
  } catch (err) {
    console.error('[RHV] No se pudo leer el storage:', err);
  }

  wireListeners();

  if (_settingsMode) {
    showSettings();

    // Atajo desde el aviso del dashboard: config.html?focus=apikey
    const focus = new URLSearchParams(window.location.search).get('focus');
    if (focus === 'apikey') editApiKey();
  } else {
    document.getElementById('guide-tabs').classList.remove('hidden');
    goToStep(1);
    showGuide('auto');
  }

  applyLang();
}

// ── Idioma ──────────────────────────────────────────────────────
async function setLanguage(lang) {
  await setLang(lang);
  applyLang();
}

/** Reemplaza todos los placeholders `{clave}` de un string. */
function fmt(template, vars) {
  let out = String(template);
  for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(v);
  return out;
}

function applyLang() {
  document.documentElement.lang = getLang();
  const terms = getDevtoolsTerms();

  document.querySelectorAll('[data-i18n-opt]').forEach(el => {
    el.textContent = t(el.dataset.i18nOpt);
  });

  // "Configuración" si el usuario ya tenía token; "Configuración inicial" si es nuevo.
  document.getElementById('logo-sub').textContent = _settingsMode ? t('logoSubSettings') : t('logoSub');

  document.getElementById('s0-title').textContent        = t('s0Title');
  document.getElementById('s0-desc').textContent         = t('s0Desc');
  document.getElementById('s0-label-token').textContent  = t('s0LabelToken');
  document.getElementById('s0-label-apikey').textContent = t('s0LabelApikey');
  document.getElementById('s0-label-logout').textContent = t('s0LabelLogout');
  document.getElementById('s0-label-back').textContent   = t('s0LabelBack');

  const estadoAlarma = _alarmMin > 0 ? `${_alarmMin} min` : t('alarmOffShort');
  document.getElementById('s0-label-alarm').textContent = `${t('s0LabelAlarm')} · ${estadoAlarma}`;

  document.getElementById('alarm-title').textContent = t('alarmTitle');
  document.getElementById('alarm-desc').textContent  = t('alarmDesc');
  document.getElementById('alarm-label').textContent = t('alarmLabel');
  document.getElementById('alarm-hint').textContent  = t('alarmHint');
  document.getElementById('btn-alarm-cancel').textContent = t('btnCancelar');
  document.getElementById('btn-alarm-save').textContent   = t('btnGuardar');

  document.getElementById('s1-title').textContent = t('s1Title');
  document.getElementById('s1-desc').textContent  = t('s1Desc');

  // Guía automática (primera opción)
  document.getElementById('tab-auto').textContent   = t('tabAuto');
  document.getElementById('tab-manual').textContent = t('tabManual');
  document.getElementById('auto-lead').textContent  = t('autoLead');
  ['autoStep1', 'autoStep2', 'autoStep3', 'autoStep4'].forEach((key, i) => {
    document.getElementById(`a${i + 1}`).innerHTML = fmt(t(key), terms);
  });
  document.getElementById('btn-recheck').textContent = t('btnRecheck');

  // Guía manual (los nombres de DevTools siguen el idioma del navegador)
  document.getElementById('manual-lead').textContent = t('manualLead');
  document.getElementById('instr-note').textContent  = t('instrNote');
  document.getElementById('inp-token').placeholder   = t('tokenPlaceholder');
  document.getElementById('btn-verificar').textContent = t('btnVerificar');
  document.getElementById('btn-cancelar-token').textContent = t('btnCancelar');

  t('instr').forEach((html, i) => {
    const el = document.getElementById(`i${i + 1}`);
    if (el) el.innerHTML = fmt(html, terms);
  });

  document.getElementById('s2-title').textContent     = t('s2Title');
  document.getElementById('s2-opt').textContent       = t('s2Opt');
  document.getElementById('s2-desc').textContent      = t('s2Desc');
  document.getElementById('s2-how').innerHTML         = t('s2How');
  document.getElementById('inp-apikey').placeholder   = t('apikeyPlaceholder');
  document.getElementById('btn-saltar').textContent   = _apikeyCancel ? t('btnCancelar') : t('btnSaltar');
  document.getElementById('btn-continuar').textContent = t('btnContinuar');

  document.getElementById('s3-title').textContent  = t('s3Title');
  document.getElementById('s3-desc').textContent   = t('s3Desc');
  document.getElementById('btn-entrar').textContent = t('btnEntrar');

  document.getElementById('btn-es').classList.toggle('active', getLang() === 'es');
  document.getElementById('btn-en').classList.toggle('active', getLang() === 'en');

  // Textos con data-i18n (footer con acceso a Info).
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.dataset.i18n);
  });
}

// ── Guías (automática / manual) ─────────────────────────────────
function startAutoPoll() {
  stopAutoPoll();
  if (_settingsMode) return;
  if (!document.getElementById('step-1').classList.contains('active')) return;
  _pollTimer = setInterval(() => checkCaptured(false), POLL_MS);
}

function stopAutoPoll() {
  if (_pollTimer) {
    clearInterval(_pollTimer);
    _pollTimer = null;
  }
}

function showGuide(which) {
  _guide = which === 'manual' ? 'manual' : 'auto';

  document.getElementById('tab-auto').classList.toggle('active', _guide === 'auto');
  document.getElementById('tab-manual').classList.toggle('active', _guide === 'manual');
  document.getElementById('panel-auto').classList.toggle('hidden', _guide !== 'auto');
  document.getElementById('panel-manual').classList.toggle('hidden', _guide !== 'manual');

  if (_guide === 'auto') startAutoPoll();
  else stopAutoPoll();
}

/**
 * Consulta storage: si el service worker ya capturó un token, lo verifica y avanza.
 * @param {boolean} showErrors  true cuando lo dispara el botón, false en el sondeo.
 */
async function checkCaptured(showErrors) {
  let token = '';
  try {
    token = (await get(STORAGE_KEYS.TOKEN)) || '';
  } catch (err) {
    console.error('[RHV] No se pudo leer el token:', err);
  }

  if (!token) {
    if (showErrors) showAutoError(t('autoNoToken'));
    return;
  }

  const ok = await procesarToken(token);
  if (ok) {
    stopAutoPoll();
    clearAutoError();
  } else {
    stopAutoPoll();
    if (showErrors) showAutoError(t('errInvalido'));
  }
}

function showAutoError(message) {
  const el = document.getElementById('auto-error');
  el.textContent = message;
  el.classList.remove('hidden');
}

function clearAutoError() {
  document.getElementById('auto-error').classList.add('hidden');
}

// ── Navegación entre pasos ──────────────────────────────────────
function hideAllSteps() {
  document.querySelectorAll('.step-content').forEach(el => el.classList.remove('active'));
}

function goToStep(n) {
  hideAllSteps();
  document.getElementById(`step-${n}`).classList.add('active');

  if (n !== 1) stopAutoPoll();

  for (let i = 1; i <= 3; i++) {
    const dot = document.getElementById(`dot-${i}`);
    dot.classList.remove('active', 'done');
    if (i < n)  dot.classList.add('done');
    if (i === n) dot.classList.add('active');
  }
  for (let i = 1; i <= 2; i++) {
    document.getElementById(`line-${i}`).classList.toggle('done', i < n);
  }
}

function showSettings() {
  stopAutoPoll();
  hideAllSteps();
  document.getElementById('step-0').classList.add('active');
  document.getElementById('steps-indicator').classList.add('hidden');
  _apikeyCancel = false;
  applyLang();
}

function editToken() {
  stopAutoPoll();
  hideAllSteps();
  document.getElementById('step-1').classList.add('active');
  document.getElementById('steps-indicator').classList.add('hidden');

  // En settings no hay captura automática: se pega el token a mano.
  document.getElementById('guide-tabs').classList.add('hidden');
  showGuide('manual');

  document.getElementById('btn-cancelar-token').classList.remove('hidden');
  document.getElementById('inp-token').value = '';
  document.getElementById('token-info').classList.add('hidden');
  document.getElementById('token-error').classList.add('hidden');
  document.getElementById('auto-error').classList.add('hidden');
  document.getElementById('servers-preview').classList.add('hidden');

  applyLang();
}

function editApiKey() {
  stopAutoPoll();
  hideAllSteps();
  document.getElementById('step-2').classList.add('active');
  document.getElementById('steps-indicator').classList.add('hidden');

  document.getElementById('inp-apikey').value = _apiKeyActual;
  _apikeyCancel = true;

  applyLang();
}

// ── Alarma de raids ─────────────────────────────────────────────
function showAlarm() {
  stopAutoPoll();
  hideAllSteps();
  document.getElementById('step-alarm').classList.add('active');
  document.getElementById('steps-indicator').classList.add('hidden');
  document.getElementById('alarm-error').classList.add('hidden');
  setAlarmForm(_alarmMin);
  applyLang();
}

/** Ajusta el select y el input libre al valor guardado. */
function setAlarmForm(min) {
  const sel    = document.getElementById('sel-alarm');
  const wrap   = document.getElementById('alarm-custom-wrap');
  const custom = document.getElementById('inp-alarm-custom');
  const presets = [0, 15, 30, 60];

  if (presets.includes(min)) {
    sel.value = String(min);
    wrap.classList.add('hidden');
  } else {
    sel.value = 'custom';
    custom.value = min > 0 ? String(min) : '';
    wrap.classList.remove('hidden');
  }
}

function onAlarmSelectChange() {
  const esCustom = document.getElementById('sel-alarm').value === 'custom';
  document.getElementById('alarm-custom-wrap').classList.toggle('hidden', !esCustom);
  if (esCustom) document.getElementById('inp-alarm-custom').focus();
}

async function saveAlarm() {
  const sel     = document.getElementById('sel-alarm');
  const errorEl = document.getElementById('alarm-error');
  errorEl.classList.add('hidden');

  let minutos = 0;
  if (sel.value === 'custom') {
    minutos = Math.floor(Number(document.getElementById('inp-alarm-custom').value));
    if (!Number.isFinite(minutos) || minutos < ALARM.MIN_MINUTOS || minutos > ALARM.MAX_MINUTOS) {
      errorEl.textContent = t('alarmErr');
      errorEl.classList.remove('hidden');
      return;
    }
  } else {
    minutos = Number(sel.value) || 0;
  }

  try {
    await set(STORAGE_KEYS.ALARM_MIN, minutos);
    await chrome.runtime.sendMessage({ type: MSG.ALARM_CONFIG, minutos });
  } catch (err) {
    console.error('[RHV] No se pudo guardar la alarma:', err);
  }

  _alarmMin = minutos;
  showSettings();
}

// ── Paso 1: token ───────────────────────────────────────────────
function showTokenError(message) {
  const errEl = document.getElementById('token-error');
  errEl.textContent = message;
  errEl.classList.remove('hidden');
}

function showTokenInfo(message) {
  const infoEl = document.getElementById('token-info');
  infoEl.textContent = message;
  infoEl.classList.remove('hidden');
}

async function verificarToken() {
  const raw = document.getElementById('inp-token').value;
  document.getElementById('token-error').classList.add('hidden');
  document.getElementById('token-info').classList.add('hidden');

  if (!raw.trim()) {
    showTokenError(t('errVacio'));
    return;
  }

  // Fallback de pegado: acepta la línea completa {"accessToken":"..."}, URLs, etc.
  const token = normalizarToken(raw);
  if (!token) {
    showTokenError(t('errFormato'));
    return;
  }

  if (token !== raw.trim()) {
    document.getElementById('inp-token').value = token;
    showTokenInfo(t('tokenCleaned'));
  }

  const ok = await procesarToken(token);
  if (!ok) {
    // Si el token limpio no validó, el aviso de extracción solo confunde.
    document.getElementById('token-info').classList.add('hidden');
    showTokenError(t('errInvalido'));
  }
}

/**
 * Verifica el token contra el SW, lo guarda y prepara el paso siguiente.
 * @returns {Promise<boolean>} true si el token es válido y quedó guardado.
 */
async function procesarToken(rawToken) {
  if (_procesando) return false;

  // Idempotente: el path automático ya trae el token limpio desde storage.
  const token = normalizarToken(rawToken);
  if (!token) return false;

  _procesando = true;

  const btn = document.getElementById('btn-verificar');
  btn.disabled = true;
  btn.textContent = '⏳';

  try {
    const data = await chrome.runtime.sendMessage({ type: MSG.VERIFICAR, token });
    if (!data?.ok) return false;

    _servidores = data.servidores || [];
    // Se guarda el token que el SW validó (normalizado), no el texto crudo.
    await set(STORAGE_KEYS.TOKEN, data.token || token);

    document.getElementById('servers-ok-msg').textContent = t('serversOk', { n: _servidores.length });
    renderServers(document.getElementById('server-list'), _servidores);
    document.getElementById('servers-preview').classList.remove('hidden');

    if (_settingsMode) setTimeout(goDashboard, 900);
    else setTimeout(() => goToStep(2), 900);

    return true;
  } catch (err) {
    console.error('[RHV] Error verificando token:', err);
    return false;
  } finally {
    _procesando = false;
    btn.disabled = false;
    btn.textContent = t('btnVerificar');
  }
}

// ── Paso 2: API key ─────────────────────────────────────────────
async function guardarApiKey() {
  const key = document.getElementById('inp-apikey').value.trim();

  try {
    if (key) await set(STORAGE_KEYS.APIKEY, key);
    else     await remove(STORAGE_KEYS.APIKEY);
  } catch (err) {
    console.error('[RHV] No se pudo guardar la API key:', err);
  }
  _apiKeyActual = key;

  if (_settingsMode) goDashboard();
  else showStep3();
}

async function saltarApiKey() {
  try {
    await remove(STORAGE_KEYS.APIKEY);
  } catch (err) {
    console.error('[RHV] No se pudo borrar la API key:', err);
  }
  _apiKeyActual = '';

  if (_settingsMode) goDashboard();
  else showStep3();
}

function showStep3() {
  renderServers(document.getElementById('server-list-final'), _servidores);
  goToStep(3);
}

// ── Paso 3 / salida ─────────────────────────────────────────────
function goDashboard() {
  window.location.href = DASHBOARD_URL;
}

async function logout() {
  stopAutoPoll();

  // Sin token no hay raids que avisar: se limpian las alarmas programadas.
  try {
    await chrome.runtime.sendMessage({ type: MSG.ALARM_SYNC, raids: [] });
  } catch (err) {
    console.warn('[RHV] No se pudieron limpiar las alarmas:', err);
  }

  try {
    await remove(STORAGE_KEYS.TOKEN);
    await remove(STORAGE_KEYS.APIKEY);
    await remove(STORAGE_KEYS.GUILDS_CACHE);
  } catch (err) {
    console.error('[RHV] No se pudo cerrar sesión:', err);
  }

  _settingsMode = false;
  _servidores   = [];
  _apiKeyActual = '';
  _apikeyCancel = false;

  document.getElementById('btn-cancelar-token').classList.add('hidden');
  document.getElementById('steps-indicator').classList.remove('hidden');
  document.getElementById('guide-tabs').classList.remove('hidden');
  document.getElementById('inp-token').value = '';
  document.getElementById('inp-apikey').value = '';
  document.getElementById('token-info').classList.add('hidden');
  document.getElementById('token-error').classList.add('hidden');
  document.getElementById('auto-error').classList.add('hidden');
  document.getElementById('servers-preview').classList.add('hidden');

  goToStep(1);
  showGuide('auto');
  applyLang();
}

// ── Render ──────────────────────────────────────────────────────
function renderServers(container, servidores) {
  container.innerHTML = servidores.map(s => `
    <div class="server-item">
      <span>⚔ ${escHtml(s.name)}</span>
      ${s.premium ? `<span class="premium">${t('premium')}</span>` : ''}
    </div>`).join('');
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Listeners ───────────────────────────────────────────────────
function wireListeners() {
  document.getElementById('btn-es').addEventListener('click', () => setLanguage('es'));
  document.getElementById('btn-en').addEventListener('click', () => setLanguage('en'));

  document.getElementById('s0-btn-token').addEventListener('click', editToken);
  document.getElementById('s0-btn-apikey').addEventListener('click', editApiKey);
  document.getElementById('s0-btn-alarm').addEventListener('click', showAlarm);
  document.getElementById('s0-btn-logout').addEventListener('click', logout);
  document.getElementById('s0-btn-back').addEventListener('click', goDashboard);

  document.getElementById('tab-auto').addEventListener('click', () => showGuide('auto'));
  document.getElementById('tab-manual').addEventListener('click', () => showGuide('manual'));
  document.getElementById('btn-recheck').addEventListener('click', () => checkCaptured(true));

  document.getElementById('btn-verificar').addEventListener('click', verificarToken);
  document.getElementById('btn-cancelar-token').addEventListener('click', showSettings);

  document.getElementById('btn-continuar').addEventListener('click', guardarApiKey);
  document.getElementById('btn-saltar').addEventListener('click', () => {
    if (_apikeyCancel) showSettings();
    else saltarApiKey();
  });

  document.getElementById('sel-alarm').addEventListener('change', onAlarmSelectChange);
  document.getElementById('btn-alarm-cancel').addEventListener('click', showSettings);
  document.getElementById('btn-alarm-save').addEventListener('click', saveAlarm);
  document.getElementById('inp-alarm-custom').addEventListener('keydown', e => {
    if (e.key === 'Enter') saveAlarm();
  });

  document.getElementById('btn-entrar').addEventListener('click', goDashboard);
  document.getElementById('btn-info').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/info.html') });
  });

  // Enter en los inputs
  document.getElementById('inp-token').addEventListener('keydown', e => {
    if (e.key === 'Enter') verificarToken();
  });
  document.getElementById('inp-apikey').addEventListener('keydown', e => {
    if (e.key === 'Enter') guardarApiKey();
  });
}

init();
