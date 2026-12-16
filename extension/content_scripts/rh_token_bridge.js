/**
 * rh_token_bridge.js — puente entre el hook (main world) y la extensión (isolated world).
 *
 * Los scripts en world: "MAIN" no tienen chrome.runtime, así que el hook no puede
 * hablar con el service worker. Este script corre en el isolated world por defecto,
 * escucha el CustomEvent('rhv:token') del documento y lo reenvía con sendMessage.
 *
 * El token lo valida igual el service worker contra /api/auth antes de guardarlo,
 * por lo que un evento falsificado por la página no alcanza para inyectar basura.
 */
(() => {
  'use strict';

  const EVENT_NAME = 'rhv:token';
  const MIN_LEN = 20;
  const MAX_LEN = 512;

  // Sincronizado con MSG.TOKEN_CAPTURED de modules/constants.js (los content
  // scripts son clásicos: no pueden importar módulos ES).
  const MSG_TYPE = 'RH_TOKEN_CAPTURED';

  let lastSent = null;

  document.addEventListener(EVENT_NAME, (event) => {
    const token = event?.detail;
    if (typeof token !== 'string') return;

    const clean = token.trim();
    if (clean.length < MIN_LEN || clean.length > MAX_LEN) return;
    if (clean === lastSent) return;
    lastSent = clean;

    try {
      chrome.runtime.sendMessage({ type: MSG_TYPE, token: clean }, () => {
        // Leer lastError evita el warning "message port closed" cuando no hay respuesta.
        void chrome.runtime.lastError;
      });
    } catch (err) {
      // Extensión recargada/actualizada: el contexto quedó inválido.
      console.warn('[RHV] No se pudo enviar el token:', err?.message ?? err);
    }
  }, true);
})();
