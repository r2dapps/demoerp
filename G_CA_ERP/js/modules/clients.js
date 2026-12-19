import { CLIENT_STATUSES, CLIENT_TYPES, STORES } from '../core/constants.js';
import { getErrorMessage } from '../core/errors.js';
import {
  downloadText,
  escapeHtml,
  formatCurrencyIN,
  formatDateIN,
  formatDateTimeIN,
  labelFromOptions,
  parseCsv,
  toCsv,
  todayIST,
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

export async function renderClients(container) {
  let search = '';
  let statusFilter = '';
  let typeFilter = '';

  const render = async () => {
    const [clients, employees] = await Promise.all([
      dataService.getAll(STORES.CLIENTS),
      dataService.getAll(STORES.EMPLOYEES),
    ]);
    const empMap = new Map(employees.map((e) => [e.id, e.name]));

    const filtered = clients.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (typeFilter && c.type !== typeFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        return [c.clientCode, c.name, c.pan, c.gstin, c.tan, c.mobile, c.email].some((v) =>
          String(v || '').toLowerCase().includes(q)
        );
      }
      return true;
    }).sort((a, b) => (a.clientCode || '').localeCompare(b.clientCode || ''));

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <input type="search" class="input input-inline" id="client-search" placeholder="Search name, PAN, GSTIN..." value="${escapeHtml(search)}">
          <select class="select input-inline" id="client-status-filter">${selectOptionsHtml(CLIENT_STATUSES, statusFilter, 'All Statuses')}</select>
          <select class="select input-inline" id="client-type-filter">${selectOptionsHtml(CLIENT_TYPES, typeFilter, 'All Types')}</select>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn" id="client-import-btn">Import CSV</button>
          <button type="button" class="btn" id="client-export-btn">Export CSV</button>
          <button type="button" class="btn btn-primary" id="add-client-btn">Add Client</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap">
          ${filtered.length === 0
            ? renderEmptyState(clients.length === 0 ? 'No clients added yet.' : 'No clients match filters.', clients.length === 0 ? 'Add Client' : '', 'data-empty-add-client')
            : `<table class="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Client Name</th>
                    <th>Type</th>
                    <th>PAN</th>
                    <th>GSTIN</th>
                    <th>Mobile</th>
                    <th>Assigned</th>
                    <th>Status</th>
                    <th class="actions-cell">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.map((c) => `
                    <tr>
                      <td class="mono">${escapeHtml(c.clientCode)}</td>
                      <td class="fw-600"><a href="#" data-view-client="${c.id}">${escapeHtml(c.name)}</a></td>
                      <td>${escapeHtml(labelFromOptions(CLIENT_TYPES, c.type))}</td>
                      <td class="mono">${escapeHtml(c.pan || '—')}</td>
                      <td class="mono">${escapeHtml(c.gstin || '—')}</td>
                      <td class="mono">${escapeHtml(c.mobile || '—')}</td>
                      <td>${escapeHtml(empMap.get(c.assignedStaffId) || '—')}</td>
                      <td>${statusPill(labelFromOptions(CLIENT_STATUSES, c.status), c.status === 'active' ? 'success' : c.status === 'archived' ? 'neutral' : 'warning')}</td>
                      <td class="actions-cell">
                        <button type="button" class="btn btn-sm" data-view-client="${c.id}">View</button>
                        <button type="button" class="btn btn-sm" data-edit-client="${c.id}">Edit</button>
                        <button type="button" class="btn btn-sm btn-danger" data-del-client="${c.id}">Delete</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>`}
        </div>
      </div>
      <input type="file" id="client-csv-file" accept=".csv,text/csv" class="hidden">
    `;

    container.querySelector('#client-search')?.addEventListener('input', (e) => { search = e.target.value; renderListOnly(); });
    container.querySelector('#client-status-filter')?.addEventListener('change', (e) => { statusFilter = e.target.value; render(); });
    container.querySelector('#client-type-filter')?.addEventListener('change', (e) => { typeFilter = e.target.value; render(); });
    container.querySelector('#add-client-btn')?.addEventListener('click', () => openClientModal(null, render));
    container.querySelector('[data-empty-add-client]')?.addEventListener('click', () => openClientModal(null, render));
    container.querySelector('#client-export-btn')?.addEventListener('click', () => exportClientsCsv(clients));
    container.querySelector('#client-import-btn')?.addEventListener('click', () => container.querySelector('#client-csv-file')?.click());
    container.querySelector('#client-csv-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      await importClientsCsv(file);
      e.target.value = '';
      render();
    });
  };

  // Preserve search focus while filtering
  const renderListOnly = () => {
    const pos = container.querySelector('#client-search')?.selectionStart;
    render().then(() => {
      const inp = container.querySelector('#client-search');
      if (inp) {
        inp.focus();
        if (typeof pos === 'number') inp.setSelectionRange(pos, pos);
      }
    });
  };

  const onClick = async (e) => {
    const viewBtn = e.target.closest('[data-view-client]');
    if (viewBtn) {
      e.preventDefault();
      await openClientDetailModal(viewBtn.dataset.viewClient);
      return;
    }
    const editBtn = e.target.closest('[data-edit-client]');
    if (editBtn) {
      const client = await dataService.get(STORES.CLIENTS, editBtn.dataset.editClient);
      openClientModal(client, render);
      return;
    }
    const delBtn = e.target.closest('[data-del-client]');
    if (delBtn) {
      const ok = await confirmDialog({ title: 'Delete Client', message: 'Delete this client record?', confirmLabel: 'Delete', danger: true });
      if (!ok) return;
      await dataService.deleteClient(delBtn.dataset.delClient);
      showToast('Client deleted.', 'success');
      render();
    }
  };

  container.addEventListener('click', onClick);
  await render();
  return () => container.removeEventListener('click', onClick);
}

