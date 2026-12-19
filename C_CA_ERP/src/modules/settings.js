/** Settings: firm profile, numbering, lists, notifications, storage, backup and restore. */

import { html, raw } from '../core/dom.js';
import { db } from '../data/db.js';
import { STORE_NAMES } from '../data/schema.js';
import { PLANNED } from '../data/adapters/index.js';
import { STATE_OPTIONS, COMPLIANCE_CATEGORIES, stateCodeOf } from '../data/models.js';
import { getSettings, saveSettings, setSection, getCounter, setCounter, peekNumber, currentFY } from '../services/settings.js';
import { logActivity } from '../services/activity.js';
import { downloadBackup, validateBackup, restoreBackup, wipeAllData } from '../services/backup.js';
import { storageEstimate, requestPersistence, documentsSize, removeOrphanFiles } from '../services/files.js';
import { requestBrowserPermission, browserNotificationsSupported } from '../services/notifications.js';
import { exportCSV } from '../services/csv.js';
import { renderFields, collect, showErrors } from '../ui/form.js';
import { openModal, confirmDialog, promptDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, btn, tabs, card, dl } from '../ui/components.js';
import { fmtBytes, fmtDateTime, pickFile, readFileAsText, readFileAsDataURL, today, MONTH_NAMES } from '../core/utils.js';
import { ValidationError, AppError } from '../core/errors.js';
import { navigate } from '../core/router.js';
import { hasPin, removePin, securitySettings, cryptoAvailable } from '../services/security.js';
import { openPinSetup, confirmWithPin } from '../ui/lock.js';

const FIRM_FIELDS = [
  { type: 'section', label: 'Firm' },
  { name: 'name', label: 'Firm name', type: 'text', required: true },
  { name: 'legalName', label: 'Legal name', type: 'text' },
  { name: 'registrationNo', label: 'Firm registration number (ICAI FRN)', type: 'text' },
  { name: 'pan', label: 'PAN', type: 'text', pattern: 'pan', upper: true },
  { name: 'gstin', label: 'GSTIN', type: 'text', pattern: 'gstin', upper: true, hint: 'Leave blank if not registered; invoices then default to no GST' },
  { name: 'signatory', label: 'Authorised signatory', type: 'text' },
  { type: 'section', label: 'Contact' },
  { name: 'address', label: 'Address', type: 'textarea', full: true, rows: 2 },
  { name: 'city', label: 'City', type: 'text' },
  { name: 'state', label: 'State', type: 'select', options: STATE_OPTIONS, placeholder: 'Select state' },
  { name: 'pincode', label: 'PIN code', type: 'text', pattern: 'pincode' },
  { name: 'phone', label: 'Phone', type: 'text', pattern: 'phone' },
  { name: 'email', label: 'Email', type: 'email', lower: true },
  { name: 'website', label: 'Website', type: 'text', pattern: 'url' },
  { type: 'section', label: 'Bank details for invoices' },
  { name: 'bankName', label: 'Bank name', type: 'text' },
  { name: 'bankBranch', label: 'Branch', type: 'text' },
  { name: 'bankAccount', label: 'Account number', type: 'text' },
  { name: 'bankIfsc', label: 'IFSC', type: 'text', pattern: 'ifsc', upper: true },
  { name: 'upiId', label: 'UPI ID', type: 'text', pattern: 'upi' },
];

