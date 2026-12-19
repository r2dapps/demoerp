import { INDIAN_STATES, STORES } from '../core/constants.js';
import { getErrorMessage } from '../core/errors.js';
import { generateSalt, hashPin, isValidPin, verifyPin } from '../core/security.js';
import { getStorageEstimate, requestPersistentStorage } from '../core/storage.js';
import {
  downloadText,
  escapeHtml,
  formatBytes,
  formatDateTimeIN,
  generateId,
  getIndianFinancialYear,
  toCsv,
  todayIST,
} from '../core/utils.js';
import { dataService } from '../db/dataService.js';
import { listIntegrations, testIntegrationConnection, updateIntegration } from '../integrations/integrationManager.js';
import { confirmDialog, openModal, selectOptionsHtml, showToast } from '../ui/components.js';

let activeTab = 'firm';

export async function renderSettings(container) {
  const render = async () => {
    container.innerHTML = `
      <div class="tabs" id="settings-tabs">
        <button type="button" class="tab-btn ${activeTab === 'firm' ? 'active' : ''}" data-tab="firm">Firm Profile</button>
        <button type="button" class="tab-btn ${activeTab === 'financial' ? 'active' : ''}" data-tab="financial">FY &amp; Numbering</button>
        <button type="button" class="tab-btn ${activeTab === 'services' ? 'active' : ''}" data-tab="services">Service Catalogue</button>
        <button type="button" class="tab-btn ${activeTab === 'doccats' ? 'active' : ''}" data-tab="doccats">Document Categories</button>
        <button type="button" class="tab-btn ${activeTab === 'templates' ? 'active' : ''}" data-tab="templates">Message Templates</button>
        <button type="button" class="tab-btn ${activeTab === 'notifications' ? 'active' : ''}" data-tab="notifications">Notifications</button>
        <button type="button" class="tab-btn ${activeTab === 'integrations' ? 'active' : ''}" data-tab="integrations">Integrations</button>
        <button type="button" class="tab-btn ${activeTab === 'security' ? 'active' : ''}" data-tab="security">Security</button>
        <button type="button" class="tab-btn ${activeTab === 'backup' ? 'active' : ''}" data-tab="backup">Backup &amp; Storage</button>
      </div>
      <div id="settings-content"></div>
    `;

    const content = container.querySelector('#settings-content');
    if (activeTab === 'firm') await renderFirmTab(content);
    else if (activeTab === 'financial') await renderFinancialTab(content);
    else if (activeTab === 'services') await renderServicesTab(content);
    else if (activeTab === 'doccats') await renderDocCatsTab(content);
    else if (activeTab === 'templates') await renderTemplatesTab(content);
    else if (activeTab === 'notifications') await renderNotificationsTab(content);
    else if (activeTab === 'integrations') await renderIntegrationsTab(content);
    else if (activeTab === 'security') await renderSecurityTab(content);
    else if (activeTab === 'backup') await renderBackupTab(content);
  };

  const onClick = (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      activeTab = tab.dataset.tab;
      render();
    }
  };

  container.addEventListener('click', onClick);
  await render();

  return () => container.removeEventListener('click', onClick);
}

