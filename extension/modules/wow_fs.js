/**
 * wow_fs.js — carpeta del addon de WoW vía File System Access API.
 *
 * El handle se guarda en IndexedDB, que es compartido por todo el origen de la
 * extensión: la página del dashboard lo elige y el service worker lo usa para
 * escribir `Data.lua` sin pestaña abierta (comprobado en el spike A2).
 *
 * Sin `chrome.*`: solo IndexedDB, File System Access y helpers puros.
 */

const DB_NAME = 'rev-wow-fs';
const STORE = 'handles';
const KEY = 'dir';

/** Archivo que escribe la extensión (contrato DATA_FORMAT.md). */
export const ARCHIVO_DATOS = 'Data.lua';

/** Marca que identifica la carpeta correcta del addon. */
export const ARCHIVO_TOC = 'RaidEventsViewer.toc';

// ── IndexedDB ───────────────────────────────────────────────────────────────

function abrirDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(clave, valor) {
  return abrirDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(valor, clave);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  }));
}

function idbGet(clave) {
  return abrirDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(clave);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  }));
}

// ── Handle ──────────────────────────────────────────────────────────────────

/** Guarda (o reemplaza) la carpeta elegida. */
export function guardarCarpeta(handle) {
  return idbPut(KEY, handle);
}

/** Devuelve la carpeta elegida, o `null` si todavía no hay ninguna. */
export function leerCarpeta() {
  return idbGet(KEY);
}

/** `granted` | `prompt` | `denied` para lectura/escritura. */
export function consultarPermiso(handle) {
  return handle.queryPermission({ mode: 'readwrite' });
}

/** Pide permiso otra vez. Requiere un gesto del usuario (clic). */
export function pedirPermiso(handle) {
  return handle.requestPermission({ mode: 'readwrite' });
}

/**
 * Una carpeta es válida si contiene `RaidEventsViewer.toc`.
 * Evita escribir `Data.lua` en una carpeta equivocada.
 */
export async function esCarpetaValida(handle) {
  try {
    await handle.getFileHandle(ARCHIVO_TOC);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reemplaza `Data.lua` completo (nunca append). `createWritable` confirma al
 * cerrar, así que el addon no puede leer un archivo a medias.
 * @returns {Promise<{bytes:number, ms:number}>}
 */
export async function escribirDataLua(handle, texto) {
  const inicio = Date.now();
  const archivo = await handle.getFileHandle(ARCHIVO_DATOS, { create: true });
  const escritura = await archivo.createWritable();
  await escritura.write(texto);
  await escritura.close();
  const file = await archivo.getFile();
  return { bytes: file.size, ms: Date.now() - inicio };
}
