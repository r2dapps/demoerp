import { COMM_CHANNELS, STORES } from '../core/constants.js';
import { getErrorMessage } from '../core/errors.js';
import {
  currentDateTimeLocalIST,
  escapeHtml,
  formatDateIN,
  formatDateTimeIN,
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

export async function renderCommunications(container) {
  let clientFilter = '';
  let channelFilter = '';

  const render = async () => {
    const [entries, clients, leads, employees] = await Promise.all([
      dataService.getAll(STORES.COMMUNICATIONS),
      dataService.getAll(STORES.CLIENTS),
      dataService.getAll(STORES.LEADS),
      dataService.getAll(STORES.EMPLOYEES),
    ]);
    const clientMap = new Map(clients.map((c) => [c.id, c.name]));
    const leadMap = new Map(leads.map((l) => [l.id, l.name]));
    const empMap = new Map(employees.map((e) => [e.id, e.name]));

    const filtered = entries.filter((e) => {
      if (clientFilter && e.clientId !== clientFilter) return false;
      if (channelFilter && e.channel !== channelFilter) return false;
      return true;
    }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <select class="select input-inline" id="comm-client-filter">${selectOptionsHtml(clients.map((c) => ({ value: c.id, label: c.name })), clientFilter, 'All Clients')}</select>
          <select class="select input-inline" id="comm-channel-filter">${selectOptionsHtml(COMM_CHANNELS, channelFilter, 'All Channels')}</select>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-primary" id="add-comm-btn">Log Communication</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap">
          ${filtered.length === 0
            ? renderEmptyState('No communication entries logged yet.', 'Log Communication', 'data-empty-add-comm')
            : `<table class="data-table">
                <thead><tr><th>Date &amp; Time (IST)</th><th>Client / Lead</th><th>Channel</th><th>Subject</th><th>Summary</th><th>Follow-up</th><th>Staff</th><th class="actions-cell">Actions</th></tr></thead>
                <tbody>
                  ${filtered.map((c) => `
                    <tr>
                      <td class="mono">${escapeHtml(formatDateTimeIN(c.date))}</td>
                      <td class="fw-600">${escapeHtml(clientMap.get(c.clientId) || leadMap.get(c.leadId) || '—')}</td>
                      <td>${statusPill(labelFromOptions(COMM_CHANNELS, c.channel), 'info')}</td>
                      <td>${escapeHtml(c.subject || '—')}</td>
                      <td style="max-width:260px;">${escapeHtml(c.summary)}</td>
                      <td>${escapeHtml(formatDateIN(c.followUpDate))}</td>
                      <td>${escapeHtml(empMap.get(c.staffId) || '—')}</td>
                      <td class="actions-cell">
                        <button type="button" class="btn btn-sm btn-danger" data-del-comm="${c.id}">Delete</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>`}
        </div>
      </div>
    `;

    container.querySelector('#comm-client-filter')?.addEventListener('change', (e) => { clientFilter = e.target.value; render(); });
    container.querySelector('#comm-channel-filter')?.addEventListener('change', (e) => { channelFilter = e.target.value; render(); });
    container.querySelector('#add-comm-btn')?.addEventListener('click', () => openCommModal(render));
    container.querySelector('[data-empty-add-comm]')?.addEventListener('click', () => openCommModal(render));
  };

  const onClick = async (e) => {
    const del = e.target.closest('[data-del-comm]');
    if (del) {
      if (!(await confirmDialog({ title: 'Delete Entry', message: 'Delete this communication entry?', confirmLabel: 'Delete', danger: true }))) return;
      await dataService.deleteCommunication(del.dataset.delComm);
      showToast('Communication deleted.', 'success');
      render();
    }
  };

  container.addEventListener('click', onClick);
  await render();
  return () => container.removeEventListener('click', onClick);
}

async function openCommModal(onSaved) {
  const [clients, leads, employees, tplRec] = await Promise.all([
    dataService.getAll(STORES.CLIENTS),
    dataService.getAll(STORES.LEADS),
    dataService.getAll(STORES.EMPLOYEES),
    dataService.getSetting('message_templates'),
  ]);
  const templates = tplRec?.items || [];

  const close = openModal({
    title: 'Log Communication',
    bodyHtml: `
      <form id="comm-form" class="form-grid" novalidate>
        <div class="form-field"><label class="form-label">Client</label><select class="select" name="clientId">${selectOptionsHtml(clients.map((c) => ({ value: c.id, label: c.name })), '', 'Select Client')}</select></div>
        <div class="form-field"><label class="form-label">Lead (if not a client)</label><select class="select" name="leadId">${selectOptionsHtml(leads.map((l) => ({ value: l.id, label: l.name })), '', 'Select Lead')}</select></div>
        <div class="form-field"><label class="form-label">Channel</label><select class="select" name="channel">${selectOptionsHtml(COMM_CHANNELS, 'call', null)}</select></div>
        <div class="form-field"><label class="form-label">Date &amp; Time (IST)</label><input class="input" type="datetime-local" name="date" value="${currentDateTimeLocalIST()}"></div>
        ${templates.length > 0 ? `<div class="form-field full"><label class="form-label">Apply Template</label><select class="select" id="comm-tpl-pick">${selectOptionsHtml(templates.map((t) => ({ value: t.id, label: t.name })), '', 'Select template...')}</select></div>` : ''}
        <div class="form-field"><label class="form-label">Subject</label><input class="input" name="subject"></div>
        <div class="form-field"><label class="form-label">Staff</label><select class="select" name="staffId">${selectOptionsHtml(employees.map((e) => ({ value: e.id, label: e.name })), '', 'Select Staff')}</select></div>
        <div class="form-field"><label class="form-label">Next Follow-up Date</label><input class="input" type="date" name="followUpDate"></div>
        <div class="form-field full"><label class="form-label">Summary <span class="req">*</span></label><textarea class="textarea" name="summary"></textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save Entry</button>`,
    onMount: (modal, close) => {
      const form = modal.querySelector('#comm-form');
      modal.querySelector('#comm-tpl-pick')?.addEventListener('change', (e) => {
        const tpl = templates.find((t) => t.id === e.target.value);
        if (!tpl) return;
        form.querySelector('[name="subject"]').value = tpl.subject || '';
        form.querySelector('[name="summary"]').value = tpl.body || '';
        form.querySelector('[name="channel"]').value = tpl.channel || 'whatsapp';
      });
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const payload = Object.fromEntries(new FormData(form).entries());
        try {
          await dataService.saveCommunication(payload);
          close();
          showToast('Communication logged.', 'success');
          if (onSaved) onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}