const NUMBERING_FIELDS = [
  { type: 'section', label: 'Financial year' },
  { name: 'fyStart', label: 'Financial year starts in', type: 'select', options: MONTH_NAMES.map((m, i) => ({ value: i + 1, label: m })) },
  { type: 'section', label: 'Invoices' },
  { name: 'invPrefix', label: 'Invoice prefix', type: 'text', required: true, maxLength: 12 },
  { name: 'invFormat', label: 'Invoice number format', type: 'text', required: true, hint: 'Tokens: {PREFIX}, {FY}, {SEQ}. GST invoice numbers must not exceed 16 characters.', validate: (v) => (!v.includes('{SEQ}') ? 'Format must include {SEQ}' : '') },
  { name: 'invPadding', label: 'Sequence digits', type: 'number', min: 1, max: 8, required: true },
  { name: 'invReset', label: 'Restart numbering each financial year', type: 'checkbox' },
  { name: 'invLast', label: 'Last invoice number used this year', type: 'number', min: 0, hint: 'Set this to continue an existing series' },
  { name: 'invDueDays', label: 'Default payment terms (days)', type: 'number', min: 0, max: 365 },
  { name: 'invTerms', label: 'Default terms', type: 'textarea', full: true, rows: 3 },
  { name: 'invNotes', label: 'Default notes', type: 'textarea', full: true, rows: 2 },
  { type: 'section', label: 'Receipts' },
  { name: 'rctPrefix', label: 'Receipt prefix', type: 'text', required: true, maxLength: 12 },
  { name: 'rctFormat', label: 'Receipt number format', type: 'text', required: true, validate: (v) => (!v.includes('{SEQ}') ? 'Format must include {SEQ}' : '') },
  { name: 'rctPadding', label: 'Sequence digits', type: 'number', min: 1, max: 8, required: true },
  { name: 'rctLast', label: 'Last receipt number used this year', type: 'number', min: 0 },
  { type: 'section', label: 'Client and employee IDs' },
  { name: 'clientPrefix', label: 'Client ID prefix', type: 'text', required: true, maxLength: 8 },
  { name: 'clientLast', label: 'Last client sequence used', type: 'number', min: 0 },
  { name: 'employeePrefix', label: 'Employee ID prefix', type: 'text', required: true, maxLength: 8 },
  { name: 'employeeLast', label: 'Last employee sequence used', type: 'number', min: 0 },
];

const LIST_DEFS = [
  { key: 'clientTypes', label: 'Client types' },
  { key: 'clientServices', label: 'Client services' },
  { key: 'leadSources', label: 'Lead sources' },
  { key: 'documentCategories', label: 'Document categories' },
  { key: 'employeeRoles', label: 'Employee roles' },
];

const NOTIFY_FIELDS = [
  { name: 'inApp', label: 'Show alert count in the top bar', type: 'checkbox' },
  { name: 'browser', label: 'Browser notifications', type: 'checkbox', hint: 'Shown only while this application is open in a browser tab, and only after you allow them.' },
  { name: 'daysBefore', label: 'Alert window (days ahead)', type: 'number', min: 0, max: 60, required: true },
  { name: 'compliance', label: 'Compliance due dates', type: 'checkbox' },
  { name: 'tasks', label: 'Task due dates', type: 'checkbox' },
  { name: 'followUps', label: 'Lead and client follow-ups', type: 'checkbox' },
  { name: 'invoices', label: 'Invoice payment due dates', type: 'checkbox' },
  { name: 'reminders', label: 'Manual reminders', type: 'checkbox' },
];

const STORAGE_FIELDS = [
  { name: 'maxFileMB', label: 'Maximum size per document (MB)', type: 'number', min: 1, max: 100, required: true },
  { name: 'warnAtPercent', label: 'Warn when storage use exceeds (%)', type: 'number', min: 10, max: 99, required: true },
  { name: 'remindAfterDays', label: 'Remind to back up after (days)', type: 'number', min: 1, max: 90, required: true },
];

const TABS = [
  { key: 'firm', label: 'Firm' }, { key: 'numbering', label: 'Financial year and numbering' }, { key: 'lists', label: 'Lists' },
  { key: 'notifications', label: 'Notifications' }, { key: 'storage', label: 'Storage' }, { key: 'data', label: 'Backup and data' },
  { key: 'security', label: 'Security' },
];

const AUTOLOCK_OPTIONS = [[0, 'Never'], [5, 'After 5 minutes'], [10, 'After 10 minutes'], [15, 'After 15 minutes'], [30, 'After 30 minutes'], [60, 'After 60 minutes']];

let restoreCandidate = null;

/* ---------- Tabs ---------- */

