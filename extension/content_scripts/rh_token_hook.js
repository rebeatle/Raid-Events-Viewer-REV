/**
 * rh_token_hook.js — captura del accessToken en el MAIN world de raid-helper.xyz.
 *
 * Corre como script de la página (world: "MAIN"), así que:
 *   · NO tiene APIs de extensión (no existe chrome.runtime).
 *   · Debe ser standalone: no importa módulos.
 *
 * Cuando detecta un token lo publica como CustomEvent('rhv:token') sobre `document`.
 * El puente (rh_token_bridge.js, isolated world) lo escucha y lo manda al service worker.
 *
 * Vía principal: interceptar fetch y XMLHttpRequest (el token viaja en el body del
 * POST a api/events/). Vía secundaria: sondeo heurístico de localStorage/sessionStorage.
 */
(() => {
  'use strict';

  // Evita doble instalación si el script se inyectara dos veces.
  if (window.__rhvHookInstalled) return;
  window.__rhvHookInstalled = true;

  const EVENT_NAME = 'rhv:token';
  const MIN_LEN = 20;
  const MAX_LEN = 512;
  const POLL_MS = 2000;
  const POLL_MAX = 15; // ~30 s de sondeo

  let lastEmitted = null;

  /** Publica el token si es plausible y distinto del último emitido. */
  function emit(rawToken) {
    if (typeof rawToken !== 'string') return;
    const token = rawToken.trim();
    if (token.length < MIN_LEN || token.length > MAX_LEN) return;
    if (token === lastEmitted) return;
    lastEmitted = token;
    try {
      document.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: token }));
    } catch (_) {
      // Nunca romper la página por un fallo del hook.
    }
  }

  /** Busca una propiedad accessToken en un objeto anidado (máx. 4 niveles). */
  function findTokenDeep(value, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 4) return null;
    if (typeof value.accessToken === 'string' && value.accessToken) return value.accessToken;
    for (const child of Object.values(value)) {
      if (child && typeof child === 'object') {
        const found = findTokenDeep(child, depth + 1);
        if (found) return found;
      }
    }
    return null;
  }

  /** Extrae el token de un body en texto (JSON, form-urlencoded o JSON serializado). */
  function extractFromText(text) {
    if (typeof text !== 'string' || !text.includes('accessToken')) return null;

    // 1) JSON válido
    try {
      const found = findTokenDeep(JSON.parse(text));
      if (found) return found;
    } catch (_) {
      // No era JSON: seguimos con los patrones de texto.
    }

    // 2) application/x-www-form-urlencoded
    const form = text.match(/(?:^|[?&])accessToken=([^&\s]+)/);
    if (form) {
      try {
        return decodeURIComponent(form[1]);
      } catch (_) {
        return form[1];
      }
    }

    // 3) JSON roto o embebido como string
    const jsonish = text.match(/"accessToken"\s*:\s*"([^"]+)"/);
    return jsonish ? jsonish[1] : null;
  }

  /** Inspecciona el body de un request. */
  function inspectBody(body) {
    if (!body) return;
    try {
      if (typeof body === 'string') {
        const token = extractFromText(body);
        if (token) emit(token);
        return;
      }
      if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
        emit(body.get('accessToken') || '');
        return;
      }
      if (typeof FormData !== 'undefined' && body instanceof FormData) {
        const value = body.get('accessToken');
        if (typeof value === 'string') emit(value);
        return;
      }
      // Blob / ArrayBuffer / ReadableStream: no se inspeccionan (habría que consumir el body).
    } catch (_) {
      // Body exótico: ignorar.
    }
  }

  // ── fetch ──────────────────────────────────────────────────────
  const nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = function rhvFetch(input, init) {
      try {
        if (init && init.body) {
          inspectBody(init.body);
        } else if (typeof Request !== 'undefined' && input instanceof Request &&
                   input.method !== 'GET' && input.method !== 'HEAD') {
          // El body viaja dentro del Request: clonar para leerlo sin consumirlo.
          try {
            input.clone().text().then(text => {
              const token = extractFromText(text);
              if (token) emit(token);
            }).catch(() => {});
          } catch (_) {
            // Request con body ya consumido.
          }
        }
      } catch (_) {
        // Nunca romper el fetch de la página.
      }
      return nativeFetch.apply(this, arguments);
    };
  }

  // ── XMLHttpRequest ─────────────────────────────────────────────
  const xhrProto = XMLHttpRequest.prototype;
  const nativeSend = xhrProto.send;

  xhrProto.send = function rhvSend(body) {
    try {
      if (body) inspectBody(body);
    } catch (_) {
      // Nunca romper el XHR de la página.
    }
    return nativeSend.apply(this, arguments);
  };

  // ── Sondeo de storage (vía secundaria, heurística) ─────────────
  const CANDIDATE_KEYS = ['accessToken', 'access_token', 'rhv_token', 'rhAccessToken', 'token'];

  let polls = 0;
  const timer = setInterval(() => {
    polls += 1;
    try {
      for (const store of [window.localStorage, window.sessionStorage]) {
        for (const key of CANDIDATE_KEYS) {
          const value = store.getItem(key);
          if (typeof value === 'string') emit(value);
        }
        // Cualquier clave cuyo valor contenga un JSON con accessToken.
        for (let i = 0; i < store.length; i += 1) {
          const key = store.key(i);
          if (!key) continue;
          const value = store.getItem(key);
          if (typeof value === 'string' && value.includes('accessToken')) {
            const token = extractFromText(value);
            if (token) emit(token);
          }
        }
      }
    } catch (_) {
      // Storage bloqueado: ignorar.
    }
    if (polls >= POLL_MAX) clearInterval(timer);
  }, POLL_MS);
})();
