/** Tasks: table, Kanban board, overdue list and per-task history. */

import { html, raw } from '../core/dom.js';
import { db } from '../data/db.js';
import { navigate } from '../core/router.js';
import { TASK_FIELDS, TASK_STATUS, TASK_PRIORITY } from '../data/models.js';
import { loadLookups } from '../services/lookups.js';
import { logActivity } from '../services/activity.js';
import { exportCSV } from '../services/csv.js';
import { createListView } from '../ui/listview.js';
import { openFormModal } from '../ui/form.js';
import { confirmDialog, promptDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, statusBadge, btn, iconBtn, tabs, dl, dueCell, card, emptyState } from '../ui/components.js';
import { fmtDate, fmtDateTime, today, nowISO } from '../core/utils.js';

let ctx = null;
let lv = null;

function historyEntry(text) {
  return { at: nowISO(), text };
}

function describeChanges(before, after, lk) {
  const out = [];
  if (before.status !== after.status) out.push(`Status ${before.status} to ${after.status}`);
  if (before.assignedTo !== after.assignedTo) out.push(`Assigned to ${lk.empName(after.assignedTo) || 'nobody'}`);
  if (before.reviewerId !== after.reviewerId) out.push(`Reviewer ${lk.empName(after.reviewerId) || 'removed'}`);
  if (before.dueDate !== after.dueDate) out.push(`Due date ${fmtDate(before.dueDate) || 'none'} to ${fmtDate(after.dueDate) || 'none'}`);
  if (before.priority !== after.priority) out.push(`Priority ${before.priority} to ${after.priority}`);
  if (before.title !== after.title) out.push('Title changed');
  if (before.description !== after.description) out.push('Description changed');
  return out;
}

export async function openTaskForm(existing = null, prefill = {}) {
  const lk = await loadLookups();
  return openFormModal({
    title: existing ? 'Edit task' : 'New task',
    size: 'lg',
    fields: TASK_FIELDS,
    values: existing ? { ...existing } : { status: 'To Do', priority: 'Medium', ...prefill },
    ctx: lk,
    onSubmit: async (data) => {
      if (existing) {
        const changes = describeChanges(existing, data, lk);
        const history = [...(existing.history || []), ...changes.map(historyEntry)];
        const patch = { ...data, history };
        if (data.status === 'Done' && existing.status !== 'Done') patch.completedAt = nowISO();
        await db.update('tasks', existing.id, patch);
        if (changes.length) await logActivity('task updated', `Task "${data.title}": ${changes.join(', ')}`, { entityType: 'task', entityId: existing.id, clientId: data.clientId });
      } else {
        const t = await db.create('tasks', { ...data, history: [historyEntry(`Created${data.assignedTo ? ` and assigned to ${lk.empName(data.assignedTo)}` : ''}`)] });
        await logActivity('task created', `Task "${t.title}" created${data.assignedTo ? ` for ${lk.empName(data.assignedTo)}` : ''}`, { entityType: 'task', entityId: t.id, clientId: t.clientId });
      }
      toast('Task saved', 'success');
    },
  });
}

async function setStatus(id, status) {
  const task = await db.require('tasks', id, 'Task');
  if (task.status === status) return;
  const patch = { status, history: [...(task.history || []), historyEntry(`Status ${task.status} to ${status}`)] };
  if (status === 'Done') patch.completedAt = nowISO();
  await db.update('tasks', id, patch);
  await logActivity('task updated', `Task "${task.title}": status ${task.status} to ${status}`, { entityType: 'task', entityId: id, clientId: task.clientId });
}

async function addNote(id) {
  const task = await db.require('tasks', id, 'Task');
  const note = await promptDialog({ title: 'Add note', label: 'Note', multiline: true, confirmText: 'Add' });
  if (!note) return;
  await db.update('tasks', id, { history: [...(task.history || []), historyEntry(`Note: ${note}`)] });
}

