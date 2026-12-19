/** Documents: upload to IndexedDB, link to clients and compliance, preview, verify, export. */

import { html } from '../core/dom.js';
import { db } from '../data/db.js';
import { DOCUMENT_FIELDS, DOCUMENT_STATUS } from '../data/models.js';
import { loadLookups } from '../services/lookups.js';
import { getSettings } from '../services/settings.js';
import { logActivity } from '../services/activity.js';
import { addDocument, getFile, deleteDocument, storageEstimate, documentsSize, maxFileBytes, PREVIEWABLE } from '../services/files.js';
import { createZip, safeName } from '../services/zip.js';
import { isReady, callIntegration } from '../services/integrations.js';
import { exportCSV } from '../services/csv.js';
import { createListView } from '../ui/listview.js';
import { renderFields, collect, showErrors, bindDependencies, openFormModal } from '../ui/form.js';
import { openModal, confirmDialog, promptDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, statusBadge, btn, iconBtn } from '../ui/components.js';
import { fmtDate, fmtBytes, downloadBlob, today, nowISO } from '../core/utils.js';
import { ValidationError, AppError, handleError } from '../core/errors.js';
import { icon } from '../core/icons.js';

let ctx = null;
let lv = null;

/* ---------- Upload ---------- */

export async function openUploadModal(prefill = {}) {
  const lk = await loadLookups();
  if (!lk.clients.length) { toast('Add a client before uploading documents.', 'warning'); return; }
  const fields = DOCUMENT_FIELDS;
  const formId = 'upl';
  let files = [];
  const limit = maxFileBytes();

  const renderFileList = () => {
    const el = m.el.querySelector('#upl-files');
    el.innerHTML = files.length
      ? html`<ul class="history">${files.map((f, i) => html`<li class="row"><span class="${f.size > limit ? 'text-danger' : ''}">${f.name}</span><span class="text-muted text-sm">${fmtBytes(f.size)}${f.size > limit ? ' exceeds limit' : ''}</span><span class="spacer"></span><button type="button" class="btn btn--sm btn--ghost" data-action="upl-remove" data-i="${i}">Remove</button></li>`)}</ul>`.toString()
      : '';
  };

  const m = openModal({
    title: 'Upload documents',
    size: 'lg',
    body: html`<form data-form="upload" novalidate>
      <div class="dropzone" id="upl-drop">
        <p>Drag files here or</p>
        <button type="button" class="btn" data-action="upl-pick">${icon('upload')}Choose files</button>
        <p class="text-sm mt-8">Maximum ${fmtBytes(limit)} per file. Files are stored in this browser.</p>
      </div>
      <div id="upl-files" class="mt-8"></div>
      <div class="mt-16">${renderFields(fields, prefill, lk, {}, { formId })}</div>
    </form>`,
    footer: html`<button type="button" class="btn" data-action="modal-close">Cancel</button><button type="button" class="btn btn--primary" data-action="upl-save">Upload</button>`,
    actions: {
      'upl-pick': () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.addEventListener('change', () => { files.push(...input.files); renderFileList(); }, { once: true });
        input.click();
      },
      'upl-remove': (e, el) => { files.splice(Number(el.dataset.i), 1); renderFileList(); },
      'upl-save': async (e, el) => {
        const form = m.el.querySelector('form');
        let meta;
        try { meta = collect(form, fields); } catch (err) { if (err instanceof ValidationError) { showErrors(form, err.errors); return; } throw err; }
        if (!files.length) { toast('Choose at least one file.', 'warning'); return; }
        const tooBig = files.filter((f) => f.size > limit);
        if (tooBig.length) { toast(`${tooBig.length} file(s) exceed the size limit. Remove them first.`, 'error'); return; }
        el.disabled = true;
        let ok = 0;
        try {
          for (const f of files) { await addDocument(f, meta); ok++; }
          m.close();
          toast(`${ok} document(s) uploaded`, 'success');
        } catch (err) {
          el.disabled = false;
          files = files.slice(ok);
          renderFileList();
          handleError(err, 'upload');
        }
      },
    },
  });
  const drop = m.el.querySelector('#upl-drop');
  const over = (e) => { e.preventDefault(); drop.classList.add('is-over'); };
  const leave = () => drop.classList.remove('is-over');
  drop.addEventListener('dragover', over);
  drop.addEventListener('dragleave', leave);
  drop.addEventListener('drop', (e) => { e.preventDefault(); leave(); files.push(...(e.dataTransfer?.files || [])); renderFileList(); });
  m.addCleanup(bindDependencies(m.el.querySelector('form'), fields, lk, formId));
}

