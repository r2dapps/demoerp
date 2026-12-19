/** Clients: list, CRUD, detail with related history, CSV import and export. */

import { html } from '../core/dom.js';
import { db } from '../data/db.js';
import { navigate } from '../core/router.js';
import { CLIENT_FIELDS, CLIENT_STATUS, COMPLIANCE_DONE } from '../data/models.js';
import { loadLookups } from '../services/lookups.js';
import { nextNumber } from '../services/settings.js';
import { logActivity, activitiesFor } from '../services/activity.js';
import { findReferences, describeReferences } from '../services/relations.js';
import { exportCSV, parseCSV } from '../services/csv.js';
import { normalize, validate, hasErrors } from '../core/validate.js';
import { ValidationError, AppError } from '../core/errors.js';
import { createListView } from '../ui/listview.js';
import { openFormModal } from '../ui/form.js';
import { openModal, confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, statusBadge, btn, iconBtn, tabs, dl, dueCell, badge, emptyState, card } from '../ui/components.js';
import { fmtDate, fmtDateTime, money, num, pickFile, readFileAsText, today, fmtBytes } from '../core/utils.js';
import { icon } from '../core/icons.js';
import { openComplianceForm } from './compliance.js';
import { openUploadModal, documentActions } from './documents.js';
import { openTaskForm } from './tasks.js';
import { openCommunicationForm } from './communications.js';

let ctx = null;
let listRoute = null;