async function deleteTask(id) {
  const task = await db.require('tasks', id, 'Task');
  if (!(await confirmDialog({ title: 'Delete task', message: `Delete task "${task.title}"?`, confirmText: 'Delete', danger: true }))) return;
  await db.remove('tasks', id);
  await logActivity('task deleted', `Task "${task.title}" deleted`, { entityType: 'task', entityId: id, clientId: task.clientId });
  toast('Task deleted', 'success');
  if (location.hash.includes('/view/')) navigate('tasks');
}

/* ---------- Views ---------- */

function header(view, tasks) {
  const t = today();
  const overdue = tasks.filter((k) => k.status !== 'Done' && k.dueDate && k.dueDate < t).length;
  return html`${pageHeader({
    title: 'Tasks',
    subtitle: `${tasks.filter((k) => k.status !== 'Done').length} open${overdue ? `, ${overdue} overdue` : ''}`,
    actions: html`${btn('Export CSV', 'task-export', { iconName: 'download' })}${btn('New task', 'task-new', { primary: true, iconName: 'plus' })}`,
  })}${tabs([{ key: 'list', label: 'Table' }, { key: 'board', label: 'Board' }, { key: 'overdue', label: 'Overdue', count: overdue }], view, { hrefBase: '#/tasks/' })}`;
}

async function renderList(route) {
  ctx = await loadLookups();
  ctx.tasks = await db.list('tasks');
  const mode = route.segments[0] === 'overdue' ? 'overdue' : 'list';
  return html`${header(mode, ctx.tasks)}<section class="card"><div id="tasks-list"></div></section>`;
}

function mountList(view, route) {
  const t = today();
  const overdueMode = route.segments[0] === 'overdue';
  const rows = overdueMode ? ctx.tasks.filter((k) => k.status !== 'Done' && k.dueDate && k.dueDate < t) : ctx.tasks;
  lv = createListView(view.querySelector('#tasks-list'), {
    rows,
    syncUrl: true,
    initial: route.query,
    searchFields: ['title', 'description', (r) => ctx.clientName(r.clientId)],
    filters: [
      { key: 'q', type: 'search', placeholder: 'Search tasks or clients' },
      { key: 'status', type: 'select', label: 'Status', options: TASK_STATUS },
      { key: 'priority', type: 'select', label: 'Priorities', options: TASK_PRIORITY },
      { key: 'assignedTo', type: 'select', label: 'Assignees', options: ctx.employees.map((e) => ({ value: e.id, label: e.name })) },
      { key: 'reviewerId', type: 'select', label: 'Reviewers', options: ctx.employees.map((e) => ({ value: e.id, label: e.name })) },
      ...(overdueMode ? [] : [{ key: 'overdue', type: 'checkbox', label: 'Overdue only' }, { key: 'hideDone', type: 'checkbox', label: 'Hide done' }]),
    ],
    filterFn: (r, f) => (!f.status || r.status === f.status)
      && (!f.priority || r.priority === f.priority)
      && (!f.assignedTo || r.assignedTo === f.assignedTo)
      && (!f.reviewerId || r.reviewerId === f.reviewerId)
      && (!f.overdue || (r.status !== 'Done' && r.dueDate && r.dueDate < t))
      && (!f.hideDone || r.status !== 'Done'),
    defaultSort: { key: 'dueDate', dir: 'asc' },
    columns: [
      { key: 'title', label: 'Task', render: (r) => html`<a class="cell-title" href="#/tasks/view/${r.id}">${r.title}</a>${r.clientId ? html`<div class="cell-sub">${ctx.clientName(r.clientId)}</div>` : ''}` },
      { key: 'assignedTo', label: 'Assigned', sort: (r) => ctx.empName(r.assignedTo), render: (r) => ctx.empName(r.assignedTo) },
      { key: 'reviewerId', label: 'Reviewer', sort: (r) => ctx.empName(r.reviewerId), render: (r) => ctx.empName(r.reviewerId) },
      { key: 'priority', label: 'Priority', sort: (r) => TASK_PRIORITY.indexOf(r.priority), render: (r) => statusBadge(r.priority) },
      { key: 'dueDate', label: 'Due', render: (r) => dueCell(r.dueDate, r.status === 'Done') },
      {
        key: 'status', label: 'Status',
        render: (r) => html`<select class="select" style="height:28px;font-size:12px;min-width:120px" data-change="task-status" data-id="${r.id}" aria-label="Status">${TASK_STATUS.map((s) => html`<option${s === r.status ? raw(' selected') : ''}>${s}</option>`)}</select>`,
      },
      { key: 'actions', label: '', sort: false, cls: 'actions', render: (r) => html`${iconBtn('edit', 'task-edit', 'Edit', `data-id="${r.id}"`)}${iconBtn('trash', 'task-delete', 'Delete', `data-id="${r.id}"`)}` },
    ],
    onRowClick: (r) => navigate(`tasks/view/${r.id}`),
    emptyTitle: overdueMode ? 'No overdue tasks' : 'No tasks yet',
    emptyText: overdueMode ? '' : 'Create tasks and assign them to employees and reviewers.',
    emptyAction: overdueMode ? '' : btn('New task', 'task-new', { primary: true }),
  });
  if (route.query.new === '1') openTaskForm(null, { clientId: route.query.client || '' });
}

