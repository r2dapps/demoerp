import { EMPLOYEE_ROLES, STORES, TASK_PRIORITIES, TASK_STATUSES } from '../core/constants.js';
import { getErrorMessage } from '../core/errors.js';
import {
  escapeHtml,
  formatDateIN,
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

export async function renderTasks(container) {
  let tab = 'table'; // table | kanban | overdue | employees | workload

  const render = async () => {
    const [tasks, employees, clients, compliance] = await Promise.all([
      dataService.getAll(STORES.TASKS),
      dataService.getAll(STORES.EMPLOYEES),
      dataService.getAll(STORES.CLIENTS),
      dataService.getAll(STORES.COMPLIANCE),
    ]);
    const empMap = new Map(employees.map((e) => [e.id, e.name]));
    const clientMap = new Map(clients.map((c) => [c.id, c.name]));
    const compMap = new Map(compliance.map((r) => [r.id, `${r.category} — ${r.formOrTitle}`]));
    const today = todayIST();
    const overdueTasks = tasks.filter((t) => t.dueDate && t.dueDate < today && t.status !== 'completed');

    container.innerHTML = `
      <div class="tabs">
        <button type="button" class="tab-btn ${tab === 'table' ? 'active' : ''}" data-ttab="table">Tasks Table (${tasks.length})</button>
        <button type="button" class="tab-btn ${tab === 'kanban' ? 'active' : ''}" data-ttab="kanban">Kanban Board</button>
        <button type="button" class="tab-btn ${tab === 'overdue' ? 'active' : ''}" data-ttab="overdue">Overdue (${overdueTasks.length})</button>
        <button type="button" class="tab-btn ${tab === 'workload' ? 'active' : ''}" data-ttab="workload">Workload</button>
        <button type="button" class="tab-btn ${tab === 'employees' ? 'active' : ''}" data-ttab="employees">Employees (${employees.length})</button>
      </div>
      <div class="toolbar">
        <div class="toolbar-group"></div>
        <div class="toolbar-group">
          <button type="button" class="btn" id="add-emp-btn">Add Employee</button>
          <button type="button" class="btn btn-primary" id="add-task-btn">Add Task</button>
        </div>
      </div>
      <div id="tasks-body"></div>
    `;

    const body = container.querySelector('#tasks-body');
    if (tab === 'table' || tab === 'overdue') {
      const list = (tab === 'overdue' ? overdueTasks : tasks)
        .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
      body.innerHTML = `<div class="panel"><div class="table-wrap">${
        list.length === 0
          ? renderEmptyState(tab === 'overdue' ? 'No overdue tasks.' : 'No tasks created yet.', tab === 'overdue' ? '' : 'Add Task', 'data-empty-add-task')
          : `<table class="data-table">
              <thead><tr><th>Title</th><th>Client</th><th>Assigned</th><th>Reviewer</th><th>Priority</th><th>Due Date</th><th>Status</th><th class="actions-cell">Actions</th></tr></thead>
              <tbody>
                ${list.map((t) => {
                  const isOd = t.dueDate && t.dueDate < today && t.status !== 'completed';
                  return `<tr class="${isOd ? 'row-overdue' : ''}">
                    <td class="fw-600">${escapeHtml(t.title)}${t.complianceId ? `<div class="text-muted" style="font-size:11px;">${escapeHtml(compMap.get(t.complianceId) || '')}</div>` : ''}</td>
                    <td>${escapeHtml(clientMap.get(t.clientId) || '—')}</td>
                    <td>${escapeHtml(empMap.get(t.assignedEmployeeId) || '—')}</td>
                    <td>${escapeHtml(empMap.get(t.reviewerId) || '—')}</td>
                    <td>${statusPill(labelFromOptions(TASK_PRIORITIES, t.priority), t.priority === 'urgent' || t.priority === 'high' ? 'danger' : t.priority === 'medium' ? 'warning' : 'neutral')}</td>
                    <td>${escapeHtml(formatDateIN(t.dueDate))}</td>
                    <td>${statusPill(labelFromOptions(TASK_STATUSES, t.status), t.status === 'completed' ? 'success' : t.status === 'review' ? 'info' : 'accent')}</td>
                    <td class="actions-cell">
                      <button type="button" class="btn btn-sm" data-edit-task="${t.id}">Edit</button>
                      <button type="button" class="btn btn-sm btn-danger" data-del-task="${t.id}">Delete</button>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>`
      }</div></div>`;
    } else if (tab === 'kanban') {
      body.innerHTML = `<div class="kanban-board">
        ${TASK_STATUSES.map((st) => {
          const colTasks = tasks.filter((t) => t.status === st.value);
          return `<div class="kanban-col">
            <div class="kanban-col-header"><span>${escapeHtml(st.label)}</span><span>${colTasks.length}</span></div>
            ${colTasks.map((t) => `
              <div class="kanban-card">
                <div class="kanban-card-title">${escapeHtml(t.title)}</div>
                <div class="kanban-card-meta">
                  <span>${escapeHtml(empMap.get(t.assignedEmployeeId) || 'Unassigned')}</span>
                  <span>${escapeHtml(formatDateIN(t.dueDate))}</span>
                </div>
                <div class="flex justify-between items-center gap-2">
                  <select class="select" style="height:26px;font-size:11px;" data-move-task="${t.id}">
                    ${selectOptionsHtml(TASK_STATUSES, t.status, null)}
                  </select>
                  <button type="button" class="btn btn-sm" data-edit-task="${t.id}">Edit</button>
                </div>
              </div>
            `).join('')}
          </div>`;
        }).join('')}
      </div>`;
      body.querySelectorAll('[data-move-task]').forEach((sel) => {
        sel.addEventListener('change', async (e) => {
          await dataService.saveTask({ status: e.target.value }, sel.dataset.moveTask);
          showToast('Task status updated.', 'success');
          render();
        });
      });
    } else if (tab === 'workload') {
      body.innerHTML = `<div class="panel"><div class="table-wrap">${
        employees.length === 0
          ? renderEmptyState('No employees added yet.', 'Add Employee', 'data-empty-add-emp')
          : `<table class="data-table">
              <thead><tr><th>Employee</th><th>Role</th><th class="num">Open Tasks</th><th class="num">In Review</th><th class="num">Overdue</th><th class="num">Completed</th></tr></thead>
              <tbody>
                ${employees.map((emp) => {
                  const mine = tasks.filter((t) => t.assignedEmployeeId === emp.id);
                  return `<tr>
                    <td class="fw-600">${escapeHtml(emp.name)}</td>
                    <td>${escapeHtml(emp.role)}</td>
                    <td class="num">${mine.filter((t) => t.status === 'todo' || t.status === 'in_progress').length}</td>
                    <td class="num">${mine.filter((t) => t.status === 'review').length}</td>
                    <td class="num text-danger">${mine.filter((t) => t.dueDate && t.dueDate < today && t.status !== 'completed').length}</td>
                    <td class="num text-success">${mine.filter((t) => t.status === 'completed').length}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>`
      }</div></div>`;
    } else if (tab === 'employees') {
      body.innerHTML = `<div class="panel"><div class="table-wrap">${
        employees.length === 0
          ? renderEmptyState('No employees added yet.', 'Add Employee', 'data-empty-add-emp')
          : `<table class="data-table">
              <thead><tr><th>Code</th><th>Name</th><th>Role</th><th>Mobile</th><th>Email</th><th>Status</th><th class="actions-cell">Actions</th></tr></thead>
              <tbody>
                ${employees.map((e) => `
                  <tr>
                    <td class="mono">${escapeHtml(e.employeeCode)}</td>
                    <td class="fw-600">${escapeHtml(e.name)}</td>
                    <td>${escapeHtml(e.role)}</td>
                    <td class="mono">${escapeHtml(e.mobile || '—')}</td>
                    <td>${escapeHtml(e.email || '—')}</td>
                    <td>${statusPill(e.status, e.status === 'active' ? 'success' : 'neutral')}</td>
                    <td class="actions-cell">
                      <button type="button" class="btn btn-sm" data-edit-emp="${e.id}">Edit</button>
                      <button type="button" class="btn btn-sm btn-danger" data-del-emp="${e.id}">Delete</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>`
      }</div></div>`;
    }

    container.querySelector('#add-task-btn')?.addEventListener('click', () => openTaskModal(null, render));
    container.querySelector('[data-empty-add-task]')?.addEventListener('click', () => openTaskModal(null, render));
    container.querySelector('#add-emp-btn')?.addEventListener('click', () => openEmployeeModal(null, render));
    container.querySelector('[data-empty-add-emp]')?.addEventListener('click', () => openEmployeeModal(null, render));
  };

  const onClick = async (e) => {
    const tbtn = e.target.closest('[data-ttab]');
    if (tbtn) { tab = tbtn.dataset.ttab; render(); return; }
    const et = e.target.closest('[data-edit-task]');
    if (et) { openTaskModal(await dataService.get(STORES.TASKS, et.dataset.editTask), render); return; }
    const dt = e.target.closest('[data-del-task]');
    if (dt) {
      if (!(await confirmDialog({ title: 'Delete Task', message: 'Delete this task?', confirmLabel: 'Delete', danger: true }))) return;
      await dataService.deleteTask(dt.dataset.delTask);
      showToast('Task deleted.', 'success');
      render();
      return;
    }
    const ee = e.target.closest('[data-edit-emp]');
    if (ee) { openEmployeeModal(await dataService.get(STORES.EMPLOYEES, ee.dataset.editEmp), render); return; }
    const de = e.target.closest('[data-del-emp]');
    if (de) {
      if (!(await confirmDialog({ title: 'Remove Employee', message: 'Remove this employee?', confirmLabel: 'Remove', danger: true }))) return;
      await dataService.deleteEmployee(de.dataset.delEmp);
      showToast('Employee removed.', 'success');
      render();
    }
  };

  container.addEventListener('click', onClick);
  await render();
  return () => container.removeEventListener('click', onClick);
}

async function openTaskModal(existing, onSaved) {
  const [clients, compliance, employees] = await Promise.all([
    dataService.getAll(STORES.CLIENTS),
    dataService.getAll(STORES.COMPLIANCE),
    dataService.getAll(STORES.EMPLOYEES),
  ]);
  const clientOpts = clients.map((c) => ({ value: c.id, label: c.name }));
  const compOpts = compliance.map((r) => ({ value: r.id, label: `${r.category} — ${r.formOrTitle}` }));
  const empOpts = employees.filter((e) => e.status === 'active').map((e) => ({ value: e.id, label: `${e.name} (${e.role})` }));

  const close = openModal({
    title: existing ? 'Edit Task' : 'Add Task',
    bodyHtml: `
      <form id="task-form" class="form-grid" novalidate>
        <div class="form-field full"><label class="form-label">Title <span class="req">*</span></label><input class="input" name="title" value="${escapeHtml(existing?.title || '')}"></div>
        <div class="form-field"><label class="form-label">Client</label><select class="select" name="clientId">${selectOptionsHtml(clientOpts, existing?.clientId || '', 'None')}</select></div>
        <div class="form-field"><label class="form-label">Compliance Record</label><select class="select" name="complianceId">${selectOptionsHtml(compOpts, existing?.complianceId || '', 'None')}</select></div>
        <div class="form-field"><label class="form-label">Assigned Employee</label><select class="select" name="assignedEmployeeId">${selectOptionsHtml(empOpts, existing?.assignedEmployeeId || '', 'Unassigned')}</select></div>
        <div class="form-field"><label class="form-label">Reviewer</label><select class="select" name="reviewerId">${selectOptionsHtml(empOpts, existing?.reviewerId || '', 'None')}</select></div>
        <div class="form-field"><label class="form-label">Priority</label><select class="select" name="priority">${selectOptionsHtml(TASK_PRIORITIES, existing?.priority || 'medium', null)}</select></div>
        <div class="form-field"><label class="form-label">Status</label><select class="select" name="status">${selectOptionsHtml(TASK_STATUSES, existing?.status || 'todo', null)}</select></div>
        <div class="form-field"><label class="form-label">Due Date</label><input class="input" type="date" name="dueDate" value="${escapeHtml(existing?.dueDate || '')}"></div>
        <div class="form-field full"><label class="form-label">Description</label><textarea class="textarea" name="description">${escapeHtml(existing?.description || '')}</textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save Task</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const form = modal.querySelector('#task-form');
        const payload = Object.fromEntries(new FormData(form).entries());
        try {
          await dataService.saveTask(payload, existing?.id || null);
          close();
          showToast(existing ? 'Task updated.' : 'Task created.', 'success');
          if (onSaved) onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}

function openEmployeeModal(existing, onSaved) {
  const close = openModal({
    title: existing ? 'Edit Employee' : 'Add Employee',
    bodyHtml: `
      <form id="emp-form" class="form-grid" novalidate>
        <div class="form-field"><label class="form-label">Name <span class="req">*</span></label><input class="input" name="name" value="${escapeHtml(existing?.name || '')}"></div>
        <div class="form-field"><label class="form-label">Role</label><select class="select" name="role">${selectOptionsHtml(EMPLOYEE_ROLES, existing?.role || 'Article Assistant', null)}</select></div>
        <div class="form-field"><label class="form-label">Mobile</label><input class="input mono" name="mobile" value="${escapeHtml(existing?.mobile || '')}"></div>
        <div class="form-field"><label class="form-label">Email</label><input class="input" type="email" name="email" value="${escapeHtml(existing?.email || '')}"></div>
        <div class="form-field"><label class="form-label">Department</label><input class="input" name="department" value="${escapeHtml(existing?.department || '')}"></div>
        <div class="form-field"><label class="form-label">Status</label><select class="select" name="status">${selectOptionsHtml(['active', 'inactive'], existing?.status || 'active', null)}</select></div>
        <div class="form-field full"><label class="form-label">Notes</label><textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save Employee</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const form = modal.querySelector('#emp-form');
        const payload = Object.fromEntries(new FormData(form).entries());
        try {
          await dataService.saveEmployee(payload, existing?.id || null);
          close();
          showToast(existing ? 'Employee updated.' : 'Employee added.', 'success');
          if (onSaved) onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}