async function renderFirmTab(el) {
  const firm = (await dataService.getSetting('firm_profile')) || {};
  el.innerHTML = `
    <div class="panel">
      <div class="panel-header"><h2 class="panel-title">Firm Profile</h2></div>
      <form class="panel-body" id="firm-form">
        <div class="form-grid">
          <div class="form-field">
            <label class="form-label">Firm Name</label>
            <input class="input" name="name" value="${escapeHtml(firm.name || '')}" placeholder="e.g., Mehta &amp; Associates">
          </div>
          <div class="form-field">
            <label class="form-label">Trade / Display Name</label>
            <input class="input" name="tradeName" value="${escapeHtml(firm.tradeName || '')}">
          </div>
          <div class="form-field">
            <label class="form-label">ICAI FRN</label>
            <input class="input" name="frn" value="${escapeHtml(firm.frn || '')}">
          </div>
          <div class="form-field">
            <label class="form-label">Membership No.</label>
            <input class="input" name="membershipNo" value="${escapeHtml(firm.membershipNo || '')}">
          </div>
          <div class="form-field">
            <label class="form-label">PAN</label>
            <input class="input mono" name="pan" value="${escapeHtml(firm.pan || '')}" maxlength="10">
          </div>
          <div class="form-field">
            <label class="form-label">GSTIN</label>
            <input class="input mono" name="gstin" value="${escapeHtml(firm.gstin || '')}" maxlength="15">
          </div>
          <div class="form-field">
            <label class="form-label">Phone</label>
            <input class="input" name="phone" value="${escapeHtml(firm.phone || '')}">
          </div>
          <div class="form-field">
            <label class="form-label">Email</label>
            <input class="input" type="email" name="email" value="${escapeHtml(firm.email || '')}">
          </div>
          <div class="form-field full">
            <label class="form-label">Office Address</label>
            <textarea class="textarea" name="address">${escapeHtml(firm.address || '')}</textarea>
          </div>
          <div class="form-field">
            <label class="form-label">City</label>
            <input class="input" name="city" value="${escapeHtml(firm.city || '')}">
          </div>
          <div class="form-field">
            <label class="form-label">State</label>
            <select class="select" name="state">${selectOptionsHtml(INDIAN_STATES, firm.state || '', 'Select State')}</select>
          </div>
          <div class="form-field">
            <label class="form-label">PIN Code</label>
            <input class="input" name="pin" value="${escapeHtml(firm.pin || '')}" maxlength="6">
          </div>
          <div class="form-field">
            <label class="form-label">Website</label>
            <input class="input" name="website" value="${escapeHtml(firm.website || '')}">
          </div>
          <div class="form-field">
            <label class="form-label">UPI ID (for Invoices)</label>
            <input class="input" name="upiId" value="${escapeHtml(firm.upiId || '')}">
          </div>
          <div class="form-field">
            <label class="form-label">Firm Logo (max 500 KB)</label>
            <input class="input" type="file" id="firm-logo-input" accept="image/*" style="padding-top:4px;">
            ${firm.logoDataUrl ? `<div class="mt-3 flex items-center gap-2"><img src="${firm.logoDataUrl}" alt="Firm Logo" style="max-height:38px;border:1px solid var(--border-color);padding:2px;"><button type="button" class="btn btn-sm btn-danger" id="remove-logo-btn">Remove</button></div>` : ''}
          </div>
          <div class="form-field full">
            <label class="form-label">Bank Account Details (printed on invoices)</label>
            <textarea class="textarea" name="bankDetails" placeholder="Bank Name, Branch, A/C No., IFSC">${escapeHtml(firm.bankDetails || '')}</textarea>
          </div>
        </div>
        <div class="mt-3 flex gap-2">
          <button type="submit" class="btn btn-primary">Save Firm Profile</button>
        </div>
      </form>
    </div>
  `;

  let pendingLogo = firm.logoDataUrl || '';
  el.querySelector('#firm-logo-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500 * 1024) {
      showToast('Logo image must be under 500 KB.', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { pendingLogo = reader.result; };
    reader.readAsDataURL(file);
  });

  el.querySelector('#remove-logo-btn')?.addEventListener('click', async () => {
    pendingLogo = '';
    await dataService.saveSetting('firm_profile', { logoDataUrl: '' });
    showToast('Logo removed.', 'success');
    renderFirmTab(el);
  });

  el.querySelector('#firm-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = Object.fromEntries(fd.entries());
    data.pan = (data.pan || '').toUpperCase().trim();
    data.gstin = (data.gstin || '').toUpperCase().trim();
    data.logoDataUrl = pendingLogo;
    await dataService.saveSetting('firm_profile', data);
    showToast('Firm profile saved.', 'success');
    renderFirmTab(el);
  });
}

async function renderFinancialTab(el) {
  const fy = (await dataService.getSetting('financial_year')) || {};
  el.innerHTML = `
    <div class="panel">
      <div class="panel-header"><h2 class="panel-title">Financial Year &amp; Document Numbering</h2></div>
      <form class="panel-body" id="fy-form">
        <div class="form-grid">
          <div class="form-field">
            <label class="form-label">Current Financial Year (Apr–Mar)</label>
            <input class="input" name="currentFY" value="${escapeHtml(fy.currentFY || getIndianFinancialYear())}" placeholder="2026-27">
          </div>
          <div class="form-field">
            <label class="form-label">FY Start Month</label>
            <select class="select" name="startMonth">
              <option value="4" ${(fy.startMonth || 4) === 4 ? 'selected' : ''}>April (Indian FY)</option>
              <option value="1" ${fy.startMonth === 1 ? 'selected' : ''}>January</option>
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Invoice Prefix</label>
            <input class="input mono" name="invoicePrefix" value="${escapeHtml(fy.invoicePrefix ?? 'INV/')}">
          </div>
          <div class="form-field">
            <label class="form-label">Next Invoice Sequence</label>
            <input class="input mono" type="number" min="1" name="invoiceNextSeq" value="${fy.invoiceNextSeq || 1}">
          </div>
          <div class="form-field">
            <label class="form-label">Sequence Padding Digits</label>
            <input class="input mono" type="number" min="1" max="8" name="invoicePadding" value="${fy.invoicePadding || 4}">
          </div>
          <div class="form-field">
            <label class="form-label">Receipt Prefix</label>
            <input class="input mono" name="receiptPrefix" value="${escapeHtml(fy.receiptPrefix ?? 'RCP/')}">
          </div>
          <div class="form-field">
            <label class="form-label">Next Receipt Sequence</label>
            <input class="input mono" type="number" min="1" name="receiptNextSeq" value="${fy.receiptNextSeq || 1}">
          </div>
        </div>
        <div class="mt-3">
          <button type="submit" class="btn btn-primary">Save Settings</button>
        </div>
      </form>
    </div>
  `;

  el.querySelector('#fy-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await dataService.saveSetting('financial_year', {
      currentFY: fd.get('currentFY').trim(),
      startMonth: Number(fd.get('startMonth')),
      invoicePrefix: fd.get('invoicePrefix'),
      invoiceNextSeq: Math.max(1, Number(fd.get('invoiceNextSeq')) || 1),
      invoicePadding: Math.min(8, Math.max(1, Number(fd.get('invoicePadding')) || 4)),
      receiptPrefix: fd.get('receiptPrefix'),
      receiptNextSeq: Math.max(1, Number(fd.get('receiptNextSeq')) || 1),
    });
    showToast('Financial year and numbering saved.', 'success');
  });
}