export async function openClientModal(existing = null, onSaved = null) {
  const [employees, svcCat] = await Promise.all([
    dataService.getAll(STORES.EMPLOYEES),
    dataService.getSetting('service_catalogue'),
  ]);
  const empOptions = employees.filter((e) => e.status === 'active').map((e) => ({ value: e.id, label: `${e.name} (${e.role})` }));
  const servicesList = (svcCat?.items || []).map((s) => s.name);
  const currentServices = existing?.services || [];

  const close = openModal({
    title: existing ? `Edit Client — ${existing.clientCode}` : 'Add Client',
    size: 'lg',
    bodyHtml: `
      <form id="client-form" class="form-grid" novalidate>
        <div class="form-field">
          <label class="form-label">Client ID (auto if blank)</label>
          <input class="input mono" name="clientCode" value="${escapeHtml(existing?.clientCode || '')}" placeholder="CL-0001">
        </div>
        <div class="form-field">
          <label class="form-label">Status</label>
          <select class="select" name="status">${selectOptionsHtml(CLIENT_STATUSES, existing?.status || 'active', null)}</select>
        </div>
        <div class="form-field">
          <label class="form-label">Client Name <span class="req">*</span></label>
          <input class="input" name="name" value="${escapeHtml(existing?.name || '')}">
        </div>
        <div class="form-field">
          <label class="form-label">Client Type</label>
          <select class="select" name="type">${selectOptionsHtml(CLIENT_TYPES, existing?.type || 'individual', null)}</select>
        </div>
        <div class="form-field">
          <label class="form-label">PAN</label>
          <input class="input mono" name="pan" maxlength="10" value="${escapeHtml(existing?.pan || '')}" placeholder="ABCDE1234F">
        </div>
        <div class="form-field">
          <label class="form-label">GSTIN</label>
          <input class="input mono" name="gstin" maxlength="15" value="${escapeHtml(existing?.gstin || '')}" placeholder="27ABCDE1234F1Z5">
        </div>
        <div class="form-field">
          <label class="form-label">TAN</label>
          <input class="input mono" name="tan" maxlength="10" value="${escapeHtml(existing?.tan || '')}" placeholder="ABCD12345E">
        </div>
        <div class="form-field">
          <label class="form-label">CIN / LLPIN</label>
          <input class="input mono" name="cinLlpin" value="${escapeHtml(existing?.cinLlpin || '')}">
        </div>
        <div class="form-field">
          <label class="form-label">Mobile (+91)</label>
          <input class="input mono" name="mobile" value="${escapeHtml(existing?.mobile || '')}" placeholder="9876543210">
        </div>
        <div class="form-field">
          <label class="form-label">Email</label>
          <input class="input" type="email" name="email" value="${escapeHtml(existing?.email || '')}">
        </div>
        <div class="form-field">
          <label class="form-label">Assigned Staff</label>
          <select class="select" name="assignedStaffId">${selectOptionsHtml(empOptions, existing?.assignedStaffId || '', 'Unassigned')}</select>
        </div>
        <div class="form-field">
          <label class="form-label">Services (comma-separated)</label>
          <input class="input" name="servicesText" value="${escapeHtml(currentServices.join(', '))}" placeholder="${escapeHtml(servicesList.slice(0, 3).join(', ') || 'GST, ITR, Audit')}">
        </div>
        <div class="form-field full">
          <label class="form-label">Address</label>
          <textarea class="textarea" name="address">${escapeHtml(existing?.address || '')}</textarea>
        </div>
        <div class="form-field full">
          <label class="form-label">Notes</label>
          <textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save Client</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const form = modal.querySelector('#client-form');
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd.entries());
        payload.services = String(payload.servicesText || '').split(',').map((s) => s.trim()).filter(Boolean);
        try {
          await dataService.saveClient(payload, existing?.id || null);
          close();
          showToast(existing ? 'Client updated.' : 'Client created.', 'success');
          if (typeof onSaved === 'function') onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}

async function openClientDetailModal(clientId) {
  const [client, employees, compliance, documents, invoices, activities] = await Promise.all([
    dataService.get(STORES.CLIENTS, clientId),
    dataService.getAll(STORES.EMPLOYEES),
    dataService.queryByIndex(STORES.COMPLIANCE, 'by_clientId', clientId),
    dataService.queryByIndex(STORES.DOCUMENTS, 'by_clientId', clientId),
    dataService.queryByIndex(STORES.INVOICES, 'by_clientId', clientId),
    dataService.queryByIndex(STORES.ACTIVITIES, 'by_clientId', clientId),
  ]);
  if (!client) return;
  const empMap = new Map(employees.map((e) => [e.id, e.name]));

  let tab = 'profile';
  const renderTab = (modal) => {
    const body = modal.querySelector('#client-detail-body');
    if (tab === 'profile') {
      body.innerHTML = `
        <div class="form-grid" style="font-size:12.5px;">
          <div><span class="text-muted">Client ID:</span> <strong class="mono">${escapeHtml(client.clientCode)}</strong></div>
          <div><span class="text-muted">Type:</span> <strong>${escapeHtml(labelFromOptions(CLIENT_TYPES, client.type))}</strong></div>
          <div><span class="text-muted">PAN:</span> <strong class="mono">${escapeHtml(client.pan || '—')}</strong></div>
          <div><span class="text-muted">GSTIN:</span> <strong class="mono">${escapeHtml(client.gstin || '—')}</strong></div>
          <div><span class="text-muted">TAN:</span> <strong class="mono">${escapeHtml(client.tan || '—')}</strong></div>
          <div><span class="text-muted">CIN/LLPIN:</span> <strong class="mono">${escapeHtml(client.cinLlpin || '—')}</strong></div>
          <div><span class="text-muted">Mobile:</span> <strong class="mono">${escapeHtml(client.mobile || '—')}</strong></div>
          <div><span class="text-muted">Email:</span> <strong>${escapeHtml(client.email || '—')}</strong></div>
          <div><span class="text-muted">Assigned Staff:</span> <strong>${escapeHtml(empMap.get(client.assignedStaffId) || 'Unassigned')}</strong></div>
          <div><span class="text-muted">Services:</span> <strong>${escapeHtml((client.services || []).join(', ') || '—')}</strong></div>
          <div style="grid-column:1/-1;"><span class="text-muted">Address:</span> ${escapeHtml(client.address || '—')}</div>
          <div style="grid-column:1/-1;"><span class="text-muted">Notes:</span> ${escapeHtml(client.notes || '—')}</div>
        </div>
      `;
    } else if (tab === 'compliance') {
      body.innerHTML = compliance.length === 0
        ? renderEmptyState('No compliance records for this client.')
        : `<table class="data-table"><thead><tr><th>Category</th><th>Form / Title</th><th>Period</th><th>Due Date</th><th>Status</th></tr></thead><tbody>
            ${compliance.map((r) => `<tr><td>${escapeHtml(r.category)}</td><td>${escapeHtml(r.formOrTitle)}</td><td>${escapeHtml(r.period || '—')}</td><td>${escapeHtml(formatDateIN(r.dueDate))}</td><td>${statusPill(r.status, r.status === 'filed' || r.status === 'completed' ? 'success' : 'warning')}</td></tr>`).join('')}
          </tbody></table>`;
    } else if (tab === 'documents') {
      body.innerHTML = documents.length === 0
        ? renderEmptyState('No documents uploaded for this client.')
        : `<table class="data-table"><thead><tr><th>File Name</th><th>Category</th><th>Status</th><th>Uploaded</th></tr></thead><tbody>
            ${documents.map((d) => `<tr><td>${escapeHtml(d.fileName)}</td><td>${escapeHtml(d.category)}</td><td>${statusPill(d.verificationStatus, d.verificationStatus === 'verified' ? 'success' : d.verificationStatus === 'rejected' ? 'danger' : 'warning')}</td><td>${escapeHtml(formatDateIN(d.createdAt))}</td></tr>`).join('')}
          </tbody></table>`;
    } else if (tab === 'invoices') {
      body.innerHTML = invoices.length === 0
        ? renderEmptyState('No invoices for this client.')
        : `<table class="data-table"><thead><tr><th>Invoice No</th><th>Issue Date</th><th class="num">Total</th><th class="num">Balance</th><th>Status</th></tr></thead><tbody>
            ${invoices.map((i) => `<tr><td class="mono">${escapeHtml(i.invoiceNumber)}</td><td>${escapeHtml(formatDateIN(i.issueDate))}</td><td class="num">${formatCurrencyIN(i.totalAmount)}</td><td class="num">${formatCurrencyIN(i.balanceAmount)}</td><td>${statusPill(i.status, i.status === 'paid' ? 'success' : i.status === 'partial' ? 'warning' : 'neutral')}</td></tr>`).join('')}
          </tbody></table>`;
    } else if (tab === 'activity') {
      const sorted = [...activities].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      body.innerHTML = sorted.length === 0
        ? renderEmptyState('No activity recorded yet.')
        : sorted.map((a) => `<div style="padding:7px 0;border-bottom:1px solid var(--border-color);font-size:12px;"><div>${escapeHtml(a.description)}</div><div class="text-muted" style="font-size:11px;">${escapeHtml(formatDateTimeIN(a.createdAt))}</div></div>`).join('');
    }
    modal.querySelectorAll('[data-ctab]').forEach((b) => b.classList.toggle('active', b.dataset.ctab === tab));
  };

  openModal({
    title: `${client.name} (${client.clientCode})`,
    size: 'lg',
    bodyHtml: `
      <div class="tabs">
        <button type="button" class="tab-btn active" data-ctab="profile">Profile</button>
        <button type="button" class="tab-btn" data-ctab="compliance">Compliance (${compliance.length})</button>
        <button type="button" class="tab-btn" data-ctab="documents">Documents (${documents.length})</button>
        <button type="button" class="tab-btn" data-ctab="invoices">Invoices (${invoices.length})</button>
        <button type="button" class="tab-btn" data-ctab="activity">Activity (${activities.length})</button>
      </div>
      <div id="client-detail-body"></div>
    `,
    onMount: (modal) => {
      modal.querySelectorAll('[data-ctab]').forEach((b) => {
        b.addEventListener('click', () => { tab = b.dataset.ctab; renderTab(modal); });
      });
      renderTab(modal);
    },
  });
}

function exportClientsCsv(clients) {
  const csv = toCsv([
    { label: 'clientCode', key: 'clientCode' },
    { label: 'name', key: 'name' },
    { label: 'type', key: 'type' },
    { label: 'status', key: 'status' },
    { label: 'pan', key: 'pan' },
    { label: 'gstin', key: 'gstin' },
    { label: 'tan', key: 'tan' },
    { label: 'cinLlpin', key: 'cinLlpin' },
    { label: 'mobile', key: 'mobile' },
    { label: 'email', key: 'email' },
    { label: 'address', key: 'address' },
    { label: 'services', key: 'services' },
    { label: 'notes', key: 'notes' },
  ], clients);
  downloadText(csv, `Clients_${todayIST()}.csv`, 'text/csv;charset=utf-8');
  showToast('Clients CSV exported.', 'success');
}

async function importClientsCsv(file) {
  const text = await file.text();
  const rows = parseCsv(text);
  if (rows.length === 0) return showToast('CSV file is empty.', 'warning');

  const existing = await dataService.getAll(STORES.CLIENTS);
  const panSet = new Set(existing.map((c) => c.pan).filter(Boolean));
  let imported = 0;
  let skipped = 0;

  for (const r of rows) {
    const name = r.name || r.Name || '';
    const pan = (r.pan || r.PAN || '').toUpperCase().trim();
    if (!name || (pan && panSet.has(pan))) {
      skipped++;
      continue;
    }
    try {
      await dataService.saveClient({
        name,
        type: r.type || r.Type || 'individual',
        status: r.status || r.Status || 'active',
        pan,
        gstin: r.gstin || r.GSTIN || '',
        tan: r.tan || r.TAN || '',
        cinLlpin: r.cinLlpin || r['CIN/LLPIN'] || '',
        mobile: r.mobile || r.Mobile || '',
        email: r.email || r.Email || '',
        address: r.address || r.Address || '',
        services: (r.services || r.Services || '').split(/[;,]/).map((s) => s.trim()).filter(Boolean),
        notes: r.notes || r.Notes || '',
      });
      if (pan) panSet.add(pan);
      imported++;
    } catch {
      skipped++;
    }
  }
  showToast(`Imported ${imported} clients${skipped ? `, skipped ${skipped}` : ''}.`, 'success');
}