/* ---------- Shared actions ---------- */

export const documentActions = {
  async preview(id) {
    const doc = await db.require('documents', id, 'Document');
    const file = await getFile(doc.fileId);
    const url = URL.createObjectURL(file.blob);
    let body;
    if (/^image\//.test(doc.mimeType) && doc.mimeType !== 'image/svg+xml') body = html`<img class="preview-img" src="${url}" alt="${doc.fileName}">`;
    else if (doc.mimeType === 'application/pdf') body = html`<iframe class="preview-frame" src="${url}" title="${doc.fileName}"></iframe>`;
    else if (/^text\//.test(doc.mimeType)) body = html`<pre class="preview-text">${(await file.blob.text()).slice(0, 200000)}</pre>`;
    else body = html`<div class="empty"><div class="empty__title">Preview is not available for this file type</div><div>${doc.mimeType}</div></div>`;
    const m = openModal({
      title: doc.fileName,
      size: 'xl',
      body: html`${body}${doc.ocrText ? html`<details class="mt-16"><summary>Extracted text</summary><pre class="preview-text">${doc.ocrText}</pre></details>` : ''}`,
      footer: html`<span class="left text-muted text-sm">${doc.category} | ${fmtBytes(doc.size)} | ${statusBadge(doc.status)}</span>
        <button type="button" class="btn" data-action="pv-download">${icon('download')}Download</button>
        ${doc.status !== 'Verified' ? html`<button type="button" class="btn btn--primary" data-action="pv-verify">Mark verified</button>` : ''}
        ${doc.status !== 'Rejected' ? html`<button type="button" class="btn btn--danger" data-action="pv-reject">Reject</button>` : ''}`,
      actions: {
        'pv-download': () => downloadBlob(file.blob, doc.fileName),
        'pv-verify': async () => { await documentActions.verify(id); m.close(); },
        'pv-reject': async () => { if (await documentActions.reject(id)) m.close(); },
      },
      onClose: () => setTimeout(() => URL.revokeObjectURL(url), 1000),
    });
  },
  async download(id) {
    const doc = await db.require('documents', id, 'Document');
    const file = await getFile(doc.fileId);
    downloadBlob(file.blob, doc.fileName);
  },
  async verify(id) {
    const doc = await db.require('documents', id, 'Document');
    await db.update('documents', id, { status: 'Verified', rejectionReason: '', verifiedAt: nowISO() });
    await logActivity('verified', `Document "${doc.fileName}" verified`, { entityType: 'document', entityId: id, clientId: doc.clientId });
    toast('Document verified', 'success');
  },
  async reject(id) {
    const doc = await db.require('documents', id, 'Document');
    const reason = await promptDialog({ title: 'Reject document', label: 'Reason for rejection', value: doc.rejectionReason || '', multiline: true, confirmText: 'Reject' });
    if (reason === null) return false;
    await db.update('documents', id, { status: 'Rejected', rejectionReason: reason, verifiedAt: nowISO() });
    await logActivity('rejected', `Document "${doc.fileName}" rejected: ${reason}`, { entityType: 'document', entityId: id, clientId: doc.clientId });
    toast('Document rejected', 'success');
    return true;
  },
  async exportZip({ clientId, ids } = {}) {
    const lk = await loadLookups();
    let docs = await db.list('documents');
    if (clientId) docs = docs.filter((d) => d.clientId === clientId);
    if (ids) docs = docs.filter((d) => ids.includes(d.id));
    if (!docs.length) throw new AppError('No documents to export.');
    const entries = [];
    let missing = 0;
    for (const d of docs) {
      const f = await db.get('files', d.fileId);
      if (!f?.blob) { missing++; continue; }
      const client = lk.clientById.get(d.clientId);
      entries.push({ path: `${safeName(client ? `${client.name} ${client.code}` : 'Unlinked')}/${safeName(d.category)}/${safeName(d.fileName)}`, blob: f.blob });
    }
    if (!entries.length) throw new AppError('None of the selected documents have file content in this browser.');
    toast('Preparing ZIP file');
    const zip = await createZip(entries);
    const name = clientId ? `${safeName(lk.clientName(clientId))}-documents-${today()}.zip` : `documents-${today()}.zip`;
    downloadBlob(zip, name);
    if (missing) toast(`${missing} document(s) skipped because their content is missing.`, 'warning');
  },
};

async function editMeta(id) {
  const doc = await db.require('documents', id, 'Document');
  const lk = await loadLookups();
  return openFormModal({
    title: `Edit ${doc.fileName}`,
    fields: DOCUMENT_FIELDS,
    values: doc,
    ctx: lk,
    onSubmit: async (data) => {
      await db.update('documents', id, data);
      await logActivity('updated', `Document "${doc.fileName}" details updated`, { entityType: 'document', entityId: id, clientId: data.clientId });
      toast('Document updated', 'success');
    },
  });
}

async function runOcr(id) {
  const doc = await db.require('documents', id, 'Document');
  const file = await getFile(doc.fileId);
  const fd = new FormData();
  fd.append('file', file.blob, doc.fileName);
  fd.append('documentId', id);
  toast('Sending document for text extraction');
  const res = await callIntegration('ocr', 'ocr', fd);
  if (typeof res.text !== 'string') throw new AppError('The OCR service did not return text.');
  await db.update('documents', id, { ocrText: res.text, ocrAt: nowISO() });
  await logActivity('ocr', `Text extracted from "${doc.fileName}"`, { entityType: 'document', entityId: id, clientId: doc.clientId });
  toast('Text extracted. Open the preview to review it.', 'success');
}

/* ---------- List ---------- */

async function render() {
  ctx = await loadLookups();
  const [docs, est, used, ocr] = await Promise.all([db.list('documents'), storageEstimate(), documentsSize(), isReady('ocr')]);
  ctx.docs = docs;
  ctx.ocr = ocr;
  const s = getSettings();
  const pct = est.quota ? (est.usage / est.quota) * 100 : null;
  return html`${pageHeader({
    title: 'Documents',
    subtitle: `${docs.length} documents | ${fmtBytes(used)} stored | ${docs.filter((d) => d.status === 'Pending').length} pending verification`,
    actions: html`${btn('Export list', 'doc-export-csv', { iconName: 'download' })}${btn('Export ZIP', 'doc-export-zip', { iconName: 'download' })}${btn('Upload', 'doc-upload', { primary: true, iconName: 'upload' })}`,
  })}
  ${pct !== null ? html`<div class="card mb-16"><div class="card__body"><div class="row text-sm"><strong>Browser storage</strong><span class="spacer"></span>
    ${fmtBytes(est.usage)} of ${fmtBytes(est.quota)} used (${pct.toFixed(1)}%)${est.persisted ? ' | persistent' : ' | not persistent'}</div>
    <div class="progress mt-8"><div class="progress__bar${pct >= s.documents.warnAtPercent ? ' progress__bar--danger' : pct >= 60 ? ' progress__bar--warning' : ''}" style="width:${Math.min(100, pct).toFixed(1)}%"></div></div>
    ${pct >= s.documents.warnAtPercent ? html`<div class="alert alert--danger mt-8">Storage is nearly full. Export documents and a backup, then delete files you no longer need.</div>` : ''}
  </div></div>` : html`<div class="alert alert--warning">This browser does not report storage usage. Keep exporting backups regularly.</div>`}
  <section class="card"><div id="docs-list"></div></section>`;
}

function mount(view, route) {
  lv = createListView(view.querySelector('#docs-list'), {
    rows: ctx.docs,
    syncUrl: true,
    initial: route.query,
    searchFields: ['fileName', 'category', 'description', 'rejectionReason', 'ocrText', (r) => ctx.clientName(r.clientId)],
    filters: [
      { key: 'q', type: 'search', placeholder: 'Search file, client, description' },
      { key: 'clientId', type: 'select', label: 'Clients', options: ctx.clients.map((c) => ({ value: c.id, label: c.name })) },
      { key: 'category', type: 'select', label: 'Categories', options: ctx.settings.lists.documentCategories },
      { key: 'status', type: 'select', label: 'Status', options: DOCUMENT_STATUS },
    ],
    filterFn: (r, f) => (!f.clientId || r.clientId === f.clientId) && (!f.category || r.category === f.category) && (!f.status || r.status === f.status),
    defaultSort: { key: 'uploadedAt', dir: 'desc' },
    columns: [
      { key: 'fileName', label: 'File', render: (r) => html`<span class="cell-title">${r.fileName}</span><div class="cell-sub">${r.description || ''}</div>` },
      { key: 'client', label: 'Client', sort: (r) => ctx.clientName(r.clientId), render: (r) => html`<a href="#/clients/${r.clientId}?tab=documents">${ctx.clientName(r.clientId)}</a>` },
      { key: 'category', label: 'Category', render: (r) => html`${r.category}${r.complianceId ? html`<div class="cell-sub"><a href="#/compliance/view/${r.complianceId}">Linked compliance</a></div>` : ''}` },
      { key: 'financialYear', label: 'FY' },
      { key: 'size', label: 'Size', num: true, render: (r) => fmtBytes(r.size) },
      { key: 'uploadedAt', label: 'Uploaded', render: (r) => fmtDate(r.uploadedAt) },
      { key: 'status', label: 'Status', render: (r) => html`${statusBadge(r.status)}${r.status === 'Rejected' && r.rejectionReason ? html`<div class="cell-sub">${r.rejectionReason}</div>` : ''}` },
      {
        key: 'actions', label: '', sort: false, cls: 'actions',
        render: (r) => html`${PREVIEWABLE.test(r.mimeType) ? iconBtn('eye', 'doc-preview', 'Preview', `data-id="${r.id}"`) : ''}
          ${iconBtn('download', 'doc-download', 'Download', `data-id="${r.id}"`)}
          ${r.status !== 'Verified' ? iconBtn('check', 'doc-verify', 'Mark verified', `data-id="${r.id}"`) : ''}
          ${r.status !== 'Rejected' ? iconBtn('x', 'doc-reject', 'Reject', `data-id="${r.id}"`) : ''}
          ${ctx.ocr ? iconBtn('file', 'doc-ocr', 'Extract text (OCR)', `data-id="${r.id}"`) : ''}
          ${iconBtn('edit', 'doc-edit', 'Edit details', `data-id="${r.id}"`)}
          ${iconBtn('trash', 'doc-delete', 'Delete', `data-id="${r.id}"`)}`,
      },
    ],
    emptyTitle: 'No documents yet',
    emptyText: 'Upload client documents and link them to compliance records.',
    emptyAction: btn('Upload', 'doc-upload', { primary: true }),
  });
  if (route.query.new === '1') openUploadModal({ clientId: route.query.client || '' });
}

export default {
  key: 'documents',
  title: 'Documents',
  icon: 'folder',
  render,
  mount,
  actions: {
    'doc-upload': () => openUploadModal(),
    'doc-preview': (e, el) => documentActions.preview(el.dataset.id),
    'doc-download': (e, el) => documentActions.download(el.dataset.id),
    'doc-verify': (e, el) => documentActions.verify(el.dataset.id),
    'doc-reject': (e, el) => documentActions.reject(el.dataset.id),
    'doc-edit': (e, el) => editMeta(el.dataset.id),
    'doc-ocr': (e, el) => runOcr(el.dataset.id),
    'doc-delete': async (e, el) => {
      const doc = await db.require('documents', el.dataset.id, 'Document');
      if (!(await confirmDialog({ title: 'Delete document', message: `Delete "${doc.fileName}" and its stored file? This cannot be undone.`, confirmText: 'Delete', danger: true }))) return;
      await deleteDocument(doc.id);
      toast('Document deleted', 'success');
    },
    'doc-export-zip': () => {
      const rows = lv ? lv.getFiltered() : [];
      return documentActions.exportZip({ ids: rows.map((r) => r.id) });
    },
    'doc-export-csv': () => {
      const rows = lv ? lv.getFiltered() : [];
      exportCSV(rows, [
        { key: 'fileName', label: 'File' }, { key: 'client', label: 'Client', get: (r) => ctx.clientName(r.clientId) },
        { key: 'category', label: 'Category' }, { key: 'financialYear', label: 'Financial year' }, { key: 'size', label: 'Size (bytes)' },
        { key: 'uploadedAt', label: 'Uploaded' }, { key: 'status', label: 'Status' }, { key: 'rejectionReason', label: 'Rejection reason' },
        { key: 'description', label: 'Description' },
      ], `documents-${today()}.csv`);
    },
  },
};

