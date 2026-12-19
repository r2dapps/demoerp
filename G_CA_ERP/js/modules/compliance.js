import {
  CLOSED_COMPLIANCE_STATUSES,
  COMPLIANCE_CATEGORIES,
  COMPLIANCE_STATUSES,
  STORES,
} from '../core/constants.js';
import { getErrorMessage } from '../core/errors.js';
import {
  escapeHtml,
  formatDateIN,
  getAssessmentYearFromFY,
  getIndianFinancialYear,
  labelFromOptions,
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

export async function renderCompliance(container) {
  let categoryTab = 'GST';
  let statusFilter = '';
  let search = '';

  const render = async () => {
    const [records, clients, employees] = await Promise.all([
      dataService.getAll(STORES.COMPLIANCE),
      dataService.getAll(STORES.CLIENTS),
      dataService.getAll(STORES.EMPLOYEES),
    ]);
    const clientMap = new Map(clients.map((c) => [c.id, c.name]));
    const empMap = new Map(employees.map((e) => [e.id, e.name]));
    const today = todayIST();

    const filtered = records.filter((r) => {
      if (categoryTab !== 'ALL' && r.category !== categoryTab) return false;
      if (statusFilter === 'overdue') {
        if (!r.dueDate || r.dueDate >= today || CLOSED_COMPLIANCE_STATUSES.includes(r.status)) return false;
      } else if (statusFilter && r.status !== statusFilter) {
        return false;
      }
      if (search) {
        const q = search.toLowerCase();
        const cName = clientMap.get(r.clientId) || '';
        return [cName, r.formOrTitle, r.period, r.financialYear, r.filingAcknowledgement].some((v) =>
          String(v || '').toLowerCase().includes(q)
        );
      }
      return true;
    }).sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));

    const counts = { GST: 0, ITR: 0, TDS: 0, ROC_MCA: 0 };
    records.forEach((r) => { if (counts[r.category] !== undefined) counts[r.category]++; });

    container.innerHTML = `
      <div class="alert alert-info">
        Compliance tracking only. Configure statutory due dates manually for each record.
      </div>
      <div class="tabs">
        ${COMPLIANCE_CATEGORIES.map((cat) => `
          <button type="button" class="tab-btn ${categoryTab === cat.value ? 'active' : ''}" data-cat-tab="${cat.value}">${escapeHtml(cat.label)} (${counts[cat.value]})</button>
        `).join('')}
        <button type="button" class="tab-btn ${categoryTab === 'ALL' ? 'active' : ''}" data-cat-tab="ALL">All (${records.length})</button>
      </div>
      <div class="toolbar">
        <div class="toolbar-group">
          <input type="search" class="input input-inline" id="comp-search" placeholder="Search client, form, period..." value="${escapeHtml(search)}">
          <select class="select input-inline" id="comp-status-filter">
            <option value="">All Statuses</option>
            <option value="overdue" ${statusFilter === 'overdue' ? 'selected' : ''}>Overdue Only</option>
            ${COMPLIANCE_STATUSES.map((s) => `<option value="${s.value}" ${statusFilter === s.value ? 'selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
          </select>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-primary" id="add-comp-btn">Add Compliance Record</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap">
          ${filtered.length === 0
            ? renderEmptyState('No compliance records found.', 'Add Record', 'data-empty-add-comp')
            : `<table class="data-table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Form / Title</th>
                    <th>Period</th>
                    <th>FY${categoryTab === 'ITR' || categoryTab === 'ALL' ? ' / AY' : ''}</th>
                    <th>Due Date</th>
                    <th>Assigned</th>
                    <th>Ack. No.</th>
                    <th>Status</th>
                    <th class="actions-cell">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.map((r) => {
                    const isOverdue = r.dueDate && r.dueDate < today && !CLOSED_COMPLIANCE_STATUSES.includes(r.status);
                    return `
                      <tr class="${isOverdue ? 'row-overdue' : ''}">
                        <td class="fw-600">${escapeHtml(clientMap.get(r.clientId) || 'Unknown')}</td>
                        <td>${escapeHtml(r.formOrTitle)}${categoryTab === 'ALL' ? ` <span class="text-muted">(${escapeHtml(labelFromOptions(COMPLIANCE_CATEGORIES, r.category))})</span>` : ''}</td>
                        <td>${escapeHtml(r.period || '—')}</td>
                        <td class="mono">${escapeHtml(r.financialYear || '—')}${(categoryTab === 'ITR' || categoryTab === 'ALL') && r.assessmentYear ? ` / ${escapeHtml(r.assessmentYear)}` : ''}</td>
                        <td>${escapeHtml(formatDateIN(r.dueDate))}${isOverdue ? ' ' + statusPill('Overdue', 'danger') : ''}</td>
                        <td>${escapeHtml(empMap.get(r.assignedEmployeeId) || '—')}</td>
                        <td class="mono">${escapeHtml(r.filingAcknowledgement || '—')}</td>
                        <td>${statusPill(labelFromOptions(COMPLIANCE_STATUSES, r.status), CLOSED_COMPLIANCE_STATUSES.includes(r.status) ? 'success' : r.status === 'waiting_client' ? 'info' : 'warning')}</td>
                        <td class="actions-cell">
                          <button type="button" class="btn btn-sm" data-edit-comp="${r.id}">Edit</button>
                          <button type="button" class="btn btn-sm btn-danger" data-del-comp="${r.id}">Delete</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>`}
        </div>
      </div>
    `;

    container.querySelector('#comp-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      const pos = e.target.selectionStart;
      render().then(() => {
        const inp = container.querySelector('#comp-search');
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      });
    });
    container.querySelector('#comp-status-filter')?.addEventListener('change', (e) => { statusFilter = e.target.value; render(); });
    container.querySelector('#add-comp-btn')?.addEventListener('click', () => openComplianceModal(null, categoryTab === 'ALL' ? 'GST' : categoryTab, render));
    container.querySelector('[data-empty-add-comp]')?.addEventListener('click', () => openComplianceModal(null, categoryTab === 'ALL' ? 'GST' : categoryTab, render));
  };

  const onClick = async (e) => {
    const tabBtn = e.target.closest('[data-cat-tab]');
    if (tabBtn) { categoryTab = tabBtn.dataset.catTab; render(); return; }
    const editBtn = e.target.closest('[data-edit-comp]');
    if (editBtn) {
      const rec = await dataService.get(STORES.COMPLIANCE, editBtn.dataset.editComp);
      openComplianceModal(rec, rec?.category || 'GST', render);
      return;
    }
    const delBtn = e.target.closest('[data-del-comp]');
    if (delBtn) {
      if (!(await confirmDialog({ title: 'Delete Compliance Record', message: 'Delete this compliance record?', confirmLabel: 'Delete', danger: true }))) return;
      await dataService.deleteCompliance(delBtn.dataset.delComp);
      showToast('Compliance record deleted.', 'success');
      render();
    }
  };

  container.addEventListener('click', onClick);
  await render();
  return () => container.removeEventListener('click', onClick);
}

