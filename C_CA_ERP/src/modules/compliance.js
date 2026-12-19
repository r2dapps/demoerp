/** Compliance tracking for GST, Income Tax, TDS and ROC/MCA. Due dates are always entered by the user. */

import { html, raw } from '../core/dom.js';
import { db } from '../data/db.js';
import { navigate } from '../core/router.js';
import { COMPLIANCE_FIELDS, COMPLIANCE_CATEGORIES, COMPLIANCE_STATUS, COMPLIANCE_DONE } from '../data/models.js';
import { loadLookups } from '../services/lookups.js';
import { currentFY } from '../services/settings.js';
import { logActivity, activitiesFor } from '../services/activity.js';
import { exportCSV } from '../services/csv.js';
import { createListView } from '../ui/listview.js';
import { openFormModal, renderFields, collect, showErrors, bindDependencies } from '../ui/form.js';
import { openModal, confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, statusBadge, btn, iconBtn, tabs, dl, dueCell, card, emptyState } from '../ui/components.js';
import { fmtDate, fmtDateTime, today, addDays, relativeDays } from '../core/utils.js';
import { ValidationError, handleError } from '../core/errors.js';
import { openUploadModal, documentActions } from './documents.js';
import { openTaskForm } from './tasks.js';

let ctx = null;
let lv = null;

const CAT_KEYS = { gst: 'GST', itr: 'ITR', tds: 'TDS', roc: 'ROC' };
const catLabel = (v) => COMPLIANCE_CATEGORIES.find((c) => c.value === v)?.label || v;

async function saveStatusChange(rec, status, extra = {}) {
  const patch = { status, ...extra };
  if (status === 'Filed' && !rec.filedOn) patch.filedOn = today();
  const saved = await db.update('compliance', rec.id, patch);
  if (rec.status !== status) {
    await logActivity('status changed', `${rec.type} ${rec.period || ''} status changed from ${rec.status} to ${status}`, { entityType: 'compliance', entityId: rec.id, clientId: rec.clientId });
  }
  return saved;
}

export async function openComplianceForm(existing = null, prefill = {}) {
  const lk = await loadLookups();
  if (!lk.clients.length) {
    toast('Add a client before creating compliance records.', 'warning');
    return null;
  }
  const values = existing ? { ...existing } : { status: 'Not Started', financialYear: currentFY(), category: 'GST', ...prefill };
  return openFormModal({
    title: existing ? `Edit ${existing.type}` : 'New compliance record',
    size: 'lg',
    fields: COMPLIANCE_FIELDS,
    values,
    ctx: lk,
    intro: existing ? '' : html`<div class="alert alert--info">Enter the due date that applies to this filing. The application does not assume statutory dates.</div>`,
    onSubmit: async (data) => {
      if (data.status === 'Filed' && !data.filedOn) data.filedOn = today();
      if (!existing) {
        const dup = lk.compliance.find((c) => c.clientId === data.clientId && c.category === data.category && c.type === data.type && (c.period || '') === (data.period || '') && c.financialYear === data.financialYear);
        if (dup && !(await confirmDialog({ title: 'Possible duplicate', message: `A ${data.type} record for this client, period and financial year already exists. Create another?`, confirmText: 'Create anyway' }))) {
          throw new ValidationError({ type: 'Duplicate record for this period' });
        }
        const saved = await db.create('compliance', data);
        await logActivity('created', `${saved.type} ${saved.period || ''} (${saved.financialYear}) added, due ${fmtDate(saved.dueDate)}`, { entityType: 'compliance', entityId: saved.id, clientId: saved.clientId });
      } else {
        await db.update('compliance', existing.id, data);
        const changes = [];
        if (existing.status !== data.status) changes.push(`status ${existing.status} to ${data.status}`);
        if (existing.dueDate !== data.dueDate) changes.push(`due date ${fmtDate(existing.dueDate)} to ${fmtDate(data.dueDate)}`);
        if (existing.assignedTo !== data.assignedTo) changes.push(`assigned to ${lk.empName(data.assignedTo) || 'nobody'}`);
        await logActivity('updated', `${data.type} ${data.period || ''} updated${changes.length ? `: ${changes.join(', ')}` : ''}`, { entityType: 'compliance', entityId: existing.id, clientId: data.clientId });
      }
      toast('Compliance record saved', 'success');
    },
  });
}

