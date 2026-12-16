/**
 * Wrapper promisificado de chrome.storage.local.
 *
 * Reemplaza el localStorage de la webapp original. Solo lo usan contextos con
 * APIs de extensión (service worker y páginas), nunca el content script main world.
 *
 * La API de storage en MV3 ya devuelve Promises: los errores se propagan como
 * rechazo, así que los llamadores deben usar try/catch o .catch().
 */

/** Devuelve el valor de una clave, o undefined si no existe. */
export function get(key) {
  return chrome.storage.local.get(key).then(obj => obj[key]);
}

/** Guarda una clave con su valor. */
export function set(key, value) {
  return chrome.storage.local.set({ [key]: value });
}

/** Elimina una clave. */
export function remove(key) {
  return chrome.storage.local.remove(key);
}

/** Devuelve un objeto con las claves pedidas. */
export function getMany(keys) {
  return chrome.storage.local.get(keys);
}

/** Borra todo el storage de la extensión. */
export function clear() {
  return chrome.storage.local.clear();
}