async function tabFirm(s) {
  const f = s.firm;
  return html`${!s.setupCompleted ? html`<div class="alert alert--info">Enter your firm details. They appear on invoices, receipts and message templates.</div>` : ''}
  <div class="grid grid--main-side">
    ${card({ title: 'Firm details', body: html`<form data-form="firm" novalidate>${renderFields(FIRM_FIELDS, f, { settings: s }, {}, { formId: 'firm' })}
      <div class="row mt-16"><span class="spacer"></span>${btn('Save firm details', 'save-firm', { primary: true })}</div></form>` })}
    ${card({ title: 'Logo', body: html`<div class="row" style="align-items:flex-start">
      <div class="logo-preview">${f.logo ? html`<img src="${f.logo}" alt="Firm logo">` : 'No logo'}</div>
      <div class="stack" style="flex:1"><p class="text-sm text-muted">PNG, JPG or SVG up to 300 KB. Shown in the sidebar and on invoices.</p>
        <div class="row">${btn('Upload logo', 'logo-upload', { sm: true })}${f.logo ? btn('Remove', 'logo-remove', { sm: true, danger: true }) : ''}</div></div>
    </div>` })}
  </div>`;
}

async function tabNumbering(s) {
  const values = {
    fyStart: s.financialYear.startMonth,
    invPrefix: s.invoice.prefix, invFormat: s.invoice.format, invPadding: s.invoice.padding, invReset: s.invoice.resetEachFY,
    invLast: await getCounter('invoice'), invDueDays: s.invoice.defaultDueDays, invTerms: s.invoice.terms, invNotes: s.invoice.notes,
    rctPrefix: s.receipt.prefix, rctFormat: s.receipt.format, rctPadding: s.receipt.padding, rctLast: await getCounter('receipt'),
    clientPrefix: s.codes.clientPrefix, clientLast: await getCounter('client'),
    employeePrefix: s.codes.employeePrefix, employeeLast: await getCounter('employee'),
  };
  const [nextInv, nextRct, nextClient] = await Promise.all([peekNumber('invoice'), peekNumber('receipt'), peekNumber('client')]);
  return html`${card({ title: 'Financial year and numbering', body: html`
    <div class="alert alert--info">Current financial year: <strong>${currentFY()}</strong>. Next numbers: invoice <strong>${nextInv}</strong>, receipt <strong>${nextRct}</strong>, client <strong>${nextClient}</strong>.</div>
    <form data-form="numbering" novalidate>${renderFields(NUMBERING_FIELDS, values, { settings: s }, {}, { formId: 'num' })}
    <div class="row mt-16"><span class="spacer"></span>${btn('Save', 'save-numbering', { primary: true })}</div></form>` })}`;
}

function tabLists(s) {
  return html`${card({ title: 'Selection lists', body: html`<p class="text-muted text-sm mb-16">One entry per line. Removing an entry does not change existing records.</p>
    <form data-form="lists"><div class="form-grid">
      ${LIST_DEFS.map((l) => html`<div class="field"><label for="list-${l.key}">${l.label}</label><textarea class="textarea" id="list-${l.key}" name="${l.key}" rows="8">${s.lists[l.key].join('\n')}</textarea></div>`)}
    </div>
    <div class="form-section-title mt-16">Compliance return and form types</div>
    <div class="form-grid mt-8">${COMPLIANCE_CATEGORIES.map((c) => html`<div class="field"><label for="ct-${c.value}">${c.label}</label><textarea class="textarea" id="ct-${c.value}" name="ct-${c.value}" rows="8">${(s.lists.complianceTypes[c.value] || []).join('\n')}</textarea></div>`)}</div>
    <div class="row mt-16"><span class="spacer"></span>${btn('Save lists', 'save-lists', { primary: true })}</div></form>` })}`;
}

