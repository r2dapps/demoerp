/**
 * Supabase adapter - PLANNED (Phase 7). Not registered in adapters/index.js until complete.
 *
 * Uses the PostgREST HTTP API directly (no SDK, no build step).
 * Table layout per store (see docs/STORAGE_ADAPTERS.md for the SQL):
 *   id text primary key, data jsonb not null, firm_id uuid not null,
 *   created_at timestamptz, updated_at timestamptz, plus generated columns for each index.
 * Binary files go to Supabase Storage bucket `documents`; the `files` table stores the object path.
 *
 * Security: the anon key is public by design. Row Level Security MUST restrict every table
 * to the signed-in user's firm_id. Never put the service_role key in the browser.
 */

import { StorageAdapter } from './base.js';

export class SupabaseAdapter extends StorageAdapter {
  constructor({ url, anonKey, getAccessToken }) {
    super();
    this.url = url;
    this.anonKey = anonKey;
    this.getAccessToken = getAccessToken;
  }

  get name() { return 'Supabase'; }
  get isLocal() { return false; }

  async #request(path, { method = 'GET', body, headers = {} } = {}) {
    const token = (await this.getAccessToken?.()) || this.anonKey;
    const res = await fetch(`${this.url}/rest/v1/${path}`, {
      method,
      headers: { apikey: this.anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Supabase ${method} ${path} failed: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  }

  async init() {
    // TODO(Phase 7): sign-in flow (Supabase Auth), resolve firm_id, verify tables exist with a HEAD request per store.
    throw new Error('Supabase adapter is not complete. See docs/PHASES.md Phase 7.');
  }

  async get(store, id) {
    const rows = await this.#request(`${store}?id=eq.${encodeURIComponent(id)}&select=data`);
    return rows[0]?.data ?? null;
  }

  async getAll(store) {
    // TODO(Phase 7): paginate with Range headers for tables over 1000 rows.
    const rows = await this.#request(`${store}?select=data`);
    return rows.map((r) => r.data);
  }

  async getByIndex(store, index, value) {
    const rows = await this.#request(`${store}?data->>${index}=eq.${encodeURIComponent(value)}&select=data`);
    return rows.map((r) => r.data);
  }

  async put(store, record) {
    await this.bulkPut(store, [record]);
    return record;
  }

  async bulkPut(store, records) {
    // TODO(Phase 7): files store must upload blobs to Storage first and save the object path.
    const rows = records.map((r) => ({ id: r.id, data: r, created_at: r.createdAt, updated_at: r.updatedAt }));
    await this.#request(store, { method: 'POST', body: rows, headers: { Prefer: 'resolution=merge-duplicates' } });
    return records.length;
  }

  async delete(store, id) {
    await this.#request(`${store}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async clear(store) {
    await this.#request(`${store}?id=not.is.null`, { method: 'DELETE' });
  }

  async count(store) {
    return (await this.getAll(store)).length;
  }

  async replaceAll(data) {
    // TODO(Phase 7): implement as a Postgres function (rpc/replace_all) so restore is atomic.
    for (const [store, records] of Object.entries(data)) {
      await this.clear(store);
      if (records.length) await this.bulkPut(store, records);
    }
  }
}
