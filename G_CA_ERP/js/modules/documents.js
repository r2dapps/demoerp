import { DOC_VERIFICATION_STATUSES, STORES } from '../core/constants.js';
import { getErrorMessage } from '../core/errors.js';
import { getStorageEstimate } from '../core/storage.js';
import {
  downloadBlob,
  escapeHtml,
  formatBytes,
  formatDateIN,
  labelFromOptions,
} from '../core/utils.js';
import { dataService } from '../db/dataService.js';
import {
  confirmDialog,
  openModal,
  renderEmptyState,
  selectOptionsHtml,
  showFieldErrors,
  showToast,
  statusPill,
} from '../ui/components.js';

export async function renderDocuments(container) {
  let clientFilter = '';
  let statusFilter = '';
  let activePreviewUrls = [];

  const revokeAll = () => {
    activePreviewUrls.forEach((u) => URL.revokeObjectURL(u));
    activePreviewUrls = [];
  };

  const render = async () => {
    const [docs, clients, compliance, estimate, limits] = await Promise.all([
      dataService.getAll(STORES.DOCUMENTS),
      dataService.getAll(STORES.CLIENTS),
      dataService.getAll(STORES.COMPLIANCE),
      getStorageEstimate(),
      dataService.getSetting('storage_limits'),
    ]);
    const clientMap = new Map(clients.map((c) => [c.id, c.name]));
    const compMap = new Map(compliance.map((r) => [r.id, `${r.category} — ${r.formOrTitle}`]));

    const filtered = docs.filter((d) => {
      if (clientFilter && d.clientId !== clientFilter) return false;
      if (statusFilter && d.verificationStatus !== statusFilter) return false;
      return true;
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const warnPct = limits?.warnThresholdPercent || 75;
    const clientOpts = clients.map((c) => ({ value: c.id, label: c.name }));

    container.innerHTML = `
      ${estimate.supported && estimate.percent >= warnPct ? `<div class="alert alert-warning">Local browser storage is ${estimate.percent}% full (${formatBytes(estimate.usage)} / ${formatBytes(estimate.quota)}). Export backups and prune old files.</div>` : ''}
      <div class="toolbar">
        <div class="toolbar-group">
          <select class="select input-inline" id="doc-client-filter">${selectOptionsHtml(clientOpts, clientFilter, 'All Clients')}</select>
          <select class="select input-inline" id="doc-status-filter">${selectOptionsHtml(DOC_VERIFICATION_STATUSES, statusFilter, 'All Statuses')}</select>
          ${estimate.supported ? `<span class="text-muted" style="font-size:11.5px;">Storage: ${formatBytes(estimate.usage)} / ${formatBytes(estimate.quota)} (${estimate.percent}%)</span>` : ''}
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-primary" id="upload-doc-btn">Upload Document</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap">
          ${filtered.length === 0
            ? renderEmptyState(docs.length === 0 ? 'No documents uploaded yet.' : 'No documents match filters.', docs.length === 0 ? 'Upload Document' : '', 'data-empty-upload')
            : `<table class="data-table">
                <thead>
                  <tr>
                    <th>File Name</th>
                    <th>Client</th>
                    <th>Category</th>
                    <th>Compliance</th>
                    <th class="num">Size</th>
                    <th>Uploaded</th>
                    <th>Verification</th>
                    <th class="actions-cell">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.map((d) => `
                    <tr>
                      <td class="fw-600">${escapeHtml(d.fileName)}</td>
                      <td>${escapeHtml(clientMap.get(d.clientId) || '—')}</td>
                      <td>${escapeHtml(d.category || '—')}</td>
                      <td>${escapeHtml(compMap.get(d.complianceId) || '—')}</td>
                      <td class="num">${formatBytes(d.sizeBytes)}</td>
                      <td>${escapeHtml(formatDateIN(d.createdAt))}</td>
                      <td>
                        ${statusPill(labelFromOptions(DOC_VERIFICATION_STATUSES, d.verificationStatus), d.verificationStatus === 'verified' ? 'success' : d.verificationStatus === 'rejected' ? 'danger' : 'warning')}
                        ${d.verificationStatus === 'rejected' && d.rejectionReason ? `<div class="form-error">${escapeHtml(d.rejectionReason)}</div>` : ''}
                      </td>
                      <td class="actions-cell">
                        <button type="button" class="btn btn-sm" data-preview-doc="${d.id}">Preview</button>
                        <button type="button" class="btn btn-sm" data-dl-doc="${d.id}">Download</button>
                        <button type="button" class="btn btn-sm" data-verify-doc="${d.id}">Review</button>
                        <button type="button" class="btn btn-sm btn-danger" data-del-doc="${d.id}">Delete</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>`}
        </div>
      </div>
    `;

    container.querySelector('#doc-client-filter')?.addEventListener('change', (e) => { clientFilter = e.target.value; render(); });
    container.querySelector('#doc-status-filter')?.addEventListener('change', (e) => { statusFilter = e.target.value; render(); });
    container.querySelector('#upload-doc-btn')?.addEventListener('click', () => openUploadModal(render));
    container.querySelector('[data-empty-upload]')?.addEventListener('click', () => openUploadModal(render));
  };

  const onClick = async (e) => {
    const pvBtn = e.target.closest('[data-preview-doc]');
    if (pvBtn) {
      const doc = await dataService.get(STORES.DOCUMENTS, pvBtn.dataset.previewDoc);
      if (!doc || !(doc.blob instanceof Blob)) {
        showToast('No file content available for preview (metadata only).', 'warning');
        return;
      }
      const url = URL.createObjectURL(doc.blob);
      activePreviewUrls.push(url);
      let body = `<div class="empty-state"><div class="empty-state-title">Preview not supported for ${escapeHtml(doc.mimeType)}. Use Download.</div></div>`;
      if (doc.mimeType.startsWith('image/')) {
        body = `<img src="${url}" alt="${escapeHtml(doc.fileName)}" style="max-width:100%;max-height:65vh;display:block;margin:0 auto;">`;
      } else if (doc.mimeType === 'application/pdf') {
        body = `<iframe src="${url}" title="${escapeHtml(doc.fileName)}" style="width:100%;height:65vh;border:1px solid var(--border-color);"></iframe>`;
      } else if (doc.mimeType.startsWith('text/')) {
        const text = await doc.blob.text();
        body = `<pre style="white-space:pre-wrap;font-size:12px;background:var(--bg-subtle);padding:12px;max-height:65vh;overflow:auto;">${escapeHtml(text)}</pre>`;
      }
      openModal({ title: doc.fileName, size: 'lg', bodyHtml: body });
      return;
    }

    const dlBtn = e.target.closest('[data-dl-doc]');
    if (dlBtn) {
      const doc = await dataService.get(STORES.DOCUMENTS, dlBtn.dataset.dlDoc);
      if (!doc || !(doc.blob instanceof Blob)) {
        showToast('File content missing. Download unavailable.', 'warning');
        return;
      }
      downloadBlob(doc.blob, doc.fileName);
      return;
    }

    const verBtn = e.target.closest('[data-verify-doc]');
    if (verBtn) {
      const doc = await dataService.get(STORES.DOCUMENTS, verBtn.dataset.verifyDoc);
      if (doc) openVerifyModal(doc, render);
      return;
    }

    const delBtn = e.target.closest('[data-del-doc]');
    if (delBtn) {
      if (!(await confirmDialog({ title: 'Delete Document', message: 'Delete this document from local storage?', confirmLabel: 'Delete', danger: true }))) return;
      await dataService.deleteDocument(delBtn.dataset.delDoc);
      showToast('Document deleted.', 'success');
      render();
    }
  };

  container.addEventListener('click', onClick);
  await render();
  return () => {
    container.removeEventListener('click', onClick);
    revokeAll();
  };
}

async function openUploadModal(onSaved) {
  const [clients, compliance, catRec, limits] = await Promise.all([
    dataService.getAll(STORES.CLIENTS),
    dataService.getAll(STORES.COMPLIANCE),
    dataService.getSetting('document_categories'),
    dataService.getSetting('storage_limits'),
  ]);
  const clientOpts = clients.map((c) => ({ value: c.id, label: `${c.name} (${c.clientCode})` }));
  const compOpts = compliance.map((r) => ({ value: r.id, label: `${r.category} — ${r.formOrTitle} (${r.period || r.financialYear})` }));
  const categories = catRec?.items || ['Other'];

  const close = openModal({
    title: 'Upload Document',
    bodyHtml: `
      <form id="doc-upload-form" class="form-grid" novalidate>
        <div class="form-field"><label class="form-label">Client <span class="req">*</span></label><select class="select" name="clientId">${selectOptionsHtml(clientOpts, '', 'Select Client')}</select></div>
        <div class="form-field"><label class="form-label">Category</label><select class="select" name="category">${selectOptionsHtml(categories, categories[0], null)}</select></div>
        <div class="form-field full"><label class="form-label">Compliance Record (optional)</label><select class="select" name="complianceId">${selectOptionsHtml(compOpts, '', 'None')}</select></div>
        <div class="form-field full">
          <label class="form-label">File <span class="req">*</span> (Max ${limits?.maxFileSizeMB || 5} MB)</label>
          <input class="input" type="file" name="file" style="padding-top:4px;">
        </div>
        <div class="form-field full"><label class="form-label">Notes</label><textarea class="textarea" name="notes"></textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Upload</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const form = modal.querySelector('#doc-upload-form');
        const fd = new FormData(form);
        const file = form.querySelector('[name="file"]').files?.[0];
        if (!file) {
          showFieldErrors(form, { file: 'Select a file to upload.' });
          return;
        }
        try {
          await dataService.saveDocument({
            clientId: fd.get('clientId'),
            complianceId: fd.get('complianceId') || null,
            category: fd.get('category'),
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
            blob: file,
            notes: fd.get('notes'),
          });
          close();
          showToast('Document uploaded to IndexedDB.', 'success');
          if (onSaved) onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}

function openVerifyModal(doc, onSaved) {
  const close = openModal({
    title: `Review Document — ${doc.fileName}`,
    size: 'sm',
    bodyHtml: `
      <form id="doc-verify-form" class="form-grid" style="grid-template-columns:1fr;" novalidate>
        <div class="form-field">
          <label class="form-label">Verification Status</label>
          <select class="select" name="verificationStatus">${selectOptionsHtml(DOC_VERIFICATION_STATUSES, doc.verificationStatus, null)}</select>
        </div>
        <div class="form-field">
          <label class="form-label">Rejection Reason (required if rejected)</label>
          <textarea class="textarea" name="rejectionReason">${escapeHtml(doc.rejectionReason || '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save Status</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const form = modal.querySelector('#doc-verify-form');
        const fd = new FormData(form);
        try {
          await dataService.saveDocument({
            verificationStatus: fd.get('verificationStatus'),
            rejectionReason: fd.get('rejectionReason'),
          }, doc.id);
          close();
          showToast('Verification status updated.', 'success');
          if (onSaved) onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}