/* ---------- Bulk create ---------- */

async function openBulkCreate(category) {
  const lk = await loadLookups();
  if (!lk.clients.length) { toast('Add clients first.', 'warning'); return; }
  const fields = COMPLIANCE_FIELDS.filter((f) => !['clientId', 'filedOn', 'acknowledgement', 'notes'].includes(f.name))
    .map((f) => (f.name === 'assignedTo' ? { ...f, placeholder: "Each client's assigned staff" } : f));
  const values = { category: category || 'GST', financialYear: currentFY(), status: 'Not Started' };
  const serviceForCat = { GST: 'GST', ITR: 'Income Tax', TDS: 'TDS', ROC: 'ROC/MCA' };
  const formId = 'bulk';
  const clientList = (svc) => html`${lk.clients.filter((c) => c.status !== 'Inactive').map((c) => {
    const has = !svc || (c.services || []).includes(svc);
    return html`<label class="checkbox" data-svc="${(c.services || []).join('|')}"><input type="checkbox" name="bulkClient" value="${c.id}"${has && svc ? raw(' checked') : ''}> ${c.name} <span class="text-muted text-sm">${c.code}</span></label>`;
  })}`;

  const m = openModal({
    title: 'Create compliance for multiple clients',
    size: 'lg',
    body: html`<form data-form="bulk" novalidate>
      <div class="alert alert--info">Creates one record per selected client. Clients that already have the same return, period and financial year are skipped.</div>
      ${renderFields(fields, values, lk, {}, { formId })}
      <div class="row mt-16 mb-8"><strong>Clients</strong><span class="spacer"></span>
        <button type="button" class="btn btn--sm" data-action="bulk-all">Select all</button>
        <button type="button" class="btn btn--sm" data-action="bulk-none">Clear</button>
        <button type="button" class="btn btn--sm" data-action="bulk-service">Select clients with this service</button></div>
      <div class="checkbox-scroll" id="bulk-clients">${clientList(serviceForCat[values.category])}</div>
    </form>`,
    footer: html`<button type="button" class="btn" data-action="modal-close">Cancel</button><button type="button" class="btn btn--primary" data-action="bulk-save">Create records</button>`,
    actions: {
      'bulk-all': () => m.el.querySelectorAll('[name=bulkClient]').forEach((i) => { i.checked = true; }),
      'bulk-none': () => m.el.querySelectorAll('[name=bulkClient]').forEach((i) => { i.checked = false; }),
      'bulk-service': () => {
        const cat = m.el.querySelector('[name=category]').value;
        const svc = serviceForCat[cat];
        m.el.querySelectorAll('#bulk-clients label').forEach((l) => { l.querySelector('input').checked = l.dataset.svc.split('|').includes(svc); });
      },
      'bulk-save': async (e, el) => {
        const form = m.el.querySelector('form');
        let data;
        try { data = collect(form, fields); } catch (err) { if (err instanceof ValidationError) { showErrors(form, err.errors); return; } throw err; }
        const ids = [...m.el.querySelectorAll('[name=bulkClient]:checked')].map((i) => i.value);
        if (!ids.length) { toast('Select at least one client.', 'warning'); return; }
        el.disabled = true;
        try {
          let created = 0;
          let skipped = 0;
          for (const clientId of ids) {
            const exists = lk.compliance.some((c) => c.clientId === clientId && c.category === data.category && c.type === data.type && (c.period || '') === (data.period || '') && c.financialYear === data.financialYear);
            if (exists) { skipped++; continue; }
            const client = lk.clientById.get(clientId);
            const rec = await db.create('compliance', { ...data, clientId, assignedTo: data.assignedTo || client?.assignedTo || '' }, { silent: true });
            await logActivity('created', `${rec.type} ${rec.period || ''} (${rec.financialYear}) added, due ${fmtDate(rec.dueDate)}`, { entityType: 'compliance', entityId: rec.id, clientId });
            created++;
          }
          m.close();
          toast(`${created} records created${skipped ? `, ${skipped} skipped as duplicates` : ''}`, 'success');
          navigate(`compliance/${Object.keys(CAT_KEYS).find((k) => CAT_KEYS[k] === data.category)}`, { replace: true });
        } catch (err) {
          el.disabled = false;
          handleError(err, 'bulk compliance');
        }
      },
    },
  });
  m.addCleanup(bindDependencies(m.el.querySelector('form'), fields, lk, formId));
}

