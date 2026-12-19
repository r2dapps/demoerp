/**
 * Storage schema. Adapter-neutral: every store is a collection of JSON records keyed by `id`.
 * Indexes listed here are created in IndexedDB and are the columns other adapters should index.
 * Bump SCHEMA_VERSION and add a migration step in adapters/indexeddb.js when changing stores or indexes.
 */

export const DB_NAME = 'ca_firm_manager';
export const SCHEMA_VERSION = 1;

export const STORES = {
  settings: { indexes: [] },
  clients: { indexes: ['code', 'name', 'pan', 'gstin', 'status', 'assignedTo', 'leadId', 'updatedAt'] },
  leads: { indexes: ['status', 'assignedTo', 'followUpDate', 'convertedClientId', 'updatedAt'] },
  employees: { indexes: ['code', 'status', 'email'] },
  compliance: { indexes: ['clientId', 'category', 'status', 'dueDate', 'assignedTo', 'financialYear'] },
  documents: { indexes: ['clientId', 'complianceId', 'category', 'status', 'fileId', 'uploadedAt'] },
  files: { indexes: [] },
  tasks: { indexes: ['clientId', 'complianceId', 'assignedTo', 'reviewerId', 'status', 'dueDate'] },
  invoices: { indexes: ['clientId', 'number', 'status', 'date', 'dueDate'] },
  payments: { indexes: ['invoiceId', 'clientId', 'date', 'receiptNumber'] },
  communications: { indexes: ['clientId', 'leadId', 'type', 'date', 'followUpDate'] },
  templates: { indexes: ['channel'] },
  reminders: { indexes: ['date', 'clientId', 'done'] },
  activities: { indexes: ['entityType', 'entityId', 'clientId', 'at'] },
  integrations: { indexes: [] },
};

export const STORE_NAMES = Object.keys(STORES);

/** Stores whose records belong in a backup. `files` holds binary data and is exported separately inside the backup. */
export const BACKUP_STORES = STORE_NAMES;

/** Foreign keys: store -> [field, referenced store]. Used for restore validation and delete protection. */
export const REFERENCES = {
  clients: [['assignedTo', 'employees'], ['leadId', 'leads']],
  leads: [['assignedTo', 'employees'], ['convertedClientId', 'clients']],
  compliance: [['clientId', 'clients'], ['assignedTo', 'employees']],
  documents: [['clientId', 'clients'], ['complianceId', 'compliance'], ['fileId', 'files']],
  tasks: [['clientId', 'clients'], ['complianceId', 'compliance'], ['assignedTo', 'employees'], ['reviewerId', 'employees']],
  invoices: [['clientId', 'clients']],
  payments: [['invoiceId', 'invoices'], ['clientId', 'clients']],
  communications: [['clientId', 'clients'], ['leadId', 'leads'], ['employeeId', 'employees']],
  reminders: [['clientId', 'clients']],
};

/** Unique business keys checked by the data service (IndexedDB indexes are non-unique so other adapters behave the same). */
export const UNIQUE_KEYS = {
  clients: ['code'],
  employees: ['code'],
  invoices: ['number'],
  payments: ['receiptNumber'],
};