function tabNotifications(s) {
  const supported = browserNotificationsSupported();
  const perm = supported ? Notification.permission : 'unsupported';
  return html`${card({ title: 'Notification preferences', body: html`
    <div class="alert alert--info">Alerts are computed from your records whenever the application is open. A browser page cannot notify you while it is closed; use the n8n integration with a server-side workflow for that.</div>
    <p class="text-sm">Browser permission: <strong>${perm === 'unsupported' ? 'not supported by this browser' : perm}</strong>
      ${perm === 'default' ? btn('Allow notifications', 'notif-permission', { sm: true }) : ''}
      ${perm === 'granted' ? btn('Send test notification', 'notif-test', { sm: true }) : ''}</p>
    <form data-form="notifications" novalidate class="mt-16">${renderFields(NOTIFY_FIELDS, s.notifications, { settings: s }, {}, { formId: 'ntf' })}
    <div class="row mt-16"><span class="spacer"></span>${btn('Save preferences', 'save-notifications', { primary: true })}</div></form>` })}`;
}

async function tabStorage(s) {
  const [est, docBytes, counts] = await Promise.all([storageEstimate(), documentsSize(), Promise.all(STORE_NAMES.map(async (n) => [n, await db.count(n)]))]);
  const pct = est.quota ? (est.usage / est.quota) * 100 : null;
  return html`<div class="grid grid--2">
    ${card({ title: 'Browser storage', body: html`${dl([
      ['Storage engine', db.adapterName],
      ['Used', est.usage !== null ? `${fmtBytes(est.usage)}${pct !== null ? ` (${pct.toFixed(1)}% of ${fmtBytes(est.quota)})` : ''}` : 'Not reported by this browser'],
      ['Documents', fmtBytes(docBytes)],
      ['Persistent', est.persisted === null ? 'Unknown' : est.persisted ? 'Yes, the browser will not evict this data automatically' : 'No, the browser may clear data under storage pressure'],
    ])}
      ${pct !== null ? html`<div class="progress mt-16"><div class="progress__bar${pct >= s.documents.warnAtPercent ? ' progress__bar--danger' : ''}" style="width:${Math.min(100, pct).toFixed(1)}%"></div></div>` : ''}
      <div class="row mt-16">${est.persisted === false ? btn('Request persistent storage', 'storage-persist', { sm: true }) : ''}${btn('Remove orphaned files', 'storage-orphans', { sm: true })}</div>
      <div class="alert alert--warning mt-16">Data is stored only in this browser profile on this device. Clearing browsing data, uninstalling the browser or switching devices loses it unless you have a backup.</div>` })}
    ${card({ title: 'Limits', body: html`<form data-form="storage" novalidate>${renderFields(STORAGE_FIELDS, { ...s.documents, remindAfterDays: s.backup.remindAfterDays }, { settings: s }, {}, { formId: 'stg' })}
      <div class="row mt-16"><span class="spacer"></span>${btn('Save limits', 'save-storage', { primary: true })}</div></form>` })}
    ${card({ title: 'Records', flush: true, body: html`<div class="table-wrap"><table class="table table--compact"><thead><tr><th>Store</th><th class="num">Records</th></tr></thead><tbody>
      ${counts.map(([n, c]) => html`<tr><td>${n}</td><td class="num">${c}</td></tr>`)}</tbody></table></div>` })}
    ${card({ title: 'Other storage engines', body: html`<p class="text-sm">The data layer is built on a storage adapter contract. These adapters are planned; see docs/STORAGE_ADAPTERS.md and docs/PHASES.md.</p>
      <ul class="history">${PLANNED.map((p) => html`<li>${p.label} <span class="text-muted">(${p.phase}, ${p.file})</span></li>`)}</ul>
      <p class="text-sm text-muted mt-8">To move data between engines, export a backup here and restore it after switching.</p>` })}
  </div>`;
}

