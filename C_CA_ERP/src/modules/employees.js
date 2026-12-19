/** Employees: CRUD, workload overview and per-employee assignments. */

import { html } from '../core/dom.js';
import { db } from '../data/db.js';
import { navigate } from '../core/router.js';
import { EMPLOYEE_FIELDS, EMPLOYEE_STATUS, COMPLIANCE_DONE } from '../data/models.js';
import { loadLookups } from '../services/lookups.js';
import { nextNumber } from '../services/settings.js';
import { logActivity } from '../services/activity.js';
import { findReferences, describeReferences, unlinkReferences } from '../services/relations.js';
import { exportCSV } from '../services/csv.js';
import { createListView } from '../ui/listview.js';
import { openFormModal } from '../ui/form.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, statusBadge, btn, iconBtn, dl, dueCell, card, emptyState } from '../ui/components.js';
import { fmtDate, today } from '../core/utils.js';
import { ValidationError } from '../core/errors.js';

let ctx = null;

export async function openEmployeeForm(existing = null) {
  const lk = await loadLookups();
  return openFormModal({
    title: existing ? `Edit ${existing.name}` : 'New employee',
    fields: EMPLOYEE_FIELDS,
    values: existing || { status: 'Active' },
    ctx: lk,
    onSubmit: async (data) => {
      if (data.email && lk.employees.some((e) => e.email === data.email && e.id !== existing?.id)) {
        throw new ValidationError({ email: 'Another employee uses this email' });
      }
      if (existing) {
        await db.update('employees', existing.id, { ...data, code: existing.code });
        await logActivity('updated', `Employee ${data.name} updated`, { entityType: 'employee', entityId: existing.id });
      } else {
        const code = await nextNumber('employee');
        const e = await db.create('employees', { ...data, code });
        await logActivity('created', `Employee ${e.name} (${code}) added`, { entityType: 'employee', entityId: e.id });
      }
      toast('Employee saved', 'success');
    },
  });
}

function workload(empId, tasks, compliance, clients) {
  const t = today();
  const openTasks = tasks.filter((k) => k.assignedTo === empId && k.status !== 'Done');
  const reviews = tasks.filter((k) => k.reviewerId === empId && k.status === 'Under Review');
  const openCmp = compliance.filter((c) => c.assignedTo === empId && !COMPLIANCE_DONE.includes(c.status));
  return {
    openTasks: openTasks.length,
    overdueTasks: openTasks.filter((k) => k.dueDate && k.dueDate < t).length,
    reviews: reviews.length,
    openCompliance: openCmp.length,
    overdueCompliance: openCmp.filter((c) => c.dueDate && c.dueDate < t).length,
    clients: clients.filter((c) => c.assignedTo === empId).length,
  };
}

async function renderList() {
  ctx = await loadLookups();
  const tasks = await db.list('tasks');
  ctx.rows = ctx.employees.map((e) => ({ ...e, ...workload(e.id, tasks, ctx.compliance, ctx.clients) }));
  const active = ctx.rows.filter((e) => e.status !== 'Inactive');
  const max = Math.max(1, ...active.map((e) => e.openTasks + e.openCompliance));
  return html`${pageHeader({
    title: 'Employees',
    subtitle: `${active.length} active employees`,
    actions: html`${btn('Export CSV', 'emp-export', { iconName: 'download' })}${btn('New employee', 'emp-new', { primary: true, iconName: 'plus' })}`,
  })}
  ${active.length ? html`<section class="card mb-16"><div class="card__header"><h2>Workload</h2><span class="text-muted text-sm">Open tasks plus open compliance per person</span></div>
    <div class="card__body"><div class="stack">${active.sort((a, b) => (b.openTasks + b.openCompliance) - (a.openTasks + a.openCompliance)).map((e) => {
      const load = e.openTasks + e.openCompliance;
      const overdue = e.overdueTasks + e.overdueCompliance;
      return html`<div><div class="row text-sm"><a href="#/employees/${e.id}">${e.name}</a><span class="text-muted">${e.role || ''}</span><span class="spacer"></span>
        <span>${e.openTasks} tasks, ${e.openCompliance} compliance${overdue ? html`, <span class="text-danger">${overdue} overdue</span>` : ''}${e.reviews ? `, ${e.reviews} to review` : ''}</span></div>
        <div class="progress mt-8"><div class="progress__bar${overdue ? ' progress__bar--danger' : ''}" style="width:${Math.round((load / max) * 100)}%"></div></div></div>`;
    })}</div></div></section>` : ''}
  <section class="card"><div id="emp-list"></div></section>`;
}

