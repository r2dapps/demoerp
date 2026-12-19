import { DB_NAME, DB_VERSION, STORE_LIST, STORES } from '../core/constants.js';
import { StorageError } from '../core/errors.js';
import { StorageAdapter } from './repository.js';

const STORE_SCHEMAS = {
  [STORES.SETTINGS]: [],
  [STORES.CLIENTS]: [
    { name: 'by_clientCode', keyPath: 'clientCode', unique: true },
    { name: 'by_status', keyPath: 'status', unique: false },
    { name: 'by_type', keyPath: 'type', unique: false },
    { name: 'by_pan', keyPath: 'pan', unique: false },
    { name: 'by_gstin', keyPath: 'gstin', unique: false },
    { name: 'by_assignedStaffId', keyPath: 'assignedStaffId', unique: false },
  ],
  [STORES.LEADS]: [
    { name: 'by_status', keyPath: 'status', unique: false },
    { name: 'by_followUpDate', keyPath: 'followUpDate', unique: false },
    { name: 'by_assignedStaffId', keyPath: 'assignedStaffId', unique: false },
    { name: 'by_convertedClientId', keyPath: 'convertedClientId', unique: false },
  ],
  [STORES.EMPLOYEES]: [
    { name: 'by_status', keyPath: 'status', unique: false },
    { name: 'by_role', keyPath: 'role', unique: false },
    { name: 'by_email', keyPath: 'email', unique: false },
  ],
  [STORES.COMPLIANCE]: [
    { name: 'by_clientId', keyPath: 'clientId', unique: false },
    { name: 'by_category', keyPath: 'category', unique: false },
    { name: 'by_status', keyPath: 'status', unique: false },
    { name: 'by_dueDate', keyPath: 'dueDate', unique: false },
    { name: 'by_financialYear', keyPath: 'financialYear', unique: false },
    { name: 'by_assignedEmployeeId', keyPath: 'assignedEmployeeId', unique: false },
  ],
  [STORES.DOCUMENTS]: [
    { name: 'by_clientId', keyPath: 'clientId', unique: false },
    { name: 'by_complianceId', keyPath: 'complianceId', unique: false },
    { name: 'by_category', keyPath: 'category', unique: false },
    { name: 'by_verificationStatus', keyPath: 'verificationStatus', unique: false },
  ],
  [STORES.TASKS]: [
    { name: 'by_clientId', keyPath: 'clientId', unique: false },
    { name: 'by_complianceId', keyPath: 'complianceId', unique: false },
    { name: 'by_assignedEmployeeId', keyPath: 'assignedEmployeeId', unique: false },
    { name: 'by_status', keyPath: 'status', unique: false },
    { name: 'by_priority', keyPath: 'priority', unique: false },
    { name: 'by_dueDate', keyPath: 'dueDate', unique: false },
    { name: 'by_kind', keyPath: 'kind', unique: false },
  ],
  [STORES.INVOICES]: [
    { name: 'by_invoiceNumber', keyPath: 'invoiceNumber', unique: true },
    { name: 'by_clientId', keyPath: 'clientId', unique: false },
    { name: 'by_status', keyPath: 'status', unique: false },
    { name: 'by_dueDate', keyPath: 'dueDate', unique: false },
    { name: 'by_issueDate', keyPath: 'issueDate', unique: false },
  ],
  [STORES.PAYMENTS]: [
    { name: 'by_invoiceId', keyPath: 'invoiceId', unique: false },
    { name: 'by_clientId', keyPath: 'clientId', unique: false },
    { name: 'by_paymentDate', keyPath: 'paymentDate', unique: false },
    { name: 'by_mode', keyPath: 'mode', unique: false },
  ],
  [STORES.COMMUNICATIONS]: [
    { name: 'by_clientId', keyPath: 'clientId', unique: false },
    { name: 'by_channel', keyPath: 'channel', unique: false },
    { name: 'by_date', keyPath: 'date', unique: false },
    { name: 'by_leadId', keyPath: 'leadId', unique: false },
  ],
  [STORES.ACTIVITIES]: [
    { name: 'by_entityType', keyPath: 'entityType', unique: false },
    { name: 'by_entityId', keyPath: 'entityId', unique: false },
    { name: 'by_clientId', keyPath: 'clientId', unique: false },
    { name: 'by_createdAt', keyPath: 'createdAt', unique: false },
  ],
  [STORES.INTEGRATIONS]: [],
};