const CSV_COLUMNS = [
  { key: 'code', label: 'Client ID' }, { key: 'name', label: 'Name' }, { key: 'type', label: 'Client type' },
  { key: 'status', label: 'Status' }, { key: 'contactPerson', label: 'Contact person' }, { key: 'pan', label: 'PAN' },
  { key: 'gstin', label: 'GSTIN' }, { key: 'tan', label: 'TAN' }, { key: 'cin', label: 'CIN / LLPIN' },
  { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email' }, { key: 'address', label: 'Address' },
  { key: 'city', label: 'City' }, { key: 'state', label: 'State' }, { key: 'pincode', label: 'PIN code' },
  { key: 'assignedTo', label: 'Assigned staff' }, { key: 'services', label: 'Services' }, { key: 'notes', label: 'Notes' },
];

/* ---------- Shared form ---------- */

export async function openClientForm(existing = null, { prefill = {}, onSaved } = {}) {
  const lk = await loadLookups();
  const values = existing ? { ...existing } : { status: 'Active', ...prefill };
  return openFormModal({
    title: existing ? `Edit client ${existing.code}` : 'New client',
    size: 'lg',
    fields: CLIENT_FIELDS,
    values,
    ctx: lk,
    onSubmit: async (data) => {
      await assertNoDuplicate(data, existing?.id);
      if (data.pan) {
        const samePan = lk.clients.filter((c) => c.pan === data.pan && c.id !== existing?.id);
        if (samePan.length && !(await confirmDialog({ title: 'PAN already used', message: `PAN ${data.pan} is already recorded for ${samePan.map((c) => c.name).join(', ')}. Save anyway?`, confirmText: 'Save anyway' }))) {
          throw new ValidationError({ pan: 'PAN already exists for another client' }, 'Duplicate PAN');
        }
      }
      let saved;
      if (existing) {
        saved = await db.update('clients', existing.id, { ...data, code: existing.code });
        await logActivity('updated', `Client ${saved.name} updated`, { entityType: 'client', entityId: saved.id, clientId: saved.id });
      } else {
        const code = await nextNumber('client');
        saved = await db.create('clients', { ...data, leadId: prefill.leadId || '', code });
        await logActivity('created', `Client ${saved.name} (${code}) created`, { entityType: 'client', entityId: saved.id, clientId: saved.id, leadId: prefill.leadId });
      }
      toast(`Client ${saved.name} saved`, 'success');
      if (onSaved) await onSaved(saved);
      return saved;
    },
  });
}

async function assertNoDuplicate(data, selfId) {
  if (data.gstin) {
    const dup = (await db.byIndex('clients', 'gstin', data.gstin)).find((c) => c.id !== selfId);
    if (dup) throw new ValidationError({ gstin: `GSTIN already belongs to ${dup.name} (${dup.code})` });
  }
}

/* ---------- List ---------- */

async function renderList(route) {
  ctx = await loadLookups();
  listRoute = route;
  return html`${pageHeader({
    title: 'Clients',
    subtitle: `${ctx.clients.length} clients`,
    actions: html`${btn('Import CSV', 'import-csv', { iconName: 'upload' })}${btn('Export CSV', 'export-csv', { iconName: 'download' })}${btn('New client', 'new-client', { primary: true, iconName: 'plus' })}`,
  })}<section class="card"><div id="clients-list"></div></section>`;
}

function mountList(view, route) {
  const lv = createListView(view.querySelector('#clients-list'), {
    rows: ctx.clients,
    syncUrl: true,
    initial: route.query,
    searchFields: ['name', 'code', 'pan', 'gstin', 'tan', 'cin', 'mobile', 'email', 'contactPerson', 'city'],
    filters: [
      { key: 'q', type: 'search', placeholder: 'Search name, ID, PAN, GSTIN, mobile' },
      { key: 'status', type: 'select', label: 'Status', options: CLIENT_STATUS },
      { key: 'type', type: 'select', label: 'Types', options: ctx.settings.lists.clientTypes },
      { key: 'assignedTo', type: 'select', label: 'Staff', options: ctx.employees.map((e) => ({ value: e.id, label: e.name })) },
      { key: 'service', type: 'select', label: 'Services', options: ctx.settings.lists.clientServices },
    ],
    filterFn: (r, f) => (!f.status || (r.status || 'Active') === f.status)
      && (!f.type || r.type === f.type)
      && (!f.assignedTo || r.assignedTo === f.assignedTo)
      && (!f.service || (r.services || []).includes(f.service)),
    defaultSort: { key: 'name', dir: 'asc' },
    columns: [
      { key: 'code', label: 'ID', render: (r) => html`<span class="mono">${r.code}</span>` },
      { key: 'name', label: 'Client', render: (r) => html`<a class="cell-title" href="#/clients/${r.id}">${r.name}</a><div class="cell-sub">${r.type}${r.contactPerson ? ` | ${r.contactPerson}` : ''}</div>` },
      { key: 'pan', label: 'PAN', render: (r) => html`<span class="mono">${r.pan || ''}</span>` },
      { key: 'gstin', label: 'GSTIN', render: (r) => html`<span class="mono">${r.gstin || ''}</span>` },
      { key: 'mobile', label: 'Contact', render: (r) => html`${r.mobile || ''}<div class="cell-sub">${r.email || ''}</div>` },
      { key: 'assignedTo', label: 'Staff', sort: (r) => ctx.empName(r.assignedTo), render: (r) => ctx.empName(r.assignedTo) },
      { key: 'status', label: 'Status', render: (r) => statusBadge(r.status || 'Active') },
      { key: 'actions', label: '', sort: false, cls: 'actions', render: (r) => html`${iconBtn('edit', 'edit-client', 'Edit', `data-id="${r.id}"`)}${iconBtn('trash', 'delete-client', 'Delete', `data-id="${r.id}"`)}` },
    ],
    onRowClick: (r) => navigate(`clients/${r.id}`),
    emptyTitle: 'No clients yet',
    emptyText: 'Add clients one by one or import them from a CSV file.',
    emptyAction: btn('New client', 'new-client', { primary: true }),
  });
  if (route.query.new === '1') openClientForm();
  return lv;
}

/* ---------- Detail ---------- */

async function renderDetail(route) {
  const id = route.segments[0];
  const client = await db.get('clients', id);
  if (!client) return emptyState('Client not found', 'It may have been deleted.', html`<a class="btn" href="#/clients">Back to clients</a>`);
  ctx = await loadLookups();
  const tab = route.query.tab || 'overview';
  const [compliance, docs, invoices, payments, comms, taskList, acts, lead] = await Promise.all([
    db.byIndex('compliance', 'clientId', id), db.byIndex('documents', 'clientId', id), db.byIndex('invoices', 'clientId', id),
    db.byIndex('payments', 'clientId', id), db.byIndex('communications', 'clientId', id), db.byIndex('tasks', 'clientId', id),
    activitiesFor({ clientId: id, leadId: client.leadId }), client.leadId ? db.get('leads', client.leadId) : null,
  ]);
  const t = today();
  const outstanding = invoices.filter((i) => ['Unpaid', 'Partially Paid'].includes(i.status)).reduce((s, i) => s + num(i.balance), 0);
  const billed = invoices.filter((i) => !['Draft', 'Cancelled'].includes(i.status)).reduce((s, i) => s + num(i.total), 0);
  const openCmp = compliance.filter((c) => !COMPLIANCE_DONE.includes(c.status));

  const tabItems = [
    { key: 'overview', label: 'Overview' },
    { key: 'compliance', label: 'Compliance', count: compliance.length },
    { key: 'documents', label: 'Documents', count: docs.length },
    { key: 'invoices', label: 'Invoices', count: invoices.length },
    { key: 'communications', label: 'Communications', count: comms.length },
    { key: 'tasks', label: 'Tasks', count: taskList.length },
    { key: 'activity', label: 'Activity', count: acts.length },
  ];

  let body;
  switch (tab) {
    case 'compliance':
      body = card({
        title: 'Compliance history', flush: true,
        actions: btn('Add compliance', 'client-add-compliance', { sm: true, iconName: 'plus' }),
        body: compliance.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Category</th><th>Return / form</th><th>Period</th><th>FY</th><th>Due</th><th>Assigned</th><th>Status</th><th>Acknowledgement</th></tr></thead><tbody>
          ${[...compliance].sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1)).map((c) => html`<tr>
            <td>${c.category}</td><td><a href="#/compliance/view/${c.id}">${c.type}</a></td><td>${c.period}</td><td>${c.financialYear}</td>
            <td>${dueCell(c.dueDate, COMPLIANCE_DONE.includes(c.status))}</td><td>${ctx.empName(c.assignedTo)}</td><td>${statusBadge(c.status)}</td><td class="mono">${c.acknowledgement || ''}</td></tr>`)}
          </tbody></table></div>` : emptyState('No compliance records'),
      });
      break;
    case 'documents':
      body = card({
        title: 'Documents', flush: true,
        actions: html`${btn('Export ZIP', 'client-docs-zip', { sm: true, iconName: 'download', disabled: !docs.length })}${btn('Upload', 'client-upload', { sm: true, iconName: 'upload' })}`,
        body: docs.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>File</th><th>Category</th><th>FY</th><th>Size</th><th>Uploaded</th><th>Status</th><th></th></tr></thead><tbody>
          ${[...docs].sort((a, b) => (a.uploadedAt < b.uploadedAt ? 1 : -1)).map((d) => html`<tr>
            <td class="cell-title">${d.fileName}<div class="cell-sub">${d.description || ''}</div></td><td>${d.category}</td><td>${d.financialYear || ''}</td>
            <td class="nowrap">${fmtBytes(d.size)}</td><td class="nowrap">${fmtDate(d.uploadedAt)}</td>
            <td>${statusBadge(d.status)}${d.status === 'Rejected' && d.rejectionReason ? html`<div class="cell-sub">${d.rejectionReason}</div>` : ''}</td>
            <td class="actions">${iconBtn('eye', 'doc-preview', 'Preview', `data-id="${d.id}"`)}${iconBtn('download', 'doc-download', 'Download', `data-id="${d.id}"`)}</td></tr>`)}
          </tbody></table></div>` : emptyState('No documents uploaded'),
      });
      break;
    case 'invoices':
      body = card({
        title: 'Invoices and payments', flush: true,
        actions: html`<a class="btn btn--sm" href="#/billing/new?client=${id}">${icon('plus')}New invoice</a>`,
        body: html`${invoices.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Number</th><th>Date</th><th>Due</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th></tr></thead><tbody>
          ${[...invoices].sort((a, b) => (a.date < b.date ? 1 : -1)).map((i) => html`<tr>
            <td><a href="#/billing/invoice/${i.id}">${i.number}</a></td><td>${fmtDate(i.date)}</td><td>${dueCell(i.dueDate, !['Unpaid', 'Partially Paid'].includes(i.status))}</td>
            <td class="num">${money(i.total)}</td><td class="num">${money(i.paidAmount)}</td><td class="num">${money(i.balance)}</td><td>${statusBadge(i.status)}</td></tr>`)}
          </tbody></table></div>` : emptyState('No invoices')}
          ${payments.length ? html`<div class="card__header"><h3>Payments</h3></div><div class="table-wrap"><table class="table"><thead><tr><th>Receipt</th><th>Date</th><th>Invoice</th><th>Mode</th><th>Reference</th><th class="num">Amount</th></tr></thead><tbody>
            ${[...payments].sort((a, b) => (a.date < b.date ? 1 : -1)).map((p) => html`<tr><td>${p.receiptNumber}</td><td>${fmtDate(p.date)}</td><td><a href="#/billing/invoice/${p.invoiceId}">${p.invoiceNumber}</a></td><td>${p.mode}</td><td>${p.reference || p.chequeNo || ''}</td><td class="num">${money(p.amount)}</td></tr>`)}
          </tbody></table></div>` : ''}`,
      });
      break;
    case 'communications':
      body = card({
        title: 'Communication history', flush: true,
        actions: btn('Log communication', 'client-log-comm', { sm: true, iconName: 'plus' }),
        body: comms.length ? html`<ul class="list">${[...comms].sort((a, b) => (a.date < b.date ? 1 : -1)).map((m) => html`<li class="list__item">
            <div>${badge(m.type, 'accent')}</div>
            <div class="list__main"><div class="list__title">${m.subject || m.type}</div><div style="white-space:pre-wrap">${m.summary}</div>
              <div class="list__meta">${m.direction} | ${ctx.empName(m.employeeId) || 'Staff not set'}${m.followUpDate ? ` | Follow-up ${fmtDate(m.followUpDate)}${m.followUpDone ? ' (done)' : ''}` : ''}</div></div>
            <div class="list__aside">${fmtDateTime(m.date)}</div></li>`)}</ul>` : emptyState('No communications logged'),
      });
      break;
    case 'tasks':
      body = card({
        title: 'Tasks', flush: true,
        actions: btn('New task', 'client-new-task', { sm: true, iconName: 'plus' }),
        body: taskList.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Task</th><th>Assigned</th><th>Priority</th><th>Due</th><th>Status</th></tr></thead><tbody>
          ${taskList.map((k) => html`<tr><td><a href="#/tasks/view/${k.id}">${k.title}</a></td><td>${ctx.empName(k.assignedTo)}</td><td>${statusBadge(k.priority)}</td><td>${dueCell(k.dueDate, k.status === 'Done')}</td><td>${statusBadge(k.status)}</td></tr>`)}
          </tbody></table></div>` : emptyState('No tasks'),
      });
      break;
    case 'activity':
      body = card({
        title: 'Activity history', flush: true,
        body: acts.length ? html`<ul class="list">${acts.map((a) => html`<li class="list__item"><div class="list__main">${a.message}${a.leadId && !a.clientId ? html` ${badge('Lead history')}` : ''}</div><div class="list__aside">${fmtDateTime(a.at)}</div></li>`)}</ul>` : emptyState('No activity'),
      });
      break;
    default:
      body = html`<div class="grid grid--main-side">
        ${card({
          title: 'Client details',
          actions: btn('Edit', 'edit-client', { sm: true, iconName: 'edit', attrs: `data-id="${id}"` }),
          body: dl([
            ['Client ID', html`<span class="mono">${client.code}</span>`], ['Type', client.type], ['Status', statusBadge(client.status || 'Active')],
            ['Contact person', client.contactPerson || ''], ['PAN', client.pan || ''], ['GSTIN', client.gstin || ''], ['TAN', client.tan || ''],
            ['CIN / LLPIN', client.cin || ''], ['Mobile', client.mobile || ''], ['Email', client.email ? html`<a href="mailto:${client.email}">${client.email}</a>` : ''],
            ['Address', [client.address, client.city, client.state, client.pincode].filter(Boolean).join(', ')],
            ['Assigned staff', ctx.empName(client.assignedTo)], ['Services', (client.services || []).join(', ')],
            ['Notes', client.notes ? html`<span style="white-space:pre-wrap">${client.notes}</span>` : ''],
            ['Created', fmtDateTime(client.createdAt)],
            ...(lead ? [['Converted from lead', html`<a href="#/leads/view/${lead.id}">${lead.name}</a> (${lead.source || 'source not set'})`]] : []),
          ]),
        })}
        <div class="stack">
          <div class="stats" style="grid-template-columns:1fr 1fr;margin:0">
            <div class="stat"><div class="stat__label">Open compliance</div><div class="stat__value">${openCmp.length}</div></div>
            <div class="stat stat--danger"><div class="stat__label">Overdue</div><div class="stat__value">${openCmp.filter((c) => c.dueDate && c.dueDate < t).length}</div></div>
            <div class="stat"><div class="stat__label">Billed</div><div class="stat__value">${money(billed)}</div></div>
            <div class="stat${outstanding ? ' stat--warning' : ''}"><div class="stat__label">Outstanding</div><div class="stat__value">${money(outstanding)}</div></div>
          </div>
          ${card({ title: 'Quick actions', body: html`<div class="row">
            ${btn('Add compliance', 'client-add-compliance', { sm: true })}${btn('Upload document', 'client-upload', { sm: true })}
            <a class="btn btn--sm" href="#/billing/new?client=${id}">New invoice</a>${btn('Log communication', 'client-log-comm', { sm: true })}${btn('New task', 'client-new-task', { sm: true })}
          </div>` })}
        </div>
      </div>`;
  }

  return html`${pageHeader({
    breadcrumb: html`<a href="#/clients">Clients</a>`,
    title: client.name,
    subtitle: html`<span class="mono">${client.code}</span> | ${client.type}${client.pan ? ` | PAN ${client.pan}` : ''}`,
    actions: html`${btn('Edit', 'edit-client', { iconName: 'edit', attrs: `data-id="${id}"` })}${btn('Delete', 'delete-client', { danger: true, iconName: 'trash', attrs: `data-id="${id}"` })}`,
  })}${tabs(tabItems, tab, { hrefBase: `#/clients/${id}?tab=` })}${body}`;
}