function mountList(view, route) {
  createListView(view.querySelector('#emp-list'), {
    rows: ctx.rows,
    syncUrl: true,
    initial: route.query,
    searchFields: ['name', 'code', 'email', 'mobile', 'role'],
    filters: [
      { key: 'q', type: 'search', placeholder: 'Search employees' },
      { key: 'status', type: 'select', label: 'Status', options: EMPLOYEE_STATUS },
      { key: 'role', type: 'select', label: 'Roles', options: ctx.settings.lists.employeeRoles },
    ],
    filterFn: (r, f) => (!f.status || (r.status || 'Active') === f.status) && (!f.role || r.role === f.role),
    defaultSort: { key: 'name', dir: 'asc' },
    columns: [
      { key: 'code', label: 'ID', render: (r) => html`<span class="mono">${r.code}</span>` },
      { key: 'name', label: 'Name', render: (r) => html`<a class="cell-title" href="#/employees/${r.id}">${r.name}</a><div class="cell-sub">${r.role || ''}</div>` },
      { key: 'email', label: 'Contact', render: (r) => html`${r.mobile || ''}<div class="cell-sub">${r.email || ''}</div>` },
      { key: 'clients', label: 'Clients', num: true },
      { key: 'openTasks', label: 'Open tasks', num: true },
      { key: 'openCompliance', label: 'Open compliance', num: true },
      { key: 'overdue', label: 'Overdue', num: true, sort: (r) => r.overdueTasks + r.overdueCompliance, render: (r) => { const n = r.overdueTasks + r.overdueCompliance; return n ? html`<span class="text-danger">${n}</span>` : '0'; } },
      { key: 'status', label: 'Status', render: (r) => statusBadge(r.status || 'Active') },
      { key: 'actions', label: '', sort: false, cls: 'actions', render: (r) => html`${iconBtn('edit', 'emp-edit', 'Edit', `data-id="${r.id}"`)}${iconBtn('trash', 'emp-delete', 'Delete', `data-id="${r.id}"`)}` },
    ],
    onRowClick: (r) => navigate(`employees/${r.id}`),
    emptyTitle: 'No employees yet',
    emptyText: 'Add the people in your firm so work can be assigned.',
    emptyAction: btn('New employee', 'emp-new', { primary: true }),
  });
  if (route.query.new === '1') openEmployeeForm();
}

