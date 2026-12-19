/**
 * Backup and restore. The backup format is adapter-neutral JSON, so it is also the migration
 * path between storage engines (export from one, restore into another).
 */

import { db } from '../data/db.js';
import { STORE_NAMES, REFERENCES, UNIQUE_KEYS, SCHEMA_VERSION } from '../data/schema.js';
import { blobToDataURL, dataURLToBlob, nowISO, downloadText, toDateKey } from '../core/utils.js';
import { AppError } from '../core/errors.js';
import { loadSettings, saveSettings, getSettings } from './settings.js';
import { emit } from '../core/events.js';
import { logActivity } from './activity.js';

export const BACKUP_APP_ID = 'ca-firm-manager';
export const BACKUP_FORMAT = 1;

/** Keys used to detect duplicates when merging: unique keys plus natural identifiers. */
const MERGE_KEYS = { ...UNIQUE_KEYS, clients: ['code', 'pan', 'gstin'], employees: ['code', 'email'] };

export async function buildBackup({ includeFiles = true } = {}) {
  const data = {};
  for (const store of STORE_NAMES) {
    if (store === 'files') continue;
    data[store] = await db.list(store);
  }
  // The PIN belongs to this device. Its hash is not exported: a 4-digit PIN hash can be guessed offline.
  data.settings = (data.settings || []).map(({ security, ...rest }) => rest);
  data.files = [];
  if (includeFiles) {
    for (const f of await db.list('files')) {
      if (!f.blob) continue;
      data.files.push({ id: f.id, name: f.name, type: f.type, size: f.size, createdAt: f.createdAt, dataURL: await blobToDataURL(f.blob) });
    }
  }
  const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
  return {
    app: BACKUP_APP_ID,
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowISO(),
    includesFiles: includeFiles,
    counts,
    data,
  };
}

export async function downloadBackup({ includeFiles = true } = {}) {
  const backup = await buildBackup({ includeFiles });
  const stamp = new Date();
  const name = `ca-firm-backup-${toDateKey(stamp)}-${String(stamp.getHours()).padStart(2, '0')}${String(stamp.getMinutes()).padStart(2, '0')}${includeFiles ? '' : '-nofiles'}.json`;
  downloadText(JSON.stringify(backup), name, 'application/json');
  await saveSettings({ backup: { lastBackupAt: nowISO() } });
  await logActivity('backup', `Backup exported${includeFiles ? ' with documents' : ' without documents'}`);
  return backup.counts;
}

/**
 * Structural and relational validation.
 * @returns {{ok:boolean, errors:string[], warnings:string[], counts:Record<string,number>}}
 */
export function validateBackup(obj) {
  const errors = [];
  const warnings = [];
  if (!obj || typeof obj !== 'object') return { ok: false, errors: ['The file is not a JSON object.'], warnings, counts: {} };
  if (obj.app !== BACKUP_APP_ID) errors.push('This file was not created by CA Firm Manager.');
  if (obj.format !== BACKUP_FORMAT) errors.push(`Unsupported backup format version ${obj.format}.`);
  if (Number(obj.schemaVersion) > SCHEMA_VERSION) errors.push('This backup comes from a newer version of the application. Update the application first.');
  if (!obj.data || typeof obj.data !== 'object') errors.push('The backup has no data section.');
  if (errors.length) return { ok: false, errors, warnings, counts: {} };

  const counts = {};
  const ids = {};
  for (const [store, records] of Object.entries(obj.data)) {
    if (!STORE_NAMES.includes(store)) { warnings.push(`Unknown section "${store}" will be ignored.`); continue; }
    if (!Array.isArray(records)) { errors.push(`Section "${store}" is not a list.`); continue; }
    counts[store] = records.length;
    ids[store] = new Set();
    records.forEach((r, i) => {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) errors.push(`${store} record ${i + 1} has no valid id.`);
      else if (ids[store].has(r.id)) errors.push(`${store} contains the id ${r.id} more than once.`);
      else ids[store].add(r.id);
      if (store === 'files' && r && !r.dataURL) errors.push(`File ${r.name || r.id} has no content.`);
    });
  }

  for (const [store, refs] of Object.entries(REFERENCES)) {
    const records = obj.data[store];
    if (!Array.isArray(records)) continue;
    for (const [field, target] of refs) {
      if (target === 'files' && !obj.includesFiles) continue;
      const targetIds = ids[target] || new Set();
      const broken = records.filter((r) => r[field] && !targetIds.has(r[field])).length;
      if (broken) warnings.push(`${broken} ${store} record(s) reference a missing ${target} entry (${field}).`);
    }
  }

  for (const [store, keys] of Object.entries(UNIQUE_KEYS)) {
    const records = obj.data[store];
    if (!Array.isArray(records)) continue;
    for (const key of keys) {
      const seen = new Set();
      for (const r of records) {
        if (!r[key]) continue;
        if (seen.has(r[key])) errors.push(`${store}: "${r[key]}" appears more than once in ${key}.`);
        seen.add(r[key]);
      }
    }
  }

  if (obj.includesFiles === false && counts.documents) warnings.push('This backup does not include document files. Document records will be restored without their content.');
  return { ok: errors.length === 0, errors, warnings, counts };
}