async function renderBoard() {
  ctx = await loadLookups();
  ctx.tasks = await db.list('tasks');
  const t = today();
  const order = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
  return html`${header('board', ctx.tasks)}
  <div class="kanban" id="kanban">${TASK_STATUS.map((st) => {
    const items = ctx.tasks.filter((k) => k.status === st).sort((a, b) => (order[a.priority] ?? 9) - (order[b.priority] ?? 9) || (a.dueDate || '9').localeCompare(b.dueDate || '9'));
    return html`<div class="kanban__col" data-status="${st}">
      <div class="kanban__head"><span>${st}</span><span class="text-muted">${items.length}</span></div>
      <div class="kanban__body">${items.map((k) => html`<article class="kcard" draggable="true" data-id="${k.id}">
        <div class="kcard__title"><a href="#/tasks/view/${k.id}">${k.title}</a></div>
        <div class="kcard__meta">${statusBadge(k.priority)}${k.dueDate ? html`<span class="${k.status !== 'Done' && k.dueDate < t ? 'text-danger' : ''}">${fmtDate(k.dueDate)}</span>` : ''}</div>
        <div class="kcard__meta">${[ctx.clientName(k.clientId), ctx.empName(k.assignedTo)].filter(Boolean).join(' | ')}</div>
        <select class="select" data-change="task-status" data-id="${k.id}" aria-label="Move to">${TASK_STATUS.map((s) => html`<option${s === k.status ? raw(' selected') : ''}>${s}</option>`)}</select>
      </article>`)}</div>
    </div>`;
  })}</div>`;
}

