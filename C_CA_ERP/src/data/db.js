/**
 * DataService: the only entry point for reading and writing records.
 * Adds ids and timestamps, enforces unique business keys, and broadcasts changes
 * on the event bus ('db:change') so views, notifications and integrations can react.
 */

import { uid, nowISO } from '../core/utils.js';
import { emit } from '../core/events.js';
import { AppError, ConflictError, NotFoundError } from '../core/errors.js';
import { STORES, UNIQUE_KEYS } from './schema.js';

class DataService {
  constructor() {
    this.adapter = null;
  }

  async init(adapter) {
    await adapter.init();
    this.adapter = adapter;
  }

  get ready() { return !!this.adapter; }
  get adapterName() { return this.adapter?.name || 'Not connected'; }

  #check(store) {
    if (!this.adapter) throw new AppError('Storage is not ready', { code: 'DB_NOT_READY' });
    if (!STORES[store]) throw new AppError(`Unknown store: ${store}`, { code: 'UNKNOWN_STORE' });
  }

  async get(store, id) {
    this.#check(store);
    if (!id) return null;
    return this.adapter.get(store, id);
  }

  async require(store, id, label = 'Record') {
    const rec = await this.get(store, id);
    if (!rec) throw new NotFoundError(label);
    return rec;
  }

  async list(store, filter) {
    this.#check(store);
    const all = await this.adapter.getAll(store);
    return filter ? all.filter(filter) : all;
  }

  async byIndex(store, index, value) {
    this.#check(store);
    return this.adapter.getByIndex(store, index, value);
  }

  async count(store) {
    this.#check(store);
    return this.adapter.count(store);
  }

  async #assertUnique(store, record) {
    const keys = UNIQUE_KEYS[store];
    if (!keys) return;
    for (const key of keys) {
      const value = record[key];
      if (value === undefined || value === null || value === '') continue;
      const matches = await this.adapter.getByIndex(store, key, value);
      if (matches.some((m) => m.id !== record.id)) {
        throw new ConflictError(`${key === 'number' ? 'Number' : key === 'receiptNumber' ? 'Receipt number' : 'Code'} "${value}" is already in use`);
      }
    }
  }

  async create(store, data, { silent = false } = {}) {
    this.#check(store);
    const ts = nowISO();
    const record = { ...data, id: data.id || uid(), createdAt: data.createdAt || ts, updatedAt: ts };
    if (await this.adapter.get(store, record.id)) throw new ConflictError('A record with this id already exists');
    await this.#assertUnique(store, record);
    await this.adapter.put(store, record);
    if (!silent) emit('db:change', { store, type: 'create', record });
    return record;
  }

  async update(store, id, patch, { silent = false } = {}) {
    this.#check(store);
    const current = await this.adapter.get(store, id);
    if (!current) throw new NotFoundError('Record');
    const record = { ...current, ...patch, id, createdAt: current.createdAt, updatedAt: nowISO() };
    await this.#assertUnique(store, record);
    await this.adapter.put(store, record);
    if (!silent) emit('db:change', { store, type: 'update', record, previous: current });
    return record;
  }

  /** Create when the record has no id or does not exist yet, otherwise update. */
  async save(store, data, opts) {
    if (data.id && (await this.adapter.get(store, data.id))) {
      const { id, ...patch } = data;
      return this.update(store, id, patch, opts);
    }
    return this.create(store, data, opts);
  }

  async remove(store, id, { silent = false } = {}) {
    this.#check(store);
    const current = await this.adapter.get(store, id);
    if (!current) return;
    await this.adapter.delete(store, id);
    if (!silent) emit('db:change', { store, type: 'delete', record: current });
  }

  /** Raw upsert without timestamps or events. Used by restore and import. */
  async putRaw(store, record) {
    this.#check(store);
    return this.adapter.put(store, record);
  }

  async bulkPutRaw(store, records) {
    this.#check(store);
    return this.adapter.bulkPut(store, records);
  }

  async replaceAll(data) {
    await this.adapter.replaceAll(data);
    emit('db:change', { store: '*', type: 'restore' });
  }

  async clearStore(store) {
    this.#check(store);
    await this.adapter.clear(store);
    emit('db:change', { store, type: 'clear' });
  }
}

export const db = new DataService();
