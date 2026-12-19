/**
 * Storage adapter contract.
 *
 * The application never talks to a database directly. It calls the DataService (data/db.js),
 * which calls exactly one adapter implementing the methods below. To move to Firebase,
 * Supabase, SQLite or Google Sheets, implement this class and register it in data/adapters/index.js.
 * See docs/STORAGE_ADAPTERS.md for the full contract, table layouts and migration steps.
 *
 * Rules every adapter must follow:
 *  - Records are plain JSON objects with a string `id`. Return copies, never live references.
 *  - `put` is an upsert. `bulkPut` must be atomic where the backend allows it.
 *  - The `files` store holds `{ id, blob, name, type, size }`; adapters without blob support
 *    must store the binary elsewhere (object storage) and return a Blob on `get`.
 *  - Throw errors; never swallow them. The DataService maps them to user messages.
 */
export class StorageAdapter {
  /** Human readable name shown in Settings. */
  get name() { return 'Abstract adapter'; }

  /** True when data stays on this device only. */
  get isLocal() { return true; }

  /** Open connections, create tables or object stores. */
  async init() { throw new Error('init() not implemented'); }

  /** @returns {Promise<object|null>} */
  async get(store, id) { throw new Error('get() not implemented'); }

  /** @returns {Promise<object[]>} */
  async getAll(store) { throw new Error('getAll() not implemented'); }

  /** Records whose indexed field equals value. @returns {Promise<object[]>} */
  async getByIndex(store, index, value) { throw new Error('getByIndex() not implemented'); }

  /** Insert or replace. @returns {Promise<object>} the stored record */
  async put(store, record) { throw new Error('put() not implemented'); }

  /** Insert or replace many records in one transaction. */
  async bulkPut(store, records) { throw new Error('bulkPut() not implemented'); }

  async delete(store, id) { throw new Error('delete() not implemented'); }

  async clear(store) { throw new Error('clear() not implemented'); }

  async count(store) { throw new Error('count() not implemented'); }

  /**
   * Replace the content of several stores atomically (used by backup restore).
   * @param {Record<string, object[]>} data
   */
  async replaceAll(data) { throw new Error('replaceAll() not implemented'); }

  /** Optional: release resources. */
  async close() {}
}