function mountBoard(view) {
  const board = view.querySelector('#kanban');
  if (!board) return;
  let dragId = null;
  board.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.kcard');
    if (!card) return;
    dragId = card.dataset.id;
    card.classList.add('is-dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });
  board.addEventListener('dragend', (e) => { e.target.closest('.kcard')?.classList.remove('is-dragging'); board.querySelectorAll('.is-over').forEach((c) => c.classList.remove('is-over')); });
  board.addEventListener('dragover', (e) => {
    const col = e.target.closest('.kanban__col');
    if (!col || !dragId) return;
    e.preventDefault();
    board.querySelectorAll('.is-over').forEach((c) => c !== col && c.classList.remove('is-over'));
    col.classList.add('is-over');
  });
  board.addEventListener('drop', async (e) => {
    const col = e.target.closest('.kanban__col');
    if (!col || !dragId) return;
    e.preventDefault();
    const id = dragId;
    dragId = null;
    col.classList.remove('is-over');
    try { await setStatus(id, col.dataset.status); } catch (err) { toast(err.message, 'error'); }
  });
}

async function renderDetail(id) {
  const task = await db.get('tasks', id);
  if (!task) return emptyState('Task not found', '', html`<a class="btn" href="#/tasks">Back to tasks</a>`);
  ctx = await loadLookups();
  const cmp = task.complianceId ? ctx.compliance.find((c) => c.id === task.complianceId) : null;
  return html`${pageHeader({
    breadcrumb: html`<a href="#/tasks">Tasks</a>`,
    title: task.title,
    subtitle: html`${statusBadge(task.status)} ${statusBadge(task.priority)}`,
    actions: html`${btn('Add note', 'task-note', { attrs: `data-id="${id}"` })}${btn('Edit', 'task-edit', { iconName: 'edit', attrs: `data-id="${id}"` })}${btn('Delete', 'task-delete', { danger: true, iconName: 'trash', attrs: `data-id="${id}"` })}`,
  })}
  <div class="grid grid--main-side">
    ${card({ title: 'Details', body: dl([
      ['Status', html`<select class="select" style="max-width:200px" data-change="task-status" data-id="${id}" aria-label="Status">${TASK_STATUS.map((s) => html`<option${s === task.status ? raw(' selected') : ''}>${s}</option>`)}</select>`],
      ['Client', task.clientId ? html`<a href="#/clients/${task.clientId}">${ctx.clientName(task.clientId)}</a>` : ''],
      ['Compliance', cmp ? html`<a href="#/compliance/view/${cmp.id}">${cmp.type} ${cmp.period || ''} (${cmp.financialYear})</a>` : ''],
      ['Assigned to', ctx.empName(task.assignedTo)], ['Reviewer', ctx.empName(task.reviewerId)],
      ['Due date', dueCell(task.dueDate, task.status === 'Done')], ['Completed', fmtDateTime(task.completedAt)],
      ['Description', task.description ? html`<span style="white-space:pre-wrap">${task.description}</span>` : ''],
      ['Created', fmtDateTime(task.createdAt)],
    ]) })}
    ${card({ title: 'Task history', body: (task.history || []).length ? html`<ul class="history">${[...task.history].reverse().map((h) => html`<li><div>${h.text}</div><div class="text-muted">${fmtDateTime(h.at)}</div></li>`)}</ul>` : emptyState('No history') })}
  </div>`;
}

export default {
  key: 'tasks',
  title: 'Tasks',
  icon: 'tasks',
  render: (route) => {
    const s = route.segments[0];
    if (s === 'view') return renderDetail(route.segments[1]);
    if (s === 'board') return renderBoard();
    return renderList(route);
  },
  mount: (view, route) => {
    const s = route.segments[0];
    if (s === 'board') mountBoard(view);
    else if (s !== 'view') mountList(view, route);
  },
  actions: {
    'task-new': () => openTaskForm(),
    'task-edit': async (e, el) => openTaskForm(await db.require('tasks', el.dataset.id, 'Task')),
    'task-delete': (e, el) => deleteTask(el.dataset.id),
    'task-note': (e, el) => addNote(el.dataset.id),
    'task-export': () => {
      const rows = lv ? lv.getFiltered() : ctx.tasks || [];
      exportCSV(rows, [
        { key: 'title', label: 'Title' }, { key: 'client', label: 'Client', get: (r) => ctx.clientName(r.clientId) },
        { key: 'assignedTo', label: 'Assigned', get: (r) => ctx.empName(r.assignedTo) }, { key: 'reviewerId', label: 'Reviewer', get: (r) => ctx.empName(r.reviewerId) },
        { key: 'priority', label: 'Priority' }, { key: 'dueDate', label: 'Due date' }, { key: 'status', label: 'Status' }, { key: 'description', label: 'Description' },
      ], `tasks-${today()}.csv`);
    },
  },
  changes: {
    'task-status': async (e, el) => { await setStatus(el.dataset.id, el.value); toast(`Moved to ${el.value}`, 'success'); },
  },
};
