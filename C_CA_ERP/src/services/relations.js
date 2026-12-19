/** Referential integrity helpers: find records that point at a given record before deleting it. */

import { db } from '../data/db.js';
import { REFERENCES } from '../data/schema.js';

const LABELS = {
  clients: 'clients', leads: 'leads', compliance: 'compliance records', documents: 'documents', tasks: 'tasks',
  invoices: 'invoices', payments: 'payments', communications: 'communications', reminders: 'reminders',
};

/** @returns {Promise<{store:string, field:string, count:number, label:string}[]>} */
export async function findReferences(targetStore, id) {
  const out = [];
  for (const [store, refs] of Object.entries(REFERENCES)) {
    for (const [field, target] of refs) {
      if (target !== targetStore) continue;
      const rows = await db.byIndex(store, field, id).catch(() => []);
      if (rows.length) out.push({ store, field, count: rows.length, label: LABELS[store] || store });
    }
  }
  return out;
}

export function describeReferences(refs) {
  return refs.map((r) => `${r.count} ${r.label}`).join(', ');
}

/** Clear a foreign key field on every record that references the target (used when deleting employees). */
export async function unlinkReferences(targetStore, id) {
  for (const [store, refs] of Object.entries(REFERENCES)) {
    for (const [field, target] of refs) {
      if (target !== targetStore) continue;
      const rows = await db.byIndex(store, field, id).catch(() => []);
      for (const r of rows) await db.update(store, r.id, { [field]: '' }, { silent: true });
    }
  }
}
