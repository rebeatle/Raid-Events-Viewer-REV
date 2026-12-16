/**
 * token.js — normalización del accessToken que el usuario pega a mano.
 *
 * En el paso manual es fácil copiar de más: la línea completa de DevTools, el body
 * del request o la URL del endpoint. Este módulo extrae la cadena útil para que el
 * usuario no tenga que limpiar el portapapeles.
 *
 * Formatos aceptados:
 *   · token pelado:                    ABC123...
 *   · línea completa de DevTools:      {"accessToken":"ABC123..."}
 *   · fragmento JSON:                  "accessToken":"ABC123..."
 *   · body form/query:                 accessToken=ABC123...   (también con ? y &)
 *   · URL del endpoint:                https://raid-helper.xyz/api/auth/ABC123...
 *   · prefijo de autorización:         Bearer ABC123...
 *   · comillas o puntuación alrededor: "ABC123...",
 *
 * Módulo puro (sin chrome.*): lo usan la página de config y el service worker.
 * Devuelve '' si no queda nada plausible; la validación real la hace la API.
 */

const MAX_LEN = 512;
// Caracteres típicos de un token de Discord: base64url + separadores.
const CHARSET = /^[A-Za-z0-9._~+/=-]+$/;

/**
 * @param {unknown} raw
 * @returns {string} token limpio o '' si no se pudo extraer
 */
export function normalizarToken(raw) {
  if (typeof raw !== 'string') return '';

  // JSON copiado desde un log con los quotes escapados: {\"accessToken\":\"...\"}
  let token = raw.replace(/\\(["'{}])/g, '$1').trim();
  if (!token) return '';

  // 1) URL del endpoint de auth: .../api/auth/<token>
  let extraido = false;
  const desdeUrl = token.match(/\/api\/auth\/([^/?#\s]+)/i);
  if (desdeUrl) {
    try {
      token = decodeURIComponent(desdeUrl[1]);
    } catch (_) {
      token = desdeUrl[1];
    }
    extraido = true;
  } else {
    // 2) JSON, fragmento o query con la clave accessToken
    // Se captura hasta el delimitador y luego se valida el charset completo,
    // así un valor con caracteres raros se rechaza entero (y no queda cortado).
    const desdeCampo = token.match(/["']?accessToken["']?\s*[:=]\s*["']?([^"'\s,}&]+)/i);
    if (desdeCampo) {
      token = desdeCampo[1];
      extraido = true;
    }
  }

  // Si parece JSON/JS pero no se reconoció la clave, no se intenta "adivinar":
  // recortar las llaves dejaría un campo suelto (p. ej. `accessToken`) como token.
  if (!extraido && (/[{}]/.test(token) || /accessToken/i.test(token))) return '';

  // 3) Prefijo Bearer y puntuación/comillas que hayan quedado en los bordes
  token = token.replace(/^Bearer\s+/i, '');
  // Recorta (en bucle) comillas, llaves, comas y espacios que rodeen al token.
  let antes;
  do {
    antes = token;
    token = token.replace(/^[\s"'`{},;:]+|[\s"'`{},;:]+$/g, '');
  } while (token !== antes);

  if (!token || token.length > MAX_LEN || !CHARSET.test(token)) return '';
  return token;
}