function tabData(s) {
  return html`<div class="alert alert--warning">This application keeps data in this browser only. It does not provide cloud backup. Export backups regularly and keep them somewhere safe, such as an encrypted drive or your firm's document server.</div>
  <div class="grid grid--2">
    ${card({ title: 'Backup', body: html`<p>A backup is a single JSON file containing every record and, optionally, all uploaded documents.</p>
      <p class="text-sm text-muted">Last backup: ${s.backup.lastBackupAt ? fmtDateTime(s.backup.lastBackupAt) : 'never'}</p>
      <div class="row mt-16">${btn('Download full backup', 'backup-full', { primary: true, iconName: 'download' })}${btn('Backup without documents', 'backup-lite', { iconName: 'download' })}</div>` })}
    ${card({ title: 'Restore', body: html`<p>Restore validates the file first and shows what it contains before anything changes.</p>
      <ul class="history"><li><strong>Replace</strong>: all current data is deleted and replaced by the backup.</li><li><strong>Merge</strong>: new records are added, records that are newer in the backup are updated, duplicates are skipped. Local settings are kept.</li></ul>
      <div class="row mt-16">${btn('Choose backup file', 'restore-pick', { iconName: 'upload' })}</div>` })}
    ${card({ title: 'CSV exports', body: html`<p class="text-sm text-muted">Spreadsheet-friendly exports. Each module also exports its filtered list.</p>
      <div class="row mt-8">${['clients', 'leads', 'employees', 'compliance', 'tasks', 'invoices', 'payments', 'communications', 'documents'].map((n) => btn(n[0].toUpperCase() + n.slice(1), 'csv-store', { sm: true, attrs: `data-store="${n}"` }))}</div>` })}
    ${card({ title: 'Delete all data', body: html`<p>Permanently deletes every record, document and setting in this browser. Download a backup first.</p>
      <div class="row mt-16">${btn('Delete all data', 'wipe-all', { danger: true })}</div>` })}
  </div>`;
}

function tabSecurity() {
  const sec = securitySettings();
  const pin = hasPin();
  const mins = Number(sec.autoLockMinutes) || 0;
  return html`<div class="grid grid--2">
    ${card({ title: 'PIN lock', body: html`${dl([
      ['Status', pin ? 'On. The PIN is asked when the application opens' : 'Off'],
      ['PIN set on', pin && sec.pinSetAt ? fmtDateTime(sec.pinSetAt) : undefined],
    ])}
      ${!cryptoAvailable() ? html`<div class="alert alert--warning mt-16">PIN lock needs the application to be opened over https or http://localhost.</div>` : ''}
      <div class="row mt-16">${pin
        ? html`${btn('Change PIN', 'pin-change')}${btn('Remove PIN', 'pin-remove', { danger: true })}${btn('Lock now', 'lock-now')}`
        : btn('Set PIN', 'pin-set', { primary: true, disabled: !cryptoAvailable() })}</div>` })}
    ${card({ title: 'Automatic lock', body: html`<div class="field"><label for="sec-autolock">Lock after inactivity</label>
      <select class="select" id="sec-autolock" data-change="autolock"${raw(pin ? '' : ' disabled')}>${AUTOLOCK_OPTIONS.map(([v, l]) => html`<option value="${v}"${raw(v === mins ? ' selected' : '')}>${l}</option>`)}</select>
      <div class="field__hint">${pin ? 'Applies to this browser.' : 'Set a PIN first.'}</div></div>` })}
    ${card({ title: 'What the PIN protects', body: html`<p class="text-sm">The PIN stops someone using this computer from opening the application screens, for example on a shared office PC. It is checked in this browser and is not a substitute for a Windows user account and a locked screen.</p>
      <p class="text-sm mt-8">It does not encrypt the stored data. A person with access to this browser profile and its developer tools can still read the database, and backup files are readable by anyone who has them. Keep backups on an encrypted drive.</p>
      <p class="text-sm mt-8">If the PIN and the recovery code are both lost, the application on this device cannot be unlocked. Restore your latest backup in a new browser profile.</p>` })}
  </div>`;
}

async function render(route) {
  const tab = TABS.some((t) => t.key === route.segments[0]) ? route.segments[0] : 'firm';
  const s = getSettings();
  const body = tab === 'numbering' ? await tabNumbering(s)
    : tab === 'lists' ? tabLists(s)
      : tab === 'notifications' ? tabNotifications(s)
        : tab === 'storage' ? await tabStorage(s)
          : tab === 'data' ? tabData(s)
            : tab === 'security' ? tabSecurity()
            : await tabFirm(s);
  return html`${pageHeader({ title: 'Settings', subtitle: s.firm.name || 'Firm details not set' })}${tabs(TABS, tab, { hrefBase: '#/settings/' })}${body}`;
}