async function renderServicesTab(el) {
  const cat = (await dataService.getSetting('service_catalogue')) || { items: [] };
  const items = cat.items || [];

  el.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Service Catalogue</h2>
        <button type="button" class="btn btn-primary btn-sm" id="add-service-btn">Add Service</button>
      </div>
      <div class="table-wrap">
        ${items.length === 0
          ? '<div class="empty-state"><div class="empty-state-title">No services configured yet.</div></div>'
          : `<table class="data-table">
              <thead><tr><th>Code</th><th>Service Name</th><th>Category</th><th>SAC</th><th class="num">Default Fee (INR)</th><th class="num">GST %</th><th class="actions-cell">Actions</th></tr></thead>
              <tbody>
                ${items.map((s) => `
                  <tr>
                    <td class="mono">${escapeHtml(s.code || '—')}</td>
                    <td>${escapeHtml(s.name)}</td>
                    <td>${escapeHtml(s.category || '—')}</td>
                    <td class="mono">${escapeHtml(s.sacCode || '—')}</td>
                    <td class="num">${Number(s.defaultFee || 0).toFixed(2)}</td>
                    <td class="num">${Number(s.taxRate || 0)}%</td>
                    <td class="actions-cell">
                      <button type="button" class="btn btn-sm" data-edit-svc="${s.id}">Edit</button>
                      <button type="button" class="btn btn-sm btn-danger" data-del-svc="${s.id}">Delete</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>`}
      </div>
    </div>
  `;

  const openSvcModal = (existing = null) => {
    const close = openModal({
      title: existing ? 'Edit Service' : 'Add Service',
      bodyHtml: `
        <form id="svc-form" class="form-grid">
          <div class="form-field"><label class="form-label">Service Code</label><input class="input mono" name="code" value="${escapeHtml(existing?.code || '')}" placeholder="GST-01"></div>
          <div class="form-field"><label class="form-label">Category</label><input class="input" name="category" value="${escapeHtml(existing?.category || '')}" placeholder="GST / ITR / Audit / ROC"></div>
          <div class="form-field full"><label class="form-label">Service Name <span class="req">*</span></label><input class="input" name="name" required value="${escapeHtml(existing?.name || '')}"></div>
          <div class="form-field"><label class="form-label">SAC Code</label><input class="input mono" name="sacCode" value="${escapeHtml(existing?.sacCode || '998221')}"></div>
          <div class="form-field"><label class="form-label">Default Fee (INR)</label><input class="input num" type="number" step="0.01" min="0" name="defaultFee" value="${existing?.defaultFee ?? 0}"></div>
          <div class="form-field"><label class="form-label">Tax Rate (%)</label><input class="input num" type="number" step="0.01" min="0" max="100" name="taxRate" value="${existing?.taxRate ?? 18}"></div>
        </form>
      `,
      footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save</button>`,
      onMount: (modal, close) => {
        modal.querySelector('[data-cancel]').addEventListener('click', close);
        modal.querySelector('[data-save]').addEventListener('click', async () => {
          const fd = new FormData(modal.querySelector('#svc-form'));
          const name = String(fd.get('name') || '').trim();
          if (!name) return showToast('Service name is required.', 'error');
          const next = [...items];
          const record = {
            id: existing?.id || generateId(),
            code: String(fd.get('code') || '').trim(),
            name,
            category: String(fd.get('category') || '').trim(),
            sacCode: String(fd.get('sacCode') || '').trim(),
            defaultFee: Number(fd.get('defaultFee')) || 0,
            taxRate: Number(fd.get('taxRate')) || 0,
            active: true,
          };
          if (existing) {
            const idx = next.findIndex((i) => i.id === existing.id);
            if (idx >= 0) next[idx] = record;
          } else {
            next.push(record);
          }
          await dataService.saveSetting('service_catalogue', { items: next });
          close();
          showToast('Service catalogue updated.', 'success');
          renderServicesTab(el);
        });
      },
    });
  };

  el.querySelector('#add-service-btn')?.addEventListener('click', () => openSvcModal(null));
  el.querySelectorAll('[data-edit-svc]').forEach((btn) => {
    btn.addEventListener('click', () => openSvcModal(items.find((i) => i.id === btn.dataset.editSvc)));
  });
  el.querySelectorAll('[data-del-svc]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!(await confirmDialog({ message: 'Remove this service from catalogue?', danger: true, confirmLabel: 'Remove' }))) return;
      await dataService.saveSetting('service_catalogue', { items: items.filter((i) => i.id !== btn.dataset.delSvc) });
      renderServicesTab(el);
    });
  });
}

async function renderDocCatsTab(el) {
  const rec = (await dataService.getSetting('document_categories')) || { items: [] };
  el.innerHTML = `
    <div class="panel">
      <div class="panel-header"><h2 class="panel-title">Document Categories</h2></div>
      <form class="panel-body" id="doccats-form">
        <div class="form-field">
          <label class="form-label">One category per line</label>
          <textarea class="textarea" name="cats" style="min-height:180px;">${escapeHtml((rec.items || []).join('\n'))}</textarea>
        </div>
        <div class="mt-3"><button type="submit" class="btn btn-primary">Save Categories</button></div>
      </form>
    </div>
  `;
  el.querySelector('#doccats-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const lines = String(new FormData(e.target).get('cats') || '').split('\n').map((s) => s.trim()).filter(Boolean);
    await dataService.saveSetting('document_categories', { items: [...new Set(lines)] });
    showToast('Document categories saved.', 'success');
  });
}

async function renderTemplatesTab(el) {
  const rec = (await dataService.getSetting('message_templates')) || { items: [] };
  const items = rec.items || [];

  el.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Message Templates</h2>
        <button type="button" class="btn btn-primary btn-sm" id="add-tpl-btn">Add Template</button>
      </div>
      <div class="table-wrap">
        ${items.length === 0
          ? '<div class="empty-state"><div class="empty-state-title">No message templates saved yet.</div></div>'
          : `<table class="data-table">
              <thead><tr><th>Name</th><th>Channel</th><th>Subject</th><th class="actions-cell">Actions</th></tr></thead>
              <tbody>
                ${items.map((t) => `
                  <tr>
                    <td>${escapeHtml(t.name)}</td>
                    <td>${escapeHtml(t.channel)}</td>
                    <td>${escapeHtml(t.subject || '—')}</td>
                    <td class="actions-cell">
                      <button type="button" class="btn btn-sm" data-edit-tpl="${t.id}">Edit</button>
                      <button type="button" class="btn btn-sm btn-danger" data-del-tpl="${t.id}">Delete</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>`}
      </div>
    </div>
  `;

  const openTplModal = (existing = null) => {
    const close = openModal({
      title: existing ? 'Edit Template' : 'Add Message Template',
      bodyHtml: `
        <form id="tpl-form" class="form-grid">
          <div class="form-field"><label class="form-label">Name <span class="req">*</span></label><input class="input" name="name" required value="${escapeHtml(existing?.name || '')}"></div>
          <div class="form-field"><label class="form-label">Channel</label>
            <select class="select" name="channel">${selectOptionsHtml(['whatsapp', 'email', 'call', 'follow_up'], existing?.channel || 'whatsapp', null)}</select>
          </div>
          <div class="form-field full"><label class="form-label">Subject</label><input class="input" name="subject" value="${escapeHtml(existing?.subject || '')}"></div>
          <div class="form-field full"><label class="form-label">Body</label><textarea class="textarea" name="body" style="min-height:110px;">${escapeHtml(existing?.body || '')}</textarea></div>
        </form>
      `,
      footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save</button>`,
      onMount: (modal, close) => {
        modal.querySelector('[data-cancel]').addEventListener('click', close);
        modal.querySelector('[data-save]').addEventListener('click', async () => {
          const fd = new FormData(modal.querySelector('#tpl-form'));
          const name = String(fd.get('name') || '').trim();
          if (!name) return showToast('Template name is required.', 'error');
          const next = [...items];
          const record = {
            id: existing?.id || generateId(),
            name,
            channel: fd.get('channel'),
            subject: String(fd.get('subject') || '').trim(),
            body: String(fd.get('body') || '').trim(),
            active: true,
          };
          if (existing) {
            const idx = next.findIndex((i) => i.id === existing.id);
            if (idx >= 0) next[idx] = record;
          } else next.push(record);
          await dataService.saveSetting('message_templates', { items: next });
          close();
          showToast('Template saved.', 'success');
          renderTemplatesTab(el);
        });
      },
    });
  };

  el.querySelector('#add-tpl-btn')?.addEventListener('click', () => openTplModal(null));
  el.querySelectorAll('[data-edit-tpl]').forEach((b) => b.addEventListener('click', () => openTplModal(items.find((i) => i.id === b.dataset.editTpl))));
  el.querySelectorAll('[data-del-tpl]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog({ message: 'Delete this template?', danger: true, confirmLabel: 'Delete' }))) return;
    await dataService.saveSetting('message_templates', { items: items.filter((i) => i.id !== b.dataset.delTpl) });
    renderTemplatesTab(el);
  }));
}