async function openComplianceModal(existing, defaultCategory, onSaved) {
  const [clients, employees, fySetting] = await Promise.all([
    dataService.getAll(STORES.CLIENTS),
    dataService.getAll(STORES.EMPLOYEES),
    dataService.getSetting('financial_year'),
  ]);
  const clientOpts = clients.map((c) => ({ value: c.id, label: `${c.name} (${c.clientCode})` }));
  const empOpts = employees.filter((e) => e.status === 'active').map((e) => ({ value: e.id, label: e.name }));
  const defaultFY = existing?.financialYear || fySetting?.currentFY || getIndianFinancialYear();
  const defaultAY = existing?.assessmentYear || (defaultCategory === 'ITR' ? getAssessmentYearFromFY(defaultFY) : '');

  const close = openModal({
    title: existing ? 'Edit Compliance Record' : 'Add Compliance Record',
    size: 'lg',
    bodyHtml: `
      <form id="comp-form" class="form-grid" novalidate>
        <div class="form-field"><label class="form-label">Client <span class="req">*</span></label><select class="select" name="clientId">${selectOptionsHtml(clientOpts, existing?.clientId || '', 'Select Client')}</select></div>
        <div class="form-field"><label class="form-label">Category <span class="req">*</span></label><select class="select" name="category">${selectOptionsHtml(COMPLIANCE_CATEGORIES, existing?.category || defaultCategory, null)}</select></div>
        <div class="form-field"><label class="form-label">Form / Title <span class="req">*</span></label><input class="input" name="formOrTitle" value="${escapeHtml(existing?.formOrTitle || '')}" placeholder="e.g., GSTR-3B, ITR-3, 24Q"></div>
        <div class="form-field"><label class="form-label">Period</label><input class="input" name="period" value="${escapeHtml(existing?.period || '')}" placeholder="e.g., Nov-2026, Q3, Annual"></div>
        <div class="form-field"><label class="form-label">Financial Year</label><input class="input mono" name="financialYear" value="${escapeHtml(defaultFY)}" placeholder="2026-27"></div>
        <div class="form-field"><label class="form-label">Assessment Year (ITR)</label><input class="input mono" name="assessmentYear" value="${escapeHtml(defaultAY)}" placeholder="2027-28"></div>
        <div class="form-field"><label class="form-label">Due Date (Manual)</label><input class="input" type="date" name="dueDate" value="${escapeHtml(existing?.dueDate || '')}"></div>
        <div class="form-field"><label class="form-label">Assigned Employee</label><select class="select" name="assignedEmployeeId">${selectOptionsHtml(empOpts, existing?.assignedEmployeeId || '', 'Unassigned')}</select></div>
        <div class="form-field"><label class="form-label">Status</label><select class="select" name="status">${selectOptionsHtml(COMPLIANCE_STATUSES, existing?.status || 'pending', null)}</select></div>
        <div class="form-field"><label class="form-label">Filing Acknowledgement No.</label><input class="input mono" name="filingAcknowledgement" value="${escapeHtml(existing?.filingAcknowledgement || '')}"></div>
        <div class="form-field"><label class="form-label">Filed Date</label><input class="input" type="date" name="filedDate" value="${escapeHtml(existing?.filedDate || '')}"></div>
        <div class="form-field"><label class="form-label">Required Documents (comma-separated)</label><input class="input" name="requiredDocuments" value="${escapeHtml((existing?.requiredDocuments || []).join(', '))}"></div>
        <div class="form-field full"><label class="form-label">Notes</label><textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save Record</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const form = modal.querySelector('#comp-form');
        const payload = Object.fromEntries(new FormData(form).entries());
        try {
          await dataService.saveCompliance(payload, existing?.id || null);
          close();
          showToast(existing ? 'Compliance record updated.' : 'Compliance record created.', 'success');
          if (onSaved) onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}