/* ---------- Actions ---------- */

function formValues(name, fields) {
  const form = document.querySelector(`form[data-form="${name}"]`);
  try {
    return collect(form, fields);
  } catch (err) {
    if (err instanceof ValidationError) { showErrors(form, err.errors); toast(err.message, 'error'); return null; }
    throw err;
  }
}

async function generateCSV(store) {
  const [rows, clients, employees] = await Promise.all([db.list(store), db.list('clients'), db.list('employees')]);
  if (!rows.length) { toast('Nothing to export', 'warning'); return; }
  const cname = new Map(clients.map((c) => [c.id, c.name]));
  const ename = new Map(employees.map((e) => [e.id, e.name]));
  const skip = new Set(['items', 'history', 'ocrText', 'blob']);
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => !skip.has(k));
  const cols = keys.map((k) => {
    if (k === 'clientId') return { key: k, label: 'Client', get: (r) => cname.get(r.clientId) || '' };
    if (['assignedTo', 'reviewerId', 'employeeId'].includes(k)) return { key: k, label: k, get: (r) => ename.get(r[k]) || '' };
    return { key: k, label: k };
  });
  if (store === 'invoices') cols.push({ key: 'items', label: 'Line items', get: (r) => (r.items || []).map((i) => `${i.description} x${i.qty} @ ${i.rate}`).join('; ') });
  exportCSV(rows, cols, `${store}-${today()}.csv`);
}

async function pickRestore() {
  const file = await pickFile({ accept: '.json,application/json' });
  if (!file) return;
  let obj;
  try { obj = JSON.parse(await readFileAsText(file)); } catch { throw new AppError('The file is not valid JSON.'); }
  const check = validateBackup(obj);
  restoreCandidate = check.ok ? obj : null;
  const m = openModal({
    title: 'Restore backup',
    size: 'lg',
    body: html`${dl([['File', file.name], ['Exported', obj.exportedAt ? fmtDateTime(obj.exportedAt) : 'Unknown'], ['Includes documents', obj.includesFiles ? 'Yes' : 'No']])}
      ${check.errors.length ? html`<div class="alert alert--danger mt-16">This backup cannot be restored:<ul>${check.errors.slice(0, 20).map((e) => html`<li>${e}</li>`)}</ul></div>` : ''}
      ${check.warnings.length ? html`<div class="alert alert--warning mt-16">Warnings:<ul>${check.warnings.slice(0, 20).map((e) => html`<li>${e}</li>`)}</ul></div>` : ''}
      ${check.ok ? html`<table class="table table--compact mt-16"><thead><tr><th>Section</th><th class="num">In backup</th></tr></thead><tbody>
        ${Object.entries(check.counts).map(([k, v]) => html`<tr><td>${k}</td><td class="num">${v}</td></tr>`)}</tbody></table>` : ''}`,
    footer: html`<button type="button" class="btn" data-action="modal-close">Cancel</button>
      ${check.ok ? html`<button type="button" class="btn" data-action="restore-merge">Merge</button><button type="button" class="btn btn--danger" data-action="restore-replace">Replace all data</button>` : ''}`,
    actions: {
      'restore-merge': async (e, el) => doRestore('merge', m, el),
      'restore-replace': async (e, el) => {
        if (!(await confirmWithPin({ title: 'Confirm with PIN', message: 'Enter your PIN to replace all data.' }))) return;
        const typed = await promptDialog({ title: 'Confirm replace', label: 'Type REPLACE to delete current data and load the backup', confirmText: 'Replace' });
        if (typed !== 'REPLACE') { if (typed !== null) toast('Restore cancelled: confirmation text did not match.', 'warning'); return; }
        await doRestore('replace', m, el);
      },
    },
  });
}