async function renderNotificationsTab(el) {
  const prefs = (await dataService.getSetting('notification_prefs')) || {};
  const supported = 'Notification' in window;
  const permission = supported ? Notification.permission : 'unsupported';

  el.innerHTML = `
    <div class="panel">
      <div class="panel-header"><h2 class="panel-title">Notification Preferences</h2></div>
      <form class="panel-body" id="notif-form">
        <div class="form-grid">
          <div class="form-field">
            <label class="form-label">Browser Notification Status</label>
            <div><strong>${escapeHtml(permission)}</strong></div>
            ${supported && permission !== 'granted' ? '<button type="button" class="btn btn-sm mt-3" id="req-notif-perm">Request Permission</button>' : ''}
          </div>
          <div class="form-field">
            <label class="form-label">Compliance Deadline Lead Days</label>
            <input class="input" type="number" min="1" max="60" name="deadlineLeadDays" value="${prefs.deadlineLeadDays ?? 7}">
          </div>
          <div class="form-field">
            <label class="form-label">Payment Due Lead Days</label>
            <input class="input" type="number" min="1" max="60" name="paymentDueLeadDays" value="${prefs.paymentDueLeadDays ?? 5}">
          </div>
          <div class="form-field">
            <label class="form-label"><input type="checkbox" name="overdueAlerts" ${prefs.overdueAlerts !== false ? 'checked' : ''}> Show overdue alerts in topbar</label>
            <label class="form-label mt-3"><input type="checkbox" name="browserEnabled" ${prefs.browserEnabled ? 'checked' : ''}> Enable browser notifications (when permitted)</label>
          </div>
        </div>
        <div class="mt-3"><button type="submit" class="btn btn-primary">Save Preferences</button></div>
      </form>
    </div>
  `;

  el.querySelector('#req-notif-perm')?.addEventListener('click', async () => {
    const res = await Notification.requestPermission();
    showToast(`Notification permission: ${res}`, res === 'granted' ? 'success' : 'warning');
    renderNotificationsTab(el);
  });

  el.querySelector('#notif-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await dataService.saveSetting('notification_prefs', {
      overdueAlerts: fd.get('overdueAlerts') === 'on',
      browserEnabled: fd.get('browserEnabled') === 'on',
      deadlineLeadDays: Number(fd.get('deadlineLeadDays')) || 7,
      paymentDueLeadDays: Number(fd.get('paymentDueLeadDays')) || 5,
    });
    showToast('Notification preferences saved.', 'success');
  });
}