/* ---------- CSV ---------- */

async function exportClients() {
  const lk = await loadLookups();
  exportCSV(lk.clients, CSV_COLUMNS.map((c) => (c.key === 'assignedTo' ? { ...c, get: (r) => lk.empName(r.assignedTo) } : c)), `clients-${today()}.csv`);
}

async function importClients() {
  const file = await pickFile({ accept: '.csv,text/csv' });
  if (!file) return;
  const text = await readFileAsText(file);
  const { records, unknownHeaders } = parseCSV(text, CSV_COLUMNS);
  if (!records.length) throw new AppError('The file has no data rows. The first row must contain column headers.');
  const lk = await loadLookups();
  const fields = CLIENT_FIELDS.filter((f) => f.type !== 'section' && f.name !== 'code');
  const valid = [];
  const invalid = [];
  const duplicates = [];
  const seen = new Set();
  records.forEach((r, i) => {
    const emp = r.assignedTo ? lk.employees.find((e) => e.name.toLowerCase() === r.assignedTo.toLowerCase() || e.code === r.assignedTo) : null;
    const data = normalize(fields, { ...r, assignedTo: emp?.id || '', status: r.status || 'Active' });
    if (!lk.settings.lists.clientTypes.includes(data.type)) {
      const match = lk.settings.lists.clientTypes.find((t) => t.toLowerCase() === String(data.type).toLowerCase());
      if (match) data.type = match;
    }
    const errors = validate(fields, data);
    if (data.type && !lk.settings.lists.clientTypes.includes(data.type)) errors.type = `Unknown client type "${data.type}"`;
    if (r.assignedTo && !emp) errors.assignedTo = `Unknown staff "${r.assignedTo}"`;
    if (hasErrors(errors)) { invalid.push({ row: i + 2, name: r.name, errors: Object.values(errors) }); return; }
    const key = data.gstin || data.pan || '';
    const exists = lk.clients.find((c) => (data.gstin && c.gstin === data.gstin) || (data.pan && c.pan === data.pan && !data.gstin) || (r.code && c.code === r.code));
    if (exists || (key && seen.has(key))) { duplicates.push({ row: i + 2, name: data.name, match: exists ? `${exists.name} (${exists.code})` : 'earlier row in file' }); return; }
    if (key) seen.add(key);
    valid.push(data);
  });

  const m = openModal({
    title: 'Import clients',
    size: 'lg',
    body: html`
      <div class="alert alert--info">Rows read: ${records.length}. Ready to import: <strong>${valid.length}</strong>. Invalid: ${invalid.length}. Duplicates skipped: ${duplicates.length}.</div>
      ${unknownHeaders.length ? html`<div class="alert alert--warning">Ignored columns: ${unknownHeaders.join(', ')}</div>` : ''}
      ${invalid.length ? html`<h3>Invalid rows</h3><ul class="history">${invalid.slice(0, 50).map((x) => html`<li>Row ${x.row} ${x.name ? `(${x.name})` : ''}: ${x.errors.join('; ')}</li>`)}</ul>` : ''}
      ${duplicates.length ? html`<h3 class="mt-16">Duplicates</h3><ul class="history">${duplicates.slice(0, 50).map((x) => html`<li>Row ${x.row} ${x.name}: matches ${x.match}</li>`)}</ul>` : ''}
      <p class="text-muted text-sm mt-16">Expected headers: ${CSV_COLUMNS.filter((c) => c.key !== 'code').map((c) => c.label).join(', ')}. Services are separated by semicolons. Client IDs are assigned automatically.</p>`,
    footer: html`<button type="button" class="btn" data-action="modal-close">Cancel</button>
      <button type="button" class="btn btn--primary" data-action="do-import"${valid.length ? '' : html` disabled`}>Import ${valid.length} clients</button>`,
    actions: {
      'do-import': async (e, el) => {
        el.disabled = true;
        let n = 0;
        for (const data of valid) {
          const code = await nextNumber('client');
          await db.create('clients', { ...data, code }, { silent: true });
          n++;
        }
        await logActivity('import', `${n} clients imported from ${file.name}`);
        m.close();
        toast(`${n} clients imported`, 'success');
        navigate('clients', { replace: true });
      },
    },
  });
}

