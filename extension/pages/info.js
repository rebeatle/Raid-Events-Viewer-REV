/**
 * Info — página "Acerca de".
 *
 * Explica en lenguaje llano qué hace la extensión, cómo se usa, qué permisos pide
 * y —lo más importante— que no se recopila nada: todo queda en el navegador.
 * El correo de contacto se muestra como texto plano (sin mailto) con botón para copiar.
 */

import { initLang, getLang, setLang, t } from '../modules/i18n.js';

const CONTACT_EMAIL = 'rebeatle.dev@gmail.com';

function applyLang() {
  document.documentElement.lang = getLang();

  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.dataset.i18n);
  });

  document.getElementById('btn-es').classList.toggle('active', getLang() === 'es');
  document.getElementById('btn-en').classList.toggle('active', getLang() === 'en');
}

async function setLanguage(lang) {
  await setLang(lang);
  applyLang();
}

/**
 * Copia el correo al portapapeles. Si el navegador no lo permite, el correo
 * queda visible igual para copiarlo a mano.
 */
async function copyEmail() {
  const btn = document.getElementById('btn-copy-email');
  try {
    await navigator.clipboard.writeText(CONTACT_EMAIL);
    btn.textContent = t('infoContactCopied');
    setTimeout(() => { btn.textContent = t('infoContactCopy'); }, 2000);
  } catch (err) {
    console.error('[RHV] No se pudo copiar el correo:', err);
  }
}

async function init() {
  try {
    await initLang();
  } catch (err) {
    console.error('[RHV] No se pudo leer el idioma:', err);
  }

  document.getElementById('info-version').textContent = `v${chrome.runtime.getManifest().version}`;
  document.getElementById('info-email').textContent = CONTACT_EMAIL;

  document.getElementById('btn-es').addEventListener('click', () => setLanguage('es'));
  document.getElementById('btn-en').addEventListener('click', () => setLanguage('en'));
  document.getElementById('btn-copy-email').addEventListener('click', copyEmail);

  applyLang();
}

init();
