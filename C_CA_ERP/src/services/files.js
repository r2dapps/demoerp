/** Document file storage in the `files` store, plus browser storage quota helpers. */

import { db } from '../data/db.js';
import { uid, nowISO, fmtBytes } from '../core/utils.js';
import { getSettings } from './settings.js';
import { AppError } from '../core/errors.js';
import { logActivity } from './activity.js';

export const PREVIEWABLE = /^(image\/(png|jpe?g|gif|webp|bmp|svg\+xml)|application\/pdf|text\/(plain|csv))$/;

export function maxFileBytes() {
  return (Number(getSettings().documents.maxFileMB) || 10) * 1024 * 1024;
}

export async function storageEstimate() {
  const out = { usage: null, quota: null, persisted: null, supported: !!navigator.storage?.estimate };
  if (navigator.storage?.estimate) {
    try {
      const e = await navigator.storage.estimate();
      out.usage = e.usage ?? null;
      out.quota = e.quota ?? null;
    } catch { /* not available in this context */ }
  }
  if (navigator.storage?.persisted) {
    try { out.persisted = await navigator.storage.persisted(); } catch { out.persisted = null; }
  }
  return out;
}

export async function requestPersistence() {
  if (!navigator.storage?.persist) return false;
  return navigator.storage.persist();
}

export async function documentsSize() {
  const docs = await db.list('documents');
  return docs.reduce((s, d) => s + (Number(d.size) || 0), 0);
}

/** Store a File and create its document metadata record. */
export async function addDocument(file, meta) {
  const limit = maxFileBytes();
  if (file.size > limit) throw new AppError(`${file.name} is ${fmtBytes(file.size)}. The limit is ${fmtBytes(limit)} per file (change it in Settings).`);
  const est = await storageEstimate();
  if (est.quota && est.usage !== null && est.usage + file.size > est.quota * 0.95) {
    throw new AppError('Not enough browser storage left for this file. Export a backup and remove old documents.');
  }
  const fileId = uid();
  const blob = file.slice(0, file.size, file.type || 'application/octet-stream');
  await db.putRaw('files', { id: fileId, blob, name: file.name, type: file.type || 'application/octet-stream', size: file.size, createdAt: nowISO() });
  try {
    const doc = await db.create('documents', {
      ...meta,
      fileId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      status: 'Pending',
      rejectionReason: '',
      uploadedAt: nowISO(),
    });
    await logActivity('document uploaded', `Document "${file.name}" uploaded (${meta.category})`, { entityType: 'document', entityId: doc.id, clientId: meta.clientId });
    return doc;
  } catch (err) {
    await db.adapter.delete('files', fileId);
    throw err;
  }
}

export async function getFile(fileId) {
  const rec = await db.get('files', fileId);
  if (!rec?.blob) throw new AppError('The file content is missing. It may not have been included in the restored backup.');
  return rec;
}

export async function deleteDocument(docId) {
  const doc = await db.get('documents', docId);
  if (!doc) return;
  if (doc.fileId) await db.adapter.delete('files', doc.fileId);
  await db.remove('documents', docId);
  await logActivity('document deleted', `Document "${doc.fileName}" deleted`, { entityType: 'document', entityId: docId, clientId: doc.clientId });
}

/** Remove file blobs no document references. Returns number removed. */
export async function removeOrphanFiles() {
  const [docs, files] = await Promise.all([db.list('documents'), db.list('files')]);
  const used = new Set(docs.map((d) => d.fileId));
  let removed = 0;
  for (const f of files) {
    if (!used.has(f.id)) { await db.adapter.delete('files', f.id); removed++; }
  }
  return removed;
}