function downloadTemplate() {
  exportCSV([], CSV_COLUMNS.filter((c) => c.key !== 'code'), 'clients-import-template.csv');
}

async function deleteClient(id) {
  const client = await db.require('clients', id, 'Client');
  const refs = await findReferences('clients', id);
  const blocking = refs.filter((r) => r.store !== 'leads');
  if (blocking.length) {
    await confirmDialog({
      title: 'Client has linked records',
      message: `${client.name} has ${describeReferences(blocking)}. Delete or move those first, or mark the client Inactive to keep the history.`,
      confirmText: 'Mark inactive',
    }).then(async (ok) => {
      if (ok) {
        await db.update('clients', id, { status: 'Inactive' });
        await logActivity('updated', `Client ${client.name} marked inactive`, { entityType: 'client', entityId: id, clientId: id });
        toast('Client marked inactive', 'success');
      }
    });
    return;
  }
  if (!(await confirmDialog({ title: 'Delete client', message: `Delete ${client.name} (${client.code})? This cannot be undone.`, confirmText: 'Delete', danger: true }))) return;
  await db.remove('clients', id);
  for (const l of await db.byIndex('leads', 'convertedClientId', id)) await db.update('leads', l.id, { convertedClientId: '' }, { silent: true });
  await logActivity('deleted', `Client ${client.name} (${client.code}) deleted`, { entityType: 'client', entityId: id });
  toast('Client deleted', 'success');
  if (location.hash.startsWith(`#/clients/${id}`)) navigate('clients');
}