async function doRestore(mode, modal, el) {
  if (!restoreCandidate) return;
  el.disabled = true;
  try {
    const r = await restoreBackup(restoreCandidate, mode);
    restoreCandidate = null;
    modal.close();
    openModal({
      title: 'Restore complete',
      size: 'sm',
      body: html`${dl([['Added', r.added], ['Updated', r.updated], ['Skipped (older)', r.skippedOlder], ['Skipped (duplicates)', r.skippedDuplicate]])}
        ${r.duplicates.length ? html`<div class="alert alert--warning mt-16">Duplicates skipped:<ul>${r.duplicates.slice(0, 30).map((d) => html`<li>${d}</li>`)}</ul></div>` : ''}`,
      footer: html`<button type="button" class="btn btn--primary" data-action="modal-close">Done</button>`,
    });
  } finally {
    el.disabled = false;
  }
}

export default {
  key: 'settings',
  title: 'Settings',
  icon: 'settings',
  render,
  changes: {
    autolock: async (e, el) => {
      await saveSettings({ security: { autoLockMinutes: Number(el.value) || 0 } });
      toast('Automatic lock updated', 'success');
    },
  },
  actions: {
    'pin-set': async () => { if (await openPinSetup()) navigate('settings/security', { replace: true }); },
    'pin-change': async () => {
      if (!(await confirmWithPin({ title: 'Change PIN', message: 'Enter your current PIN.' }))) return;
      if (await openPinSetup({ title: 'Choose a new PIN' })) navigate('settings/security', { replace: true });
    },
    'pin-remove': async () => {
      if (!(await confirmWithPin({ title: 'Remove PIN', message: 'Enter your current PIN to turn off the PIN lock.' }))) return;
      await removePin();
      toast('PIN removed', 'success');
      navigate('settings/security', { replace: true });
    },
    'save-firm': async () => {
      const v = formValues('firm', FIRM_FIELDS);
      if (!v) return;
      v.stateCode = stateCodeOf(v.state);
      if (v.gstin && v.pan && v.gstin.slice(2, 12) !== v.pan) { toast('Firm GSTIN does not contain the firm PAN.', 'error'); return; }
      await saveSettings({ firm: v, setupCompleted: true });
      await logActivity('settings', 'Firm details updated');
      toast('Firm details saved', 'success');
    },
    'logo-upload': async () => {
      const file = await pickFile({ accept: 'image/png,image/jpeg,image/svg+xml,image/webp' });
      if (!file) return;
      if (file.size > 300 * 1024) throw new AppError(`The logo is ${fmtBytes(file.size)}. Use an image under 300 KB.`);
      if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(file.type)) throw new AppError('Use a PNG, JPG, SVG or WebP image.');
      await saveSettings({ firm: { logo: await readFileAsDataURL(file) } });
      toast('Logo updated', 'success');
    },
    'logo-remove': async () => { await saveSettings({ firm: { logo: '' } }); toast('Logo removed', 'success'); },
    'save-numbering': async () => {
      const v = formValues('numbering', NUMBERING_FIELDS);
      if (!v) return;
      for (const [k, label] of [['invFormat', 'Invoice'], ['rctFormat', 'Receipt']]) {
        const sample = v[k].replace('{PREFIX}', v[k === 'invFormat' ? 'invPrefix' : 'rctPrefix']).replace('{FY}', currentFY()).replace('{SEQ}', '9'.repeat(v[k === 'invFormat' ? 'invPadding' : 'rctPadding']));
        if (sample.length > 16) toast(`${label} numbers will be ${sample.length} characters. GST rules allow at most 16.`, 'warning');
      }
      await saveSettings({
        financialYear: { startMonth: Number(v.fyStart) || 4 },
        invoice: { prefix: v.invPrefix, format: v.invFormat, padding: v.invPadding, resetEachFY: v.invReset, defaultDueDays: v.invDueDays ?? 0, terms: v.invTerms, notes: v.invNotes },
        receipt: { prefix: v.rctPrefix, format: v.rctFormat, padding: v.rctPadding },
        codes: { clientPrefix: v.clientPrefix, employeePrefix: v.employeePrefix },
      });
      await setCounter('invoice', v.invLast ?? 0);
      await setCounter('receipt', v.rctLast ?? 0);
      await setCounter('client', v.clientLast ?? 0);
      await setCounter('employee', v.employeeLast ?? 0);
      toast('Numbering saved', 'success');
    },
    'save-lists': async () => {
      const form = document.querySelector('form[data-form="lists"]');
      const parse = (name) => [...new Set(form.querySelector(`[name="${name}"]`).value.split('\n').map((x) => x.trim()).filter(Boolean))];
      const lists = { ...getSettings().lists };
      for (const l of LIST_DEFS) {
        const arr = parse(l.key);
        if (!arr.length) { toast(`${l.label} cannot be empty.`, 'error'); return; }
        lists[l.key] = arr;
      }
      lists.complianceTypes = Object.fromEntries(COMPLIANCE_CATEGORIES.map((c) => [c.value, parse(`ct-${c.value}`)]));
      await setSection('lists', lists);
      toast('Lists saved', 'success');
    },
    'save-notifications': async () => {
      const v = formValues('notifications', NOTIFY_FIELDS);
      if (!v) return;
      if (v.browser && browserNotificationsSupported() && Notification.permission !== 'granted') {
        const p = await requestBrowserPermission();
        if (p !== 'granted') { v.browser = false; toast('The browser did not allow notifications. In-app alerts remain on.', 'warning'); }
      }
      await saveSettings({ notifications: v });
      toast('Preferences saved', 'success');
    },
    'notif-permission': async () => {
      const p = await requestBrowserPermission();
      toast(p === 'granted' ? 'Notifications allowed' : 'Notifications not allowed', p === 'granted' ? 'success' : 'warning');
      navigate('settings/notifications', { replace: true });
    },
    'notif-test': () => { new Notification('CA Firm Manager', { body: 'Browser notifications are working.' }); },
    'save-storage': async () => {
      const v = formValues('storage', STORAGE_FIELDS);
      if (!v) return;
      await saveSettings({ documents: { maxFileMB: v.maxFileMB, warnAtPercent: v.warnAtPercent }, backup: { remindAfterDays: v.remindAfterDays } });
      toast('Limits saved', 'success');
    },
    'storage-persist': async () => {
      const ok = await requestPersistence();
      toast(ok ? 'Persistent storage granted' : 'The browser did not grant persistent storage', ok ? 'success' : 'warning');
      navigate('settings/storage', { replace: true });
    },
    'storage-orphans': async () => {
      const n = await removeOrphanFiles();
      toast(n ? `${n} orphaned file(s) removed` : 'No orphaned files found', 'success');
      navigate('settings/storage', { replace: true });
    },
    'backup-full': async () => {
      const counts = await downloadBackup({ includeFiles: true });
      toast(`Backup downloaded with ${Object.values(counts).reduce((a, b) => a + b, 0)} records`, 'success');
    },
    'backup-lite': async () => {
      await downloadBackup({ includeFiles: false });
      toast('Backup without documents downloaded', 'success');
    },
    'restore-pick': pickRestore,
    'csv-store': (e, el) => generateCSV(el.dataset.store),
    'wipe-all': async () => {
      if (!(await confirmDialog({ title: 'Delete all data', message: 'Every record, document and setting in this browser will be deleted.', details: 'Download a backup first. This cannot be undone.', confirmText: 'Continue', danger: true }))) return;
      if (!(await confirmWithPin({ title: 'Confirm with PIN', message: 'Enter your PIN to delete all data.' }))) return;
      const typed = await promptDialog({ title: 'Confirm deletion', label: 'Type DELETE to confirm', confirmText: 'Delete everything' });
      if (typed !== 'DELETE') { if (typed !== null) toast('Nothing deleted: confirmation text did not match.', 'warning'); return; }
      await wipeAllData();
      toast('All data deleted', 'success');
      navigate('dashboard');
    },
  },
};