async function renderDetail(id) {
  const emp = await db.get('employees', id);
  if (!emp) return emptyState('Employee not found', '', html`<a class="btn" href="#/employees">Back</a>`);
  ctx = await loadLookups();
  const tasks = await db.list('tasks');
  const myTasks = tasks.filter((k) => (k.assignedTo === id || k.reviewerId === id) && k.status !== 'Done');
  const myCmp = ctx.compliance.filter((c) => c.assignedTo === id && !COMPLIANCE_DONE.includes(c.status)).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  const myClients = ctx.clients.filter((c) => c.assignedTo === id);
  return html`${pageHeader({
    breadcrumb: html`<a href="#/employees">Employees</a>`,
    title: emp.name,
    subtitle: html`<span class="mono">${emp.code}</span> | ${emp.role || 'Role not set'} ${statusBadge(emp.status || 'Active')}`,
    actions: html`${btn('Edit', 'emp-edit', { iconName: 'edit', attrs: `data-id="${id}"` })}${btn('Delete', 'emp-delete', { danger: true, iconName: 'trash', attrs: `data-id="${id}"` })}`,
  })}
  <div class="grid grid--main-side">
    <div class="stack">
      ${card({ title: `Open tasks (${myTasks.length})`, flush: true, body: myTasks.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Task</th><th>Role</th><th>Client</th><th>Due</th><th>Status</th></tr></thead><tbody>
        ${myTasks.map((k) => html`<tr><td><a href="#/tasks/view/${k.id}">${k.title}</a></td><td>${k.assignedTo === id ? 'Assignee' : 'Reviewer'}</td><td>${ctx.clientName(k.clientId)}</td><td>${dueCell(k.dueDate)}</td><td>${statusBadge(k.status)}</td></tr>`)}</tbody></table></div>` : emptyState('No open tasks') })}
      ${card({ title: `Open compliance (${myCmp.length})`, flush: true, body: myCmp.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Due</th><th>Return</th><th>Client</th><th>Status</th></tr></thead><tbody>
        ${myCmp.map((c) => html`<tr><td>${dueCell(c.dueDate)}</td><td><a href="#/compliance/view/${c.id}">${c.type} ${c.period || ''}</a></td><td>${ctx.clientName(c.clientId)}</td><td>${statusBadge(c.status)}</td></tr>`)}</tbody></table></div>` : emptyState('No open compliance') })}
    </div>
    <div class="stack">
      ${card({ title: 'Details', body: dl([['Email', emp.email || ''], ['Mobile', emp.mobile || ''], ['Joined', fmtDate(emp.joinDate)], ['Notes', emp.notes || '']]) })}
      ${card({ title: `Clients (${myClients.length})`, flush: true, body: myClients.length ? html`<ul class="list">${myClients.map((c) => html`<li class="list__item"><a href="#/clients/${c.id}">${c.name}</a><span class="spacer"></span><span class="mono text-sm">${c.code}</span></li>`)}</ul>` : emptyState('No clients assigned') })}
    </div>
  </div>`;
}

async function deleteEmployee(id) {
  const emp = await db.require('employees', id, 'Employee');
  const refs = await findReferences('employees', id);
  const m = openModal({
    title: 'Delete employee',
    size: 'sm',
    body: refs.length
      ? html`<p>${emp.name} is linked to ${describeReferences(refs)}.</p><p>Mark the employee inactive to keep the history, or delete and leave those records unassigned.</p>`
      : html`<p>Delete ${emp.name} (${emp.code})? This cannot be undone.</p>`,
    footer: html`<button type="button" class="btn" data-action="modal-close">Cancel</button>
      ${refs.length ? html`<button type="button" class="btn" data-action="emp-inactive">Mark inactive</button>` : ''}
      <button type="button" class="btn btn--danger" data-action="emp-confirm-delete">${refs.length ? 'Delete and unassign' : 'Delete'}</button>`,
    actions: {
      'emp-inactive': async () => {
        await db.update('employees', id, { status: 'Inactive' });
        await logActivity('updated', `Employee ${emp.name} marked inactive`, { entityType: 'employee', entityId: id });
        m.close();
        toast('Employee marked inactive', 'success');
      },
      'emp-confirm-delete': async () => {
        await unlinkReferences('employees', id);
        await db.remove('employees', id);
        await logActivity('deleted', `Employee ${emp.name} (${emp.code}) deleted`, { entityType: 'employee', entityId: id });
        m.close();
        toast('Employee deleted', 'success');
        if (location.hash.includes(id)) navigate('employees');
      },
    },
  });
}

export default {
  key: 'employees',
  title: 'Employees',
  icon: 'badge',
  render: (route) => (route.segments[0] ? renderDetail(route.segments[0]) : renderList(route)),
  mount: (view, route) => { if (!route.segments[0]) mountList(view, route); },
  actions: {
    'emp-new': () => openEmployeeForm(),
    'emp-edit': async (e, el) => openEmployeeForm(await db.require('employees', el.dataset.id, 'Employee')),
    'emp-delete': (e, el) => deleteEmployee(el.dataset.id),
    'emp-export': () => exportCSV(ctx.rows || [], [
      { key: 'code', label: 'Employee ID' }, { key: 'name', label: 'Name' }, { key: 'role', label: 'Role' }, { key: 'email', label: 'Email' },
      { key: 'mobile', label: 'Mobile' }, { key: 'joinDate', label: 'Joining date' }, { key: 'status', label: 'Status' },
      { key: 'openTasks', label: 'Open tasks' }, { key: 'openCompliance', label: 'Open compliance' },
    ], `employees-${today()}.csv`),
  },
};
