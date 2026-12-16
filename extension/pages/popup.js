/**
 * Popup — punto de entrada del icono.
 *
 * Fase 1: muestra si hay token guardado y abre dashboard / configuración.
 * El estado se lee directo de chrome.storage.local (el popup es una página
 * de la extensión, no necesita mensajería para eso).
 */

import { get } from '../modules/storage.js';
import { STORAGE_KEYS } from '../modules/constants.js';
import { initLang, t } from '../modules/i18n.js';
import { leerCarpeta, consultarPermiso } from '../modules/wow_fs.js';

const DASHBOARD_URL = chrome.runtime.getURL('pages/dashboard.html');
const CONFIG_URL    = chrome.runtime.getURL('pages/config.html');
const INFO_URL      = chrome.runtime.getURL('pages/info.html');

/** Abre una página de la extensión en una pestaña nueva. */
function openTab(url) {
  chrome.tabs.create({ url });
}

/**
 * Pinta el estado del token y los labels.
 * @param {string|undefined} token
 */
function render(token) {
  const hasToken = typeof token === 'string' && token.length > 0;

  document.getElementById('status-dot').classList.toggle('ok', hasToken);
  document.getElementById('status-title').textContent = t(hasToken ? 'popupStatusOkTitle' : 'popupStatusNoTitle');
  document.getElementById('status-sub').textContent   = t(hasToken ? 'popupStatusOkSub'   : 'popupStatusNoSub');
  document.getElementById('popup-hint').textContent   = t(hasToken ? 'popupHintOk'        : 'popupHintNoToken');
  document.getElementById('btn-dashboard').textContent = t('btnDashboard');
  document.getElementById('btn-config').textContent    = t('btnConfig');
  document.getElementById('btn-info').textContent      = `ℹ ${t('btnInfo')}`;
  document.getElementById('popup-discord').textContent = t('popupDiscord');
}

async function init() {
  // El idioma es crítico para pintar; si falla, seguimos en 'es' por defecto.
  try {
    await initLang();
  } catch (err) {
    console.error('[RHV] No se pudo leer el idioma:', err);
  }

  document.getElementById('popup-version').textContent = `v${chrome.runtime.getManifest().version}`;

  document.getElementById('btn-dashboard').addEventListener('click', () => openTab(DASHBOARD_URL));
  document.getElementById('btn-config').addEventListener('click', () => openTab(CONFIG_URL));
  document.getElementById('btn-info').addEventListener('click', () => openTab(INFO_URL));

  let token;
  try {
    token = await get(STORAGE_KEYS.TOKEN);
  } catch (err) {
    console.error('[RHV] No se pudo leer el token:', err);
  }

  render(token);
  await initWowNotice();
}

/**
 * Si la exportación a WoW está activa y Chrome perdió el permiso de la carpeta,
 * muestra el aviso y un atajo al dashboard para reconectarla.
 */
async function initWowNotice() {
  let enabled = false;
  let handle = null;
  let permiso = 'prompt';

  try {
    enabled = Boolean(await get(STORAGE_KEYS.WOW_ENABLED));
    if (enabled) {
      handle = await leerCarpeta();
      if (handle) permiso = await consultarPermiso(handle);
    }
  } catch (err) {
    console.warn('[RHV] No se pudo leer el estado de la carpeta:', err?.message ?? err);
    return;
  }

  const needs = enabled && Boolean(handle) && permiso !== 'granted';
  const hint = document.getElementById('popup-wow-hint');
  const btn = document.getElementById('btn-wow-reconnect');

  hint.classList.toggle('hidden', !needs);
  btn.classList.toggle('hidden', !needs);
  if (!needs) return;

  hint.textContent = t('popupWowNeedsPermission');
  btn.textContent = t('popupWowReconnect');
  btn.addEventListener('click', () => openTab(`${DASHBOARD_URL}?wow=1`));
}

init();
