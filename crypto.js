/* Real client-side encryption: PBKDF2-SHA256 (250,000 iterations) + AES-GCM-256 + IndexedDB */
const MemoriaVault = (() => {
  const DB_NAME = "memoria_vault_db_v1";
  const DB_VER = 1;
  let db = null;
  let masterKey = null;

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const fromB64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

  function openDB() {
    if (db) return Promise.resolve(db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta", { keyPath: "id" });
        if (!d.objectStoreNames.contains("records")) d.createObjectStore("records", { keyPath: "id" });
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(store, key) {
    const d = await openDB();
    return new Promise((res, rej) => {
      const r = d.transaction(store, "readonly").objectStore(store).get(key);
      r.onsuccess = () => res(r.result || null);
      r.onerror = () => rej(r.error);
    });
  }

  async function idbPut(store, val) {
    const d = await openDB();
    return new Promise((res, rej) => {
      const r = d.transaction(store, "readwrite").objectStore(store).put(val);
      r.onsuccess = () => res(val);
      r.onerror = () => rej(r.error);
    });
  }

  async function idbDelete(store, key) {
    const d = await openDB();
    return new Promise((res, rej) => {
      const r = d.transaction(store, "readwrite").objectStore(store).delete(key);
      r.onsuccess = () => res();
      r.onerror = () => rej(r.error);
    });
  }

  async function idbGetAll(store) {
    const d = await openDB();
    return new Promise((res, rej) => {
      const r = d.transaction(store, "readonly").objectStore(store).getAll();
      r.onsuccess = () => res(r.result || []);
      r.onerror = () => rej(r.error);
    });
  }

  async function deriveKey(passphrase, saltBytes) {
    const baseKey = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations: 250000, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptObj(obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, masterKey, enc.encode(JSON.stringify(obj)));
    return { iv: b64(iv), ct: b64(ct) };
  }

  async function decryptObj(payload) {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(payload.iv) },
      masterKey,
      fromB64(payload.ct)
    );
    return JSON.parse(dec.decode(pt));
  }

  async function hasVault() {
    return Boolean(await idbGet("meta", "auth"));
  }

  async function setup(passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    masterKey = await deriveKey(passphrase, salt);
    const verifier = await encryptObj({ ok: "MEMORIA_OK" });
    await idbPut("meta", { id: "auth", salt: b64(salt), verifier });
  }

  async function unlock(passphrase) {
    const auth = await idbGet("meta", "auth");
    if (!auth) throw new Error("No vault found.");
    const candidate = await deriveKey(passphrase, fromB64(auth.salt));
    masterKey = candidate;
    try {
      const check = await decryptObj(auth.verifier);
      if (check.ok !== "MEMORIA_OK") throw new Error("Invalid");
      return true;
    } catch {
      masterKey = null;
      return false;
    }
  }

  function lock() { masterKey = null; }
  function isUnlocked() { return Boolean(masterKey); }

  async function saveRecord(type, data) {
    const id = data.id || `${type}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record = { ...data, id, type, updatedAt: new Date().toISOString() };
    const encrypted = await encryptObj(record);
    await idbPut("records", { id, type, payload: encrypted });
    return record;
  }

  async function deleteRecord(id) {
    await idbDelete("records", id);
  }

  async function loadAllRecords() {
    const rows = await idbGetAll("records");
    const out = [];
    for (const row of rows) {
      out.push(await decryptObj(row.payload));
    }
    return out;
  }

  async function exportRawBackup() {
    const auth = await idbGet("meta", "auth");
    const records = await idbGetAll("records");
    return { app: "MEMORIA", version: 1, exportedAt: new Date().toISOString(), auth, records };
  }

  async function importRawBackup(backup) {
    if (!backup?.auth || !Array.isArray(backup?.records)) throw new Error("Invalid backup file.");
    await idbPut("meta", backup.auth);
    for (const r of backup.records) {
      await idbPut("records", r);
    }
  }

  return { hasVault, setup, unlock, lock, isUnlocked, saveRecord, deleteRecord, loadAllRecords, exportRawBackup, importRawBackup };
})();
