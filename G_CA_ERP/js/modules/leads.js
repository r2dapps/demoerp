import { CLIENT_TYPES, LEAD_SOURCES, LEAD_STATUSES, STORES } from '../core/constants.js';
import { getErrorMessage } from '../core/errors.js';
import {
  escapeHtml,
  formatCurrencyIN,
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

export async function renderLeads(container) {
  let statusFilter = '';

  const render = async () => {
    const [leads, employees] = await Promise.all([
      dataService.getAll(STORES.LEADS),
      dataService.getAll(STORES.EMPLOYEES),
    ]);
    const empMap = new Map(employees.map((e) => [e.id, e.name]));

    const filtered = leads
      .filter((l) => !statusFilter || l.status === statusFilter)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <select class="select input-inline" id="lead-status-filter">${selectOptionsHtml(LEAD_STATUSES, statusFilter, 'All Statuses')}</select>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-primary" id="add-lead-btn">Add Lead</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap">
          ${filtered.length === 0
            ? renderEmptyState(leads.length === 0 ? 'No leads recorded yet.' : 'No leads match filter.', leads.length === 0 ? 'Add Lead' : '', 'data-empty-add-lead')
            : `<table class="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Mobile</th>
                    <th>Service</th>
                    <th>Source</th>
                    <th>Follow-up</th>
                    <th class="num">Expected Fee</th>
                    <th>Assigned</th>
                    <th>Status</th>
                    <th class="actions-cell">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.map((l) => `
                    <tr>
                      <td class="fw-600">${escapeHtml(l.name)}</td>
                      <td class="mono">${escapeHtml(l.mobile || '—')}</td>
                      <td>${escapeHtml(l.service || '—')}</td>
                      <td>${escapeHtml(labelFromOptions(LEAD_SOURCES, l.source))}</td>
                      <td>${escapeHtml(formatDateIN(l.followUpDate))}</td>
                      <td class="num">${formatCurrencyIN(l.expectedFee || 0, { decimals: 0 })}</td>
                      <td>${escapeHtml(empMap.get(l.assignedStaffId) || '—')}</td>
                      <td>${statusPill(labelFromOptions(LEAD_STATUSES, l.status), l.status === 'converted' ? 'success' : l.status === 'lost' ? 'danger' : l.status === 'new' ? 'accent' : 'warning')}</td>
                      <td class="actions-cell">
                        ${!l.convertedClientId ? `<button type="button" class="btn btn-sm btn-primary" data-convert-lead="${l.id}">Convert</button>` : ''}
                        <button type="button" class="btn btn-sm" data-edit-lead="${l.id}">Edit</button>
                        <button type="button" class="btn btn-sm btn-danger" data-del-lead="${l.id}">Delete</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>`}
        </div>
      </div>
    `;

    container.querySelector('#lead-status-filter')?.addEventListener('change', (e) => { statusFilter = e.target.value; render(); });
    container.querySelector('#add-lead-btn')?.addEventListener('click', () => openLeadModal(null, render));
    container.querySelector('[data-empty-add-lead]')?.addEventListener('click', () => openLeadModal(null, render));
  };

  const onClick = async (e) => {
    const convBtn = e.target.closest('[data-convert-lead]');
    if (convBtn) {
      const lead = await dataService.get(STORES.LEADS, convBtn.dataset.convertLead);
      if (lead) openConvertModal(lead, render);
      return;
    }
    const editBtn = e.target.closest('[data-edit-lead]');
    if (editBtn) {
      const lead = await dataService.get(STORES.LEADS, editBtn.dataset.editLead);
      openLeadModal(lead, render);
      return;
    }
    const delBtn = e.target.closest('[data-del-lead]');
    if (delBtn) {
      if (!(await confirmDialog({ title: 'Delete Lead', message: 'Delete this lead?', confirmLabel: 'Delete', danger: true }))) return;
      await dataService.deleteLead(delBtn.dataset.delLead);
      showToast('Lead deleted.', 'success');
      render();
    }
  };

  container.addEventListener('click', onClick);
  await render();
  return () => container.removeEventListener('click', onClick);
}

async function openLeadModal(existing = null, onSaved = null) {
  const employees = await dataService.getAll(STORES.EMPLOYEES);
  const empOptions = employees.filter((e) => e.status === 'active').map((e) => ({ value: e.id, label: e.name }));

  const close = openModal({
    title: existing ? 'Edit Lead' : 'Add Lead',
    bodyHtml: `
      <form id="lead-form" class="form-grid" novalidate>
        <div class="form-field"><label class="form-label">Name <span class="req">*</span></label><input class="input" name="name" value="${escapeHtml(existing?.name || '')}"></div>
        <div class="form-field"><label class="form-label">Mobile</label><input class="input mono" name="mobile" value="${escapeHtml(existing?.mobile || '')}"></div>
        <div class="form-field"><label class="form-label">Email</label><input class="input" type="email" name="email" value="${escapeHtml(existing?.email || '')}"></div>
        <div class="form-field"><label class="form-label">Service Interested</label><input class="input" name="service" value="${escapeHtml(existing?.service || '')}"></div>
        <div class="form-field"><label class="form-label">Source</label><select class="select" name="source">${selectOptionsHtml(LEAD_SOURCES, existing?.source || 'referral', null)}</select></div>
        <div class="form-field"><label class="form-label">Status</label><select class="select" name="status">${selectOptionsHtml(LEAD_STATUSES, existing?.status || 'new', null)}</select></div>
        <div class="form-field"><label class="form-label">Assigned Staff</label><select class="select" name="assignedStaffId">${selectOptionsHtml(empOptions, existing?.assignedStaffId || '', 'Unassigned')}</select></div>
        <div class="form-field"><label class="form-label">Follow-up Date</label><input class="input" type="date" name="followUpDate" value="${escapeHtml(existing?.followUpDate || '')}"></div>
        <div class="form-field"><label class="form-label">Expected Fee (INR)</label><input class="input num" type="number" min="0" step="1" name="expectedFee" value="${existing?.expectedFee ?? 0}"></div>
        <div class="form-field full"><label class="form-label">Notes</label><textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save Lead</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const form = modal.querySelector('#lead-form');
        const payload = Object.fromEntries(new FormData(form).entries());
        try {
          await dataService.saveLead(payload, existing?.id || null);
          close();
          showToast(existing ? 'Lead updated.' : 'Lead created.', 'success');
          if (onSaved) onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}

function openConvertModal(lead, onDone) {
  const close = openModal({
    title: `Convert Lead to Client — ${lead.name}`,
    bodyHtml: `
      <div class="alert alert-info">Original lead history will be preserved and linked to the new client record.</div>
      <form id="convert-form" class="form-grid" novalidate>
        <div class="form-field"><label class="form-label">Client Type</label><select class="select" name="type">${selectOptionsHtml(CLIENT_TYPES, 'individual', null)}</select></div>
        <div class="form-field"><label class="form-label">PAN</label><input class="input mono" name="pan" maxlength="10" placeholder="ABCDE1234F"></div>
        <div class="form-field"><label class="form-label">GSTIN</label><input class="input mono" name="gstin" maxlength="15"></div>
        <div class="form-field"><label class="form-label">TAN</label><input class="input mono" name="tan" maxlength="10"></div>
        <div class="form-field full"><label class="form-label">Address</label><textarea class="textarea" name="address"></textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-confirm-convert>Convert to Client</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-confirm-convert]').addEventListener('click', async () => {
        const form = modal.querySelector('#convert-form');
        const extra = Object.fromEntries(new FormData(form).entries());
        try {
          const { client } = await dataService.convertLeadToClient(lead.id, extra);
          close();
          showToast(`Converted to client ${client.clientCode}.`, 'success');
          if (onDone) onDone();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}
