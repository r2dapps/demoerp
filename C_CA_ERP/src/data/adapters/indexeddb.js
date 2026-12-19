/** IndexedDB adapter. Default storage engine: all data stays in this browser profile. */

import { StorageAdapter } from './base.js';
import { DB_NAME, SCHEMA_VERSION, STORES } from '../schema.js';
import { AppError } from '../../core/errors.js';

const reqToPromise = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const txDone = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    tx.onerror = () => reject(tx.error);
  });

export class IndexedDBAdapter extends StorageAdapter {
  constructor({ dbName = DB_NAME } = {}) {
    super();
    this.dbName = dbName;
    this.db = null;
  }

  get name() { return 'IndexedDB (this browser)'; }
  get isLocal() { return true; }

  async init() {
    if (!('indexedDB' in window)) {
      throw new AppError('This browser does not support IndexedDB. Use a current version of Chrome, Edge, Firefox or Safari.', { code: 'NO_IDB' });
    }
    this.db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, SCHEMA_VERSION);
      req.onupgradeneeded = (event) => this.#upgrade(req.result, req.transaction, event.oldVersion);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new AppError('Database upgrade is blocked. Close other tabs running this application and reload.', { code: 'IDB_BLOCKED' }));
    });
    this.db.onversionchange = () => {
      this.db.close();
      alert('The database was upgraded in another tab. This page will reload.');
      location.reload();
    };
  }

  /** Schema migrations. Add a new `if (oldVersion < N)` block for each SCHEMA_VERSION bump. */
  #upgrade(db, tx, oldVersion) {
    if (oldVersion < 1) {
      for (const [name, def] of Object.entries(STORES)) {
        const store = db.objectStoreNames.contains(name) ? tx.objectStore(name) : db.createObjectStore(name, { keyPath: 'id' });
        for (const idx of def.indexes) {
          if (!store.indexNames.contains(idx)) store.createIndex(idx, idx, { unique: false });
        }
      }
    }
  }

  #store(name, mode = 'readonly') {
    if (!this.db) throw new AppError('Database is not initialised', { code: 'DB_NOT_READY' });
    if (!STORES[name]) throw new AppError(`Unknown store: ${name}`, { code: 'UNKNOWN_STORE' });
    const tx = this.db.transaction(name, mode);
    return { tx, store: tx.objectStore(name) };
  }

  async get(storeName, id) {
    const { store } = this.#store(storeName);
    return (await reqToPromise(store.get(id))) ?? null;
  }

  async getAll(storeName) {
    const { store } = this.#store(storeName);
    return reqToPromise(store.getAll());
  }

  async getByIndex(storeName, index, value) {
    const { store } = this.#store(storeName);
    if (!store.indexNames.contains(index)) {
      const all = await reqToPromise(store.getAll());
      return all.filter((r) => r[index] === value);
    }
    if (value === null || value === undefined || typeof value === 'boolean') {
      const all = await reqToPromise(store.getAll());
      return all.filter((r) => r[index] === value);
    }
    return reqToPromise(store.index(index).getAll(value));
  }

  async put(storeName, record) {
    const { tx, store } = this.#store(storeName, 'readwrite');
    store.put(record);
    await txDone(tx);
    return record;
  }

  async bulkPut(storeName, records) {
    const { tx, store } = this.#store(storeName, 'readwrite');
    for (const r of records) store.put(r);
    await txDone(tx);
    return records.length;
  }

  async delete(storeName, id) {
    const { tx, store } = this.#store(storeName, 'readwrite');
    store.delete(id);
    await txDone(tx);
  }

  async clear(storeName) {
    const { tx, store } = this.#store(storeName, 'readwrite');
    store.clear();
    await txDone(tx);
  }

  async count(storeName) {
    const { store } = this.#store(storeName);
    return reqToPromise(store.count());
  }

  async replaceAll(data) {
    const names = Object.keys(data).filter((n) => STORES[n]);
    const tx = this.db.transaction(names, 'readwrite');
    for (const name of names) {
      const store = tx.objectStore(name);
      store.clear();
      for (const r of data[name]) store.put(r);
    }
    await txDone(tx);
  }

  async close() {
    this.db?.close();
    this.db = null;
  }
}