const currentClientId = () => (location.hash.match(/^#\/clients\/([^/?]+)/) || [])[1];

export default {
  key: 'clients',
  title: 'Clients',
  icon: 'users',
  render: (route) => (route.segments[0] ? renderDetail(route) : renderList(route)),
  mount: (view, route) => { if (!route.segments[0]) mountList(view, route); },
  actions: {
    'new-client': () => openClientForm(),
    'edit-client': async (e, el) => openClientForm(await db.require('clients', el.dataset.id, 'Client')),
    'delete-client': (e, el) => deleteClient(el.dataset.id),
    'export-csv': exportClients,
    'import-csv': () => {
      const m = openModal({
        title: 'Import clients from CSV',
        size: 'sm',
        body: html`<p>Choose a CSV file whose first row contains column headers. Rows are validated before anything is saved, and clients that match an existing GSTIN or PAN are skipped.</p>
          <p class="text-muted text-sm">Download the template to see the expected columns.</p>`,
        footer: html`<button type="button" class="btn" data-action="csv-template">Download template</button>
          <button type="button" class="btn btn--primary" data-action="csv-choose">Choose file</button>`,
        actions: {
          'csv-template': () => downloadTemplate(),
          'csv-choose': async () => { m.close(); await importClients(); },
        },
      });
    },
    'client-add-compliance': () => openComplianceForm(null, { clientId: currentClientId() }),
    'client-upload': () => openUploadModal({ clientId: currentClientId() }),
    'client-log-comm': () => openCommunicationForm(null, { clientId: currentClientId() }),
    'client-new-task': () => openTaskForm(null, { clientId: currentClientId() }),
    'client-docs-zip': () => documentActions.exportZip({ clientId: currentClientId() }),
    'doc-preview': (e, el) => documentActions.preview(el.dataset.id),
    'doc-download': (e, el) => documentActions.download(el.dataset.id),
  },
};