/* ---------- List ---------- */

async function renderList(route) {
  ctx = await loadLookups();
  const seg = route.segments[0] || 'all';
  const category = CAT_KEYS[seg] || null;
  const t = today();
  const scoped = category ? ctx.compliance.filter((c) => c.category === category) : ctx.compliance;
  const counts = Object.fromEntries(Object.entries(CAT_KEYS).map(([k, v]) => [k, ctx.compliance.filter((c) => c.category === v && !COMPLIANCE_DONE.includes(c.status)).length]));
  const overdue = scoped.filter((c) => !COMPLIANCE_DONE.includes(c.status) && c.dueDate && c.dueDate < t).length;
  return html`${pageHeader({
    title: category ? `${catLabel(category)} compliance` : 'Compliance',
    subtitle: `${scoped.filter((c) => !COMPLIANCE_DONE.includes(c.status)).length} open${overdue ? `, ${overdue} overdue` : ''}`,
    actions: html`${btn('Export CSV', 'cmp-export', { iconName: 'download' })}${btn('Bulk create', 'cmp-bulk', { iconName: 'columns', attrs: `data-category="${category || ''}"` })}${btn('New record', 'cmp-new', { primary: true, iconName: 'plus', attrs: `data-category="${category || ''}"` })}`,
  })}
  ${tabs([
    { key: 'all', label: 'All', count: ctx.compliance.filter((c) => !COMPLIANCE_DONE.includes(c.status)).length },
    { key: 'gst', label: 'GST', count: counts.gst }, { key: 'itr', label: 'Income Tax', count: counts.itr },
    { key: 'tds', label: 'TDS', count: counts.tds }, { key: 'roc', label: 'ROC / MCA', count: counts.roc },
  ], seg, { hrefBase: '#/compliance/' })}
  <section class="card"><div id="cmp-list"></div></section>`;
}

