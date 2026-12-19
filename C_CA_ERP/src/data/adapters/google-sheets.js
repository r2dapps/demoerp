/**
 * Google Sheets adapter - PLANNED (Phase 8, lowest priority). Not registered until complete.
 *
 * Design: a Google Apps Script web app bound to one spreadsheet acts as the backend.
 * One sheet per store, columns: id | json | created_at | updated_at.
 * The Apps Script exposes doPost(e) handling { op, store, id, record, records, index, value }
 * with the same operations as the StorageAdapter contract and returns JSON.
 *
 * Limits to accept before choosing this backend:
 *  - Apps Script quotas (execution time, daily calls) make it suitable only for small firms.
 *  - No real transactions: restore uses LockService and writes sheet by sheet.
 *  - Documents (binary files) must go to Google Drive; the files sheet stores the Drive file id.
 *  - Apps Script web apps redirect; fetch with redirect: 'follow' and send text/plain bodies to avoid CORS preflight.
 *  - Deploy the web app as "Execute as: Me" and "Who has access: Anyone within the organisation" where possible,
 *    and require a shared secret header that the script checks. The secret is visible to anyone with the HTML,
 *    so restrict the deployment to your Google Workspace domain.
 */

import { StorageAdapter } from './base.js';

export class GoogleSheetsAdapter extends StorageAdapter {
  constructor({ webAppUrl }) {
    super();
    this.webAppUrl = webAppUrl;
  }

  get name() { return 'Google Sheets'; }
  get isLocal() { return false; }

  async #call(payload) {
    const res = await fetch(this.webAppUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`Apps Script error ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(json.error);
    return json.result;
  }

  async init() {
    // TODO(Phase 8): call { op: 'init', stores } so the script creates missing sheets.
    throw new Error('Google Sheets adapter is not complete. See docs/PHASES.md Phase 8.');
  }

  get(store, id) { return this.#call({ op: 'get', store, id }); }
  getAll(store) { return this.#call({ op: 'getAll', store }); }
  getByIndex(store, index, value) { return this.#call({ op: 'getByIndex', store, index, value }); }
  put(store, record) { return this.#call({ op: 'put', store, record }); }
  bulkPut(store, records) { return this.#call({ op: 'bulkPut', store, records }); }
  delete(store, id) { return this.#call({ op: 'delete', store, id }); }
  clear(store) { return this.#call({ op: 'clear', store }); }
  count(store) { return this.#call({ op: 'count', store }); }
  replaceAll(data) { return this.#call({ op: 'replaceAll', data }); }
}