async function prepareFiles(list = []) {
  const out = [];
  for (const f of list) {
    out.push({ id: f.id, name: f.name, type: f.type, size: f.size, createdAt: f.createdAt, blob: await dataURLToBlob(f.dataURL) });
  }
  return out;
}

/**
 * mode 'replace': wipe local data and load the backup exactly.
 * mode 'merge': keep local data; add new records, update records that are newer in the backup,
 *               and skip records whose unique business key collides with a different local record.
 */
export async function restoreBackup(obj, mode = 'replace') {
  const check = validateBackup(obj);
  if (!check.ok) throw new AppError(`Backup is invalid: ${check.errors[0]}`);
  const files = await prepareFiles(obj.data.files);
  const incoming = {};
  for (const store of STORE_NAMES) incoming[store] = store === 'files' ? files : (obj.data[store] || []);

  const report = { added: 0, updated: 0, skippedOlder: 0, skippedDuplicate: 0, duplicates: [] };

  if (mode === 'replace') {
    // Keep this device's PIN; the backup's own settings never carry one.
    const keep = { security: getSettings().security, welcomeDone: true };
    const hasApp = incoming.settings.some((r) => r.id === 'app');
    incoming.settings = hasApp
      ? incoming.settings.map(({ security, ...rest }) => (rest.id === 'app' ? { ...rest, ...keep } : rest))
      : [...incoming.settings, { id: 'app', ...keep }];
    await db.replaceAll(incoming);
    report.added = Object.values(incoming).reduce((s, l) => s + l.length, 0);
  } else {
    for (const store of STORE_NAMES) {
      // Local settings and number counters are kept as they are when merging.
      if (store === 'settings') continue;
      const local = await db.list(store);
      const byId = new Map(local.map((r) => [r.id, r]));
      const keys = MERGE_KEYS[store] || [];
      const toWrite = [];
      for (const rec of incoming[store]) {
        const existing = byId.get(rec.id);
        if (existing) {
          if ((rec.updatedAt || '') > (existing.updatedAt || '')) { toWrite.push(rec); report.updated++; }
          else report.skippedOlder++;
          continue;
        }
        const clash = keys.find((k) => rec[k] && local.some((l) => l[k] === rec[k]));
        if (clash) {
          report.skippedDuplicate++;
          report.duplicates.push(`${store}: ${clash} "${rec[clash]}"`);
          continue;
        }
        toWrite.push(rec);
        report.added++;
      }
      if (toWrite.length) await db.bulkPutRaw(store, toWrite);
    }
  }
  emit('settings:change', await loadSettings());
  await logActivity('restore', `Backup from ${obj.exportedAt} restored (${mode}). Added ${report.added}, updated ${report.updated}, skipped ${report.skippedOlder + report.skippedDuplicate}.`);
  return report;
}

export async function wipeAllData() {
  const empty = Object.fromEntries(STORE_NAMES.map((s) => [s, []]));
  await db.replaceAll(empty);
  emit('settings:change', await loadSettings());
}
