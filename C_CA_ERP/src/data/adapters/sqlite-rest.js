/**
 * SQLite adapter over a small local REST service - PLANNED (Phase 7). Not registered until complete.
 *
 * A browser cannot open a SQLite file directly. The supported design is a tiny local service
 * (Node, Python or Go) that owns the .db file and exposes the endpoints below on http://localhost.
 * The contract is identical for every store, so the service is generic:
 *
 *   GET    /api/:store              -> 200 [record, ...]
 *   GET    /api/:store/:id          -> 200 record | 404
 *   GET    /api/:store?index=k&value=v -> 200 [record, ...]
 *   PUT    /api/:store/:id          body record -> 200 record
 *   POST   /api/:store/bulk         body [record] -> 200 { count }
 *   DELETE /api/:store/:id          -> 204
 *   DELETE /api/:store              -> 204 (clear)
 *   GET    /api/:store/count        -> 200 { count }
 *   POST   /api/restore             body { store: [records] } -> 200 (single SQL transaction)
 *   PUT    /api/files/:id           multipart: file + metadata JSON; GET returns the binary
 *
 * Table layout (one per store): id TEXT PRIMARY KEY, data TEXT (JSON), created_at TEXT, updated_at TEXT,
 * with expression indexes on json_extract(data, '$.<index>') for each index in schema.js.
 */

import { StorageAdapter } from './base.js';

export class SqliteRestAdapter extends StorageAdapter {
  constructor({ baseUrl = 'http://localhost:8787' } = {}) {
    super();
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  get name() { return 'SQLite (local service)'; }
  get isLocal() { return true; }

  async #req(path, opts = {}) {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...opts,
      headers: opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`SQLite service error ${res.status}: ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  }

  async init() {
    // TODO(Phase 7): GET /api/health, compare schema version, fail with a clear message if the service is down.
    throw new Error('SQLite adapter is not complete. See docs/PHASES.md Phase 7.');
  }

  get(store, id) { return this.#req(`/api/${store}/${encodeURIComponent(id)}`); }
  async getAll(store) { return (await this.#req(`/api/${store}`)) || []; }
  async getByIndex(store, index, value) {
    return (await this.#req(`/api/${store}?index=${encodeURIComponent(index)}&value=${encodeURIComponent(value)}`)) || [];
  }
  put(store, record) {
    // TODO(Phase 7): files store -> multipart upload of record.blob.
    return this.#req(`/api/${store}/${encodeURIComponent(record.id)}`, { method: 'PUT', body: JSON.stringify(record) });
  }
  async bulkPut(store, records) {
    const r = await this.#req(`/api/${store}/bulk`, { method: 'POST', body: JSON.stringify(records) });
    return r?.count ?? records.length;
  }
  delete(store, id) { return this.#req(`/api/${store}/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  clear(store) { return this.#req(`/api/${store}`, { method: 'DELETE' }); }
  async count(store) { return (await this.#req(`/api/${store}/count`))?.count ?? 0; }
  replaceAll(data) { return this.#req('/api/restore', { method: 'POST', body: JSON.stringify(data) }); }
}