function mountList(view, route) {
  const seg = route.segments[0] || 'all';
  const category = CAT_KEYS[seg] || null;
  const rows = category ? ctx.compliance.filter((c) => c.category === category) : ctx.compliance;
  const t = today();
  const types = [...new Set(rows.map((r) => r.type))].sort();
  lv = createListView(view.querySelector('#cmp-list'), {
    rows,
    syncUrl: true,
    initial: route.query,
    searchFields: ['type', 'period', 'acknowledgement', 'notes', (r) => ctx.clientName(r.clientId), (r) => ctx.clientById.get(r.clientId)?.pan, (r) => ctx.clientById.get(r.clientId)?.gstin],
    filters: [
      { key: 'q', type: 'search', placeholder: 'Search client, return, period, ARN' },
      { key: 'type', type: 'select', label: 'Returns', options: types },
      { key: 'status', type: 'select', label: 'Status', options: COMPLIANCE_STATUS },
      { key: 'fy', type: 'select', label: 'Years', options: [...new Set(rows.map((r) => r.financialYear))].sort().reverse() },
      { key: 'assignedTo', type: 'select', label: 'Staff', options: ctx.employees.map((e) => ({ value: e.id, label: e.name })) },
      { key: 'due', type: 'select', label: 'Due dates', options: [{ value: 'today', label: 'Due today' }, { value: 'week', label: 'Due in 7 days' }, { value: 'month', label: 'Due in 30 days' }] },
      { key: 'overdue', type: 'checkbox', label: 'Overdue only' },
      { key: 'open', type: 'checkbox', label: 'Open only' },
    ],
    filterFn: (r, f) => {
      const done = COMPLIANCE_DONE.includes(r.status);
      if (f.type && r.type !== f.type) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.fy && r.financialYear !== f.fy) return false;
      if (f.assignedTo && r.assignedTo !== f.assignedTo) return false;
      if (f.overdue && (done || !r.dueDate || r.dueDate >= t)) return false;
      if (f.open && done) return false;
      if (f.due) {
        const end = f.due === 'today' ? t : addDays(t, f.due === 'week' ? 7 : 30);
        if (done || !r.dueDate || r.dueDate < t || r.dueDate > end) return false;
      }
      return true;
    },
    defaultSort: { key: 'dueDate', dir: 'asc' },
    columns: [
      { key: 'dueDate', label: 'Due', render: (r) => html`${dueCell(r.dueDate, COMPLIANCE_DONE.includes(r.status))}<div class="cell-sub">${COMPLIANCE_DONE.includes(r.status) ? '' : relativeDays(r.dueDate)}</div>` },
      { key: 'client', label: 'Client', sort: (r) => ctx.clientName(r.clientId), render: (r) => html`<a href="#/clients/${r.clientId}">${ctx.clientName(r.clientId) || 'Unknown'}</a>` },
      { key: 'type', label: 'Return / form', render: (r) => html`<a class="cell-title" href="#/compliance/view/${r.id}">${r.type}</a>${category ? '' : html`<div class="cell-sub">${catLabel(r.category)}</div>`}` },
      { key: 'period', label: 'Period', render: (r) => html`${r.period || ''}<div class="cell-sub">FY ${r.financialYear}${r.assessmentYear ? ` | AY ${r.assessmentYear}` : ''}</div>` },
      { key: 'assignedTo', label: 'Assigned', sort: (r) => ctx.empName(r.assignedTo), render: (r) => ctx.empName(r.assignedTo) },
      {
        key: 'status', label: 'Status',
        render: (r) => html`<select class="select" style="height:28px;font-size:12px;min-width:140px" data-change="cmp-status" data-id="${r.id}" aria-label="Status">${COMPLIANCE_STATUS.map((s) => html`<option${s === r.status ? raw(' selected') : ''}>${s}</option>`)}</select>`,
      },
      { key: 'acknowledgement', label: 'Ack / ARN', render: (r) => html`<span class="mono">${r.acknowledgement || ''}</span>` },
      { key: 'actions', label: '', sort: false, cls: 'actions', render: (r) => html`${iconBtn('edit', 'cmp-edit', 'Edit', `data-id="${r.id}"`)}${iconBtn('trash', 'cmp-delete', 'Delete', `data-id="${r.id}"`)}` },
    ],
    onRowClick: (r) => navigate(`compliance/view/${r.id}`),
    emptyTitle: 'No compliance records',
    emptyText: 'Create records individually or for many clients at once with Bulk create.',
    emptyAction: btn('New record', 'cmp-new', { primary: true, attrs: `data-category="${category || ''}"` }),
  });
  if (route.query.new === '1') openComplianceForm(null, { category: category || 'GST', clientId: route.query.client || '' });
}

/* ---------- Detail ---------- */