export class IndexedDbAdapter extends StorageAdapter {
  constructor(dbName = DB_NAME, version = DB_VERSION) {
    super();
    this.dbName = dbName;
    this.version = version;
    this.db = null;
  }

  init() {
    if (this.db) return Promise.resolve();
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new StorageError('IndexedDB is not supported in this browser.'));
        return;
      }
      const req = window.indexedDB.open(this.dbName, this.version);

      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        for (const storeName of STORE_LIST) {
          if (!db.objectStoreNames.contains(storeName)) {
            const os = db.createObjectStore(storeName, { keyPath: 'id' });
            const indexes = STORE_SCHEMAS[storeName] || [];
            for (const idx of indexes) {
              os.createIndex(idx.name, idx.keyPath, { unique: idx.unique });
            }
          }
        }
      };

      req.onsuccess = (event) => {
        this.db = event.target.result;
        this.db.onversionchange = () => {
          this.db.close();
          this.db = null;
        };
        resolve();
      };

      req.onerror = () => {
        reject(new StorageError('Failed to open local IndexedDB database.', req.error));
      };
    });
  }

  _tx(storeName, mode = 'readonly') {
    if (!this.db) throw new StorageError('Database is not initialized.');
    return this.db.transaction(storeName, mode).objectStore(storeName);
  }

  get(storeName, id) {
    return new Promise((resolve, reject) => {
      const req = this._tx(storeName, 'readonly').get(id);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(new StorageError(`Failed to read from ${storeName}.`, req.error));
    });
  }

  getAll(storeName) {
    return new Promise((resolve, reject) => {
      const req = this._tx(storeName, 'readonly').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(new StorageError(`Failed to list records from ${storeName}.`, req.error));
    });
  }

  queryByIndex(storeName, indexName, value) {
    return new Promise((resolve, reject) => {
      const req = this._tx(storeName, 'readonly').index(indexName).getAll(value);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(new StorageError(`Failed to query ${storeName}.${indexName}.`, req.error));
    });
  }

  put(storeName, record) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => {
        const msg = tx.error?.name === 'ConstraintError'
          ? `Duplicate unique value in ${storeName}.`
          : `Failed to save record in ${storeName}.`;
        reject(new StorageError(msg, tx.error));
      };
    });
  }

  bulkPut(storeName, records) {
    return new Promise((resolve, reject) => {
      if (!records || records.length === 0) {
        resolve();
        return;
      }
      const tx = this.db.transaction(storeName, 'readwrite');
      const os = tx.objectStore(storeName);
      for (const r of records) os.put(r);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new StorageError(`Failed bulk write in ${storeName}.`, tx.error));
    });
  }

  delete(storeName, id) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new StorageError(`Failed to delete from ${storeName}.`, tx.error));
    });
  }

  clear(storeName) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new StorageError(`Failed to clear ${storeName}.`, tx.error));
    });
  }

  async exportAll() {
    const out = {};
    for (const storeName of STORE_LIST) {
      out[storeName] = await this.getAll(storeName);
    }
    return out;
  }

  async importAll(storesPayload, mode = 'replace') {
    if (mode === 'replace') {
      for (const storeName of STORE_LIST) {
        await this.clear(storeName);
      }
    }
    for (const storeName of STORE_LIST) {
      const items = storesPayload[storeName];
      if (Array.isArray(items) && items.length > 0) {
        await this.bulkPut(storeName, items);
      }
    }
  }

  async getStats() {
    const stats = {};
    for (const storeName of STORE_LIST) {
      stats[storeName] = await new Promise((resolve, reject) => {
        const req = this._tx(storeName, 'readonly').count();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(new StorageError(`Failed to count ${storeName}.`, req.error));
      });
    }
    return stats;
  }
}