async function renderIntegrationsTab(el) {
  const integrations = await listIntegrations();
  el.innerHTML = `
    <div class="alert alert-info">
      All integrations are disabled by default. Private API keys must never be placed in browser JavaScript. Configure a secure user-hosted backend proxy URL if enabling any integration. Manual mode works independently.
    </div>
    <div class="grid-2">
      ${integrations.map((it) => `
        <div class="panel">
          <div class="panel-header">
            <h3 class="panel-title">${escapeHtml(it.name)}</h3>
            <span class="pill ${it.connectionStatus === 'connected' ? 'pill-success' : it.connectionStatus === 'error' ? 'pill-danger' : 'pill-neutral'}">${escapeHtml(it.connectionStatus)}</span>
          </div>
          <div class="panel-body">
            <div style="font-size:12px;color:var(--text-secondary);margin-bottom:10px;">${escapeHtml(it.description)}</div>
            <div class="flex justify-between items-center mb-3" style="font-size:11.5px;">
              <span>Config: <strong>${escapeHtml(it.configStatus)}</strong></span>
              <span>Backend proxy required</span>
            </div>
            <div class="form-field mb-3">
              <label class="form-label">Backend Proxy Endpoint URL</label>
              <input class="input mono" data-proxy-url="${it.id}" value="${escapeHtml(it.proxyEndpoint || '')}" placeholder="https://your-backend.example/api/${it.id}">
            </div>
            ${it.lastError ? `<div class="form-error mb-3">${escapeHtml(it.lastError)}</div>` : ''}
            ${it.lastCheckedAt ? `<div class="form-hint mb-3">Last checked: ${escapeHtml(formatDateTimeIN(it.lastCheckedAt))}</div>` : ''}
            <div class="flex justify-between items-center">
              <label class="form-label"><input type="checkbox" data-int-toggle="${it.id}" ${it.enabled ? 'checked' : ''}> Enabled</label>
              <div class="flex gap-2">
                <button type="button" class="btn btn-sm" data-int-save="${it.id}">Save</button>
                <button type="button" class="btn btn-sm" data-int-test="${it.id}">Test Connection</button>
              </div>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
  `;

  el.querySelectorAll('[data-int-save]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.intSave;
      const url = el.querySelector(`[data-proxy-url="${id}"]`).value.trim();
      const enabled = el.querySelector(`[data-int-toggle="${id}"]`).checked;
      await updateIntegration(id, { proxyEndpoint: url, enabled });
      showToast('Integration settings saved.', 'success');
      renderIntegrationsTab(el);
    });
  });

  el.querySelectorAll('[data-int-test]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.intTest;
      const url = el.querySelector(`[data-proxy-url="${id}"]`).value.trim();
      const enabled = el.querySelector(`[data-int-toggle="${id}"]`).checked;
      await updateIntegration(id, { proxyEndpoint: url, enabled });
      const res = await testIntegrationConnection(id);
      showToast(res.message, res.ok ? 'success' : 'warning');
      renderIntegrationsTab(el);
    });
  });
}

async function renderSecurityTab(el) {
  const sec = (await dataService.getSetting('app_security')) || {};
  const enabled = Boolean(sec.pinEnabled);

  el.innerHTML = `
    <div class="alert alert-info">
      Local 4-digit PIN protects screen access on a shared browser using a salted SHA-256 hash. It does not encrypt IndexedDB against DevTools inspection.
    </div>
    <div class="panel">
      <div class="panel-header">
        <h2 class="panel-title">App PIN Lock</h2>
        <span class="pill ${enabled ? 'pill-success' : 'pill-neutral'}">${enabled ? 'Enabled' : 'Disabled'}</span>
      </div>
      <form class="panel-body" id="security-pin-form" novalidate style="max-width:440px;">
        ${enabled ? `
          <div class="form-field mb-3">
            <label class="form-label">Current 4-Digit PIN <span class="req">*</span></label>
            <input class="input mono" type="password" inputmode="numeric" maxlength="4" name="currentPin" placeholder="____">
          </div>
        ` : ''}
        <div class="form-grid mb-3">
          <div class="form-field">
            <label class="form-label">${enabled ? 'New' : 'Set'} 4-Digit PIN</label>
            <input class="input mono" type="password" inputmode="numeric" maxlength="4" name="newPin" placeholder="____">
          </div>
          <div class="form-field">
            <label class="form-label">Confirm PIN</label>
            <input class="input mono" type="password" inputmode="numeric" maxlength="4" name="confirmPin" placeholder="____">
          </div>
        </div>
        <div class="flex gap-2" style="flex-wrap:wrap;">
          <button type="submit" class="btn btn-primary">${enabled ? 'Update PIN' : 'Enable PIN Lock'}</button>
          ${enabled ? '<button type="button" class="btn btn-danger" id="disable-pin-btn">Disable PIN</button>' : ''}
          <button type="button" class="btn" id="rerun-startup-btn">Run Startup Setup Again</button>
        </div>
      </form>
    </div>
  `;

  el.querySelector('#security-pin-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const currentPin = String(fd.get('currentPin') || '').trim();
    const newPin = String(fd.get('newPin') || '').trim();
    const confirmPin = String(fd.get('confirmPin') || '').trim();

    if (enabled && !(await verifyPin(currentPin, sec.pinSalt, sec.pinHash))) {
      return showToast('Current PIN is incorrect.', 'error');
    }
    if (!isValidPin(newPin)) return showToast('PIN must be exactly 4 digits.', 'error');
    if (newPin !== confirmPin) return showToast('New PIN and confirmation do not match.', 'error');

    const salt = generateSalt();
    const hash = await hashPin(newPin, salt);
    await dataService.saveSetting('app_security', {
      pinEnabled: true,
      pinSalt: salt,
      pinHash: hash,
    });
    showToast(enabled ? 'PIN updated.' : '4-digit PIN lock enabled.', 'success');
    renderSecurityTab(el);
  });

  el.querySelector('#disable-pin-btn')?.addEventListener('click', async () => {
    const currentPin = String(el.querySelector('[name="currentPin"]')?.value || '').trim();
    if (!(await verifyPin(currentPin, sec.pinSalt, sec.pinHash))) {
      return showToast('Enter your current PIN to disable PIN lock.', 'error');
    }
    if (!(await confirmDialog({ title: 'Disable PIN Lock', message: 'Remove the 4-digit PIN lock from this browser?', confirmLabel: 'Disable', danger: true }))) return;
    await dataService.saveSetting('app_security', { pinEnabled: false, pinSalt: '', pinHash: '' });
    showToast('PIN lock disabled.', 'success');
    renderSecurityTab(el);
  });

  el.querySelector('#rerun-startup-btn')?.addEventListener('click', async () => {
    await dataService.saveSetting('app_security', { onboardingCompleted: false });
    window.location.reload();
  });
}

async function renderBackupTab(el) {
  const [estimate, stats, limits] = await Promise.all([
    getStorageEstimate(),
    dataService.getStats(),
    dataService.getSetting('storage_limits'),
  ]);

  el.innerHTML = `
    <div class="alert alert-warning">
      Local browser data (IndexedDB) is stored only on this device and browser origin. Clearing site data or changing devices will remove records unless you export a backup JSON. No cloud backup is active.
    </div>
    <div class="grid-2">
      <div class="panel">
        <div class="panel-header"><h2 class="panel-title">Storage Usage</h2></div>
        <div class="panel-body">
          ${estimate.supported ? `
            <div class="flex justify-between mb-3" style="font-size:12px;">
              <span>Used: <strong>${formatBytes(estimate.usage)}</strong></span>
              <span>Quota: <strong>${formatBytes(estimate.quota)}</strong> (${estimate.percent}%)</span>
            </div>
            <div class="progress-track mb-3">
              <div class="progress-fill ${estimate.percent >= 90 ? 'danger' : estimate.percent >= (limits?.warnThresholdPercent || 75) ? 'warning' : ''}" style="width:${Math.max(1, estimate.percent)}%"></div>
            </div>
          ` : '<div class="text-muted mb-3">Storage estimate not supported in this browser.</div>'}
          <form id="storage-limits-form" class="form-grid mb-3">
            <div class="form-field">
              <label class="form-label">Max Upload Size (MB)</label>
              <input class="input" type="number" min="1" max="50" name="maxFileSizeMB" value="${limits?.maxFileSizeMB || 5}">
            </div>
            <div class="form-field">
              <label class="form-label">Warning Threshold (%)</label>
              <input class="input" type="number" min="10" max="99" name="warnThresholdPercent" value="${limits?.warnThresholdPercent || 75}">
            </div>
            <div class="form-field full flex gap-2">
              <button type="submit" class="btn btn-sm btn-primary">Save Limits</button>
              <button type="button" class="btn btn-sm" id="persist-storage-btn">Request Persistent Storage</button>
            </div>
          </form>
          <div style="font-size:11.5px;color:var(--text-secondary);">
            <strong>Record Counts:</strong>
            <div class="form-grid mt-3" style="gap:4px;">
              ${Object.entries(stats).map(([k, v]) => `<div>${escapeHtml(k)}: <strong class="mono">${v}</strong></div>`).join('')}
            </div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header"><h2 class="panel-title">Backup, Restore &amp; Export</h2></div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:10px;">
          <div class="flex gap-2" style="flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="export-json-btn">Export JSON Backup</button>
            <button type="button" class="btn" id="export-json-blobs-btn">Export JSON + Documents</button>
          </div>
          <div class="flex gap-2" style="flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" id="export-clients-csv">Export Clients CSV</button>
            <button type="button" class="btn btn-sm" id="export-invoices-csv">Export Invoices CSV</button>
            <button type="button" class="btn btn-sm" id="export-compliance-csv">Export Compliance CSV</button>
          </div>
          <hr style="border:0;border-top:1px solid var(--border-color);width:100%;">
          <div class="form-field">
            <label class="form-label">Restore from JSON Backup</label>
            <select class="select mb-3" id="restore-mode-select">
              <option value="replace">Replace all existing data</option>
              <option value="merge">Merge (skip duplicate IDs)</option>
            </select>
            <input class="input" type="file" id="restore-file-input" accept=".json,application/json" style="padding-top:4px;">
          </div>
          <button type="button" class="btn btn-danger" id="restore-btn">Validate &amp; Restore Backup</button>
        </div>
      </div>
    </div>
  `;

  el.querySelector('#storage-limits-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await dataService.saveSetting('storage_limits', {
      maxFileSizeMB: Math.min(50, Math.max(1, Number(fd.get('maxFileSizeMB')) || 5)),
      warnThresholdPercent: Math.min(99, Math.max(10, Number(fd.get('warnThresholdPercent')) || 75)),
    });
    showToast('Storage limits saved.', 'success');
  });

  el.querySelector('#persist-storage-btn')?.addEventListener('click', async () => {
    const ok = await requestPersistentStorage();
    showToast(ok ? 'Persistent storage granted.' : 'Browser declined persistent storage request.', ok ? 'success' : 'warning');
  });

  el.querySelector('#export-json-btn')?.addEventListener('click', async () => {
    const payload = await dataService.buildBackupPayload({ includeDocumentBlobs: false });
    downloadText(JSON.stringify(payload, null, 2), `G_CA_ERP_Backup_${todayIST()}.json`, 'application/json');
    await dataService.logActivity({ entityType: 'backup', action: 'exported', description: 'Exported JSON backup (metadata)' });
    showToast('JSON backup exported.', 'success');
  });

  el.querySelector('#export-json-blobs-btn')?.addEventListener('click', async () => {
    const payload = await dataService.buildBackupPayload({ includeDocumentBlobs: true });
    downloadText(JSON.stringify(payload, null, 2), `G_CA_ERP_FullBackup_${todayIST()}.json`, 'application/json');
    await dataService.logActivity({ entityType: 'backup', action: 'exported', description: 'Exported full JSON backup with document files' });
    showToast('Full backup exported.', 'success');
  });

  el.querySelector('#export-clients-csv')?.addEventListener('click', async () => {
    const rows = await dataService.getAll(STORES.CLIENTS);
    const csv = toCsv([
      { label: 'Client Code', key: 'clientCode' },
      { label: 'Name', key: 'name' },
      { label: 'Type', key: 'type' },
      { label: 'Status', key: 'status' },
      { label: 'PAN', key: 'pan' },
      { label: 'GSTIN', key: 'gstin' },
      { label: 'TAN', key: 'tan' },
      { label: 'CIN/LLPIN', key: 'cinLlpin' },
      { label: 'Mobile', key: 'mobile' },
      { label: 'Email', key: 'email' },
      { label: 'Address', key: 'address' },
      { label: 'Services', key: 'services' },
    ], rows);
    downloadText(csv, `Clients_${todayIST()}.csv`, 'text/csv;charset=utf-8');
    showToast('Clients CSV exported.', 'success');
  });

  el.querySelector('#export-invoices-csv')?.addEventListener('click', async () => {
    const [invoices, clients] = await Promise.all([dataService.getAll(STORES.INVOICES), dataService.getAll(STORES.CLIENTS)]);
    const map = new Map(clients.map((c) => [c.id, c.name]));
    const csv = toCsv([
      { label: 'Invoice No', key: 'invoiceNumber' },
      { label: 'Client', value: (r) => map.get(r.clientId) || '' },
      { label: 'Issue Date', key: 'issueDate' },
      { label: 'Due Date', key: 'dueDate' },
      { label: 'Subtotal', key: 'subtotal' },
      { label: 'Discount', key: 'discountAmount' },
      { label: 'Tax', key: 'taxAmount' },
      { label: 'Total', key: 'totalAmount' },
      { label: 'Paid', key: 'paidAmount' },
      { label: 'Balance', key: 'balanceAmount' },
      { label: 'Status', key: 'status' },
    ], invoices);
    downloadText(csv, `Invoices_${todayIST()}.csv`, 'text/csv;charset=utf-8');
    showToast('Invoices CSV exported.', 'success');
  });

  el.querySelector('#export-compliance-csv')?.addEventListener('click', async () => {
    const [rows, clients] = await Promise.all([dataService.getAll(STORES.COMPLIANCE), dataService.getAll(STORES.CLIENTS)]);
    const map = new Map(clients.map((c) => [c.id, c.name]));
    const csv = toCsv([
      { label: 'Client', value: (r) => map.get(r.clientId) || '' },
      { label: 'Category', key: 'category' },
      { label: 'Form / Title', key: 'formOrTitle' },
      { label: 'Period', key: 'period' },
      { label: 'FY', key: 'financialYear' },
      { label: 'AY', key: 'assessmentYear' },
      { label: 'Due Date', key: 'dueDate' },
      { label: 'Status', key: 'status' },
      { label: 'Acknowledgement', key: 'filingAcknowledgement' },
    ], rows);
    downloadText(csv, `Compliance_${todayIST()}.csv`, 'text/csv;charset=utf-8');
    showToast('Compliance CSV exported.', 'success');
  });

  el.querySelector('#restore-btn')?.addEventListener('click', async () => {
    const input = el.querySelector('#restore-file-input');
    const file = input?.files?.[0];
    if (!file) return showToast('Select a JSON backup file first.', 'warning');
    const mode = el.querySelector('#restore-mode-select').value;
    try {
      const parsed = JSON.parse(await file.text());
      dataService.validateBackupPayload(parsed);
      const countSummary = Object.entries(parsed.stores)
        .filter(([, arr]) => Array.isArray(arr) && arr.length > 0)
        .map(([k, arr]) => `${k}: ${arr.length}`)
        .join(', ');
      const ok = await confirmDialog({
        title: 'Confirm Restore',
        message: mode === 'replace'
          ? `This will REPLACE all current local data with backup contents (${countSummary || 'empty'}). Continue?`
          : `This will MERGE backup records (${countSummary || 'empty'}) and skip duplicate IDs. Continue?`,
        confirmLabel: 'Restore Now',
        danger: mode === 'replace',
      });
      if (!ok) return;
      const result = await dataService.restoreBackup(parsed, mode);
      showToast(`Backup restored (${result.mode}${result.duplicatesSkipped ? `, ${result.duplicatesSkipped} duplicates skipped` : ''}).`, 'success');
      renderBackupTab(el);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  });
}