async function renderDetail(id) {
  const rec = await db.get('compliance', id);
  if (!rec) return emptyState('Compliance record not found', '', html`<a class="btn" href="#/compliance">Back</a>`);
  ctx = await loadLookups();
  const [docs, taskList, acts] = await Promise.all([db.byIndex('documents', 'complianceId', id), db.byIndex('tasks', 'complianceId', id), activitiesFor({ entityId: id })]);
  const required = String(rec.requiredDocuments || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const done = COMPLIANCE_DONE.includes(rec.status);
  const catSeg = Object.keys(CAT_KEYS).find((k) => CAT_KEYS[k] === rec.category);
  return html`${pageHeader({
    breadcrumb: html`<a href="#/compliance/${catSeg}">${catLabel(rec.category)} compliance</a>`,
    title: `${rec.type} ${rec.period || ''}`,
    subtitle: html`<a href="#/clients/${rec.clientId}">${ctx.clientName(rec.clientId)}</a> | FY ${rec.financialYear}${rec.assessmentYear ? ` | AY ${rec.assessmentYear}` : ''}`,
    actions: html`${btn('Edit', 'cmp-edit', { iconName: 'edit', attrs: `data-id="${id}"` })}${btn('Delete', 'cmp-delete', { danger: true, iconName: 'trash', attrs: `data-id="${id}"` })}`,
  })}
  <div class="grid grid--main-side">
    <div class="stack">
      ${card({ title: 'Details', body: dl([
        ['Status', html`<select class="select" style="max-width:220px" data-change="cmp-status" data-id="${id}" aria-label="Status">${COMPLIANCE_STATUS.map((s) => html`<option${s === rec.status ? raw(' selected') : ''}>${s}</option>`)}</select>`],
        ['Due date', html`${dueCell(rec.dueDate, done)} <span class="text-muted text-sm">${done ? '' : relativeDays(rec.dueDate)}</span>`],
        ['Category', catLabel(rec.category)], ['Assigned', ctx.empName(rec.assignedTo)],
        ['Filed on', fmtDate(rec.filedOn)], ['Acknowledgement', rec.acknowledgement ? html`<span class="mono">${rec.acknowledgement}</span>` : ''],
        ['Notes', rec.notes ? html`<span style="white-space:pre-wrap">${rec.notes}</span>` : ''],
      ]) })}
      ${card({
        title: 'Documents', flush: true,
        actions: btn('Upload', 'cmp-upload', { sm: true, iconName: 'upload', attrs: `data-id="${id}"` }),
        body: html`${required.length ? html`<div class="card__body"><div class="text-sm text-muted mb-8">Required documents</div><ul class="history">${required.map((r) => {
          const got = docs.find((d) => d.category.toLowerCase() === r.toLowerCase() || d.fileName.toLowerCase().includes(r.toLowerCase()) || (d.description || '').toLowerCase().includes(r.toLowerCase()));
          return html`<li class="row">${got ? statusBadge(got.status === 'Verified' ? 'Verified' : 'Pending') : statusBadge('Awaiting Documents')} ${r}</li>`;
        })}</ul></div>` : ''}
        ${docs.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>File</th><th>Category</th><th>Status</th><th></th></tr></thead><tbody>${docs.map((d) => html`<tr><td>${d.fileName}</td><td>${d.category}</td><td>${statusBadge(d.status)}</td>
          <td class="actions">${iconBtn('eye', 'doc-preview', 'Preview', `data-id="${d.id}"`)}${iconBtn('download', 'doc-download', 'Download', `data-id="${d.id}"`)}</td></tr>`)}</tbody></table></div>`
          : emptyState('No documents linked')}`,
      })}
    </div>
    <div class="stack">
      ${card({
        title: 'Tasks', flush: true,
        actions: btn('New task', 'cmp-task', { sm: true, iconName: 'plus', attrs: `data-id="${id}"` }),
        body: taskList.length ? html`<ul class="list">${taskList.map((k) => html`<li class="list__item"><div class="list__main"><a href="#/tasks/view/${k.id}">${k.title}</a><div class="list__meta">${ctx.empName(k.assignedTo)}</div></div>${statusBadge(k.status)}</li>`)}</ul>` : emptyState('No tasks linked'),
      })}
      ${card({ title: 'History', flush: true, body: acts.length ? html`<ul class="list">${acts.map((a) => html`<li class="list__item"><div class="list__main">${a.message}<div class="list__meta">${fmtDateTime(a.at)}</div></div></li>`)}</ul>` : emptyState('No history') })}
    </div>
  </div>`;
}

async function deleteRecord(id) {
  const rec = await db.require('compliance', id, 'Compliance record');
  const [docs, taskList] = await Promise.all([db.byIndex('documents', 'complianceId', id), db.byIndex('tasks', 'complianceId', id)]);
  const linked = docs.length + taskList.length;
  if (!(await confirmDialog({
    title: 'Delete compliance record',
    message: `Delete ${rec.type} ${rec.period || ''} for ${(await db.get('clients', rec.clientId))?.name || 'this client'}?`,
    details: linked ? `${docs.length} document(s) and ${taskList.length} task(s) will be kept but unlinked.` : '',
    confirmText: 'Delete', danger: true,
  }))) return;
  for (const d of docs) await db.update('documents', d.id, { complianceId: '' }, { silent: true });
  for (const k of taskList) await db.update('tasks', k.id, { complianceId: '' }, { silent: true });
  await db.remove('compliance', id);
  await logActivity('deleted', `${rec.type} ${rec.period || ''} (${rec.financialYear}) deleted`, { entityType: 'compliance', entityId: id, clientId: rec.clientId });
  toast('Record deleted', 'success');
  if (location.hash.includes('/view/')) navigate('compliance');
}

function exportFiltered() {
  const rows = lv ? lv.getFiltered() : ctx.compliance;
  exportCSV(rows, [
    { key: 'client', label: 'Client', get: (r) => ctx.clientName(r.clientId) },
    { key: 'pan', label: 'PAN', get: (r) => ctx.clientById.get(r.clientId)?.pan || '' },
    { key: 'category', label: 'Category' }, { key: 'type', label: 'Return / form' }, { key: 'period', label: 'Period' },
    { key: 'financialYear', label: 'Financial year' }, { key: 'assessmentYear', label: 'Assessment year' }, { key: 'dueDate', label: 'Due date' },
    { key: 'assignedTo', label: 'Assigned', get: (r) => ctx.empName(r.assignedTo) }, { key: 'status', label: 'Status' },
    { key: 'filedOn', label: 'Filed on' }, { key: 'acknowledgement', label: 'Acknowledgement' }, { key: 'notes', label: 'Notes' },
  ], `compliance-${today()}.csv`);
}

export default {
  key: 'compliance',
  title: 'Compliance',
  icon: 'shield',
  render: (route) => (route.segments[0] === 'view' ? renderDetail(route.segments[1]) : renderList(route)),
  mount: (view, route) => { if (route.segments[0] !== 'view') mountList(view, route); else lv = null; },
  actions: {
    'cmp-new': (e, el) => openComplianceForm(null, { category: el.dataset.category || 'GST' }),
    'cmp-bulk': (e, el) => openBulkCreate(el.dataset.category),
    'cmp-edit': async (e, el) => openComplianceForm(await db.require('compliance', el.dataset.id, 'Compliance record')),
    'cmp-delete': (e, el) => deleteRecord(el.dataset.id),
    'cmp-export': exportFiltered,
    'cmp-upload': async (e, el) => {
      const rec = await db.require('compliance', el.dataset.id);
      openUploadModal({ clientId: rec.clientId, complianceId: rec.id, financialYear: rec.financialYear });
    },
    'cmp-task': async (e, el) => {
      const rec = await db.require('compliance', el.dataset.id);
      openTaskForm(null, { clientId: rec.clientId, complianceId: rec.id, title: `${rec.type} ${rec.period || ''} - ${ctx?.clientName(rec.clientId) || ''}`.trim(), dueDate: rec.dueDate, assignedTo: rec.assignedTo });
    },
    'doc-preview': (e, el) => documentActions.preview(el.dataset.id),
    'doc-download': (e, el) => documentActions.download(el.dataset.id),
  },
  changes: {
    'cmp-status': async (e, el) => {
      const rec = await db.require('compliance', el.dataset.id, 'Compliance record');
      await saveStatusChange(rec, el.value);
      toast(`Status set to ${el.value}`, 'success');
    },
  },
};
