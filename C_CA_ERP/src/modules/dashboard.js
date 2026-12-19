/** Dashboard: live figures computed from stored records. */

import { html } from '../core/dom.js';
import { db } from '../data/db.js';
import { getSettings } from '../services/settings.js';
import { recentActivities } from '../services/activity.js';
import { pageHeader, stat, statusBadge, emptyState, dueCell } from '../ui/components.js';
import { barChart } from '../ui/chart.js';
import { today, addDays, money, moneyShort, num, fmtDateTime, MONTHS, relativeDays } from '../core/utils.js';
import { COMPLIANCE_CATEGORIES, COMPLIANCE_DONE, TASK_STATUS } from '../data/models.js';

async function render() {
  const t = today();
  const week = addDays(t, 7);
  const [clients, leads, compliance, tasks, documents, invoices, payments, employees] = await Promise.all([
    db.list('clients'), db.list('leads'), db.list('compliance'), db.list('tasks'),
    db.list('documents'), db.list('invoices'), db.list('payments'), db.list('employees'),
  ]);
  const activities = await recentActivities(12);
  const s = getSettings();
  const cname = new Map(clients.map((c) => [c.id, c.name]));

  const openCompliance = compliance.filter((c) => !COMPLIANCE_DONE.includes(c.status));
  const overdueCompliance = openCompliance.filter((c) => c.dueDate && c.dueDate < t);
  const upcoming = openCompliance.filter((c) => c.dueDate && c.dueDate >= t && c.dueDate <= week);
  const openTasks = tasks.filter((k) => k.status !== 'Done');
  const overdueTasks = openTasks.filter((k) => k.dueDate && k.dueDate < t);
  const pendingDocs = documents.filter((d) => d.status === 'Pending');
  const outstanding = invoices.filter((i) => ['Unpaid', 'Partially Paid'].includes(i.status));
  const outstandingTotal = outstanding.reduce((sum, i) => sum + num(i.balance), 0);
  const monthKey = t.slice(0, 7);
  const monthCollections = payments.filter((p) => (p.date || '').startsWith(monthKey)).reduce((sum, p) => sum + num(p.amount), 0);

  // Collections for the last 12 months
  const now = new Date();
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months.push({ key, label: MONTHS[d.getMonth()], year: d.getFullYear(), value: 0 });
  }
  const mIndex = new Map(months.map((m) => [m.key, m]));
  for (const p of payments) {
    const m = mIndex.get((p.date || '').slice(0, 7));
    if (m) m.value += num(p.amount);
  }
  const yearTotal = months.reduce((sum, m) => sum + m.value, 0);

  const deadlines = [...overdueCompliance, ...upcoming, ...openCompliance.filter((c) => c.dueDate > week && c.dueDate <= addDays(t, 30))]
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)).slice(0, 12);

  const setupSteps = [
    { done: !!s.firm.name, label: 'Enter firm details', href: '#/settings/firm' },
    { done: employees.length > 0, label: 'Add employees', href: '#/employees' },
    { done: s.services.length > 0, label: 'Set up the service catalogue', href: '#/billing/services' },
    { done: clients.length > 0, label: 'Add the first client', href: '#/clients?new=1' },
    { done: !!s.backup.lastBackupAt, label: 'Export a first backup', href: '#/settings/data' },
  ];
  const setupPending = setupSteps.some((x) => !x.done);

  return html`
    ${pageHeader({ title: 'Dashboard', subtitle: `${s.firm.name || 'Your firm'} | ${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}` })}

    ${setupPending ? html`<div class="card mb-16"><div class="card__header"><h2>Getting started</h2></div>
      <ul class="list">${setupSteps.map((x) => html`<li class="list__item">
        <span class="badge ${x.done ? 'badge--success' : ''}">${x.done ? 'Done' : 'To do'}</span>
        <div class="list__main"><a href="${x.href}">${x.label}</a></div></li>`)}</ul></div>` : ''}

    <div class="stats">
      ${stat({ label: 'Total clients', value: clients.length, href: '#/clients' })}
      ${stat({ label: 'Active clients', value: clients.filter((c) => c.status !== 'Inactive').length, href: '#/clients?status=Active' })}
      ${stat({ label: 'New leads', value: leads.filter((l) => l.status === 'New').length, href: '#/leads?status=New' })}
      ${stat({ label: 'Pending compliance', value: openCompliance.length, href: '#/compliance/all?open=1' })}
      ${stat({ label: 'Due in 7 days', value: upcoming.length, href: '#/compliance/all?due=week', tone: upcoming.length ? 'warning' : '' })}
      ${stat({ label: 'Overdue work', value: overdueCompliance.length + overdueTasks.length, hint: `${overdueCompliance.length} compliance, ${overdueTasks.length} tasks`, href: '#/compliance/all?overdue=1', tone: overdueCompliance.length + overdueTasks.length ? 'danger' : '' })}
      ${stat({ label: 'Pending documents', value: pendingDocs.length, href: '#/documents?status=Pending' })}
      ${stat({ label: 'Outstanding invoices', value: moneyShort(outstandingTotal), hint: `${outstanding.length} invoices`, href: '#/billing?status=open' })}
      ${stat({ label: 'Collections this month', value: moneyShort(monthCollections), href: '#/billing/payments' })}
    </div>

    <div class="grid grid--main-side">
      <div class="stack">
        <section class="card">
          <div class="card__header"><h2>Upcoming and overdue deadlines</h2><a class="btn btn--sm" href="#/calendar">Calendar</a></div>
          <div class="card__body card__body--flush">
            ${deadlines.length ? html`<div class="table-wrap"><table class="table">
              <thead><tr><th>Due</th><th>Compliance</th><th>Client</th><th>Status</th></tr></thead>
              <tbody>${deadlines.map((c) => html`<tr>
                <td>${dueCell(c.dueDate)} <span class="cell-sub">${relativeDays(c.dueDate)}</span></td>
                <td><a href="#/compliance/view/${c.id}">${c.type}</a> <span class="cell-sub">${c.period || ''}</span></td>
                <td>${cname.get(c.clientId) || ''}</td>
                <td>${statusBadge(c.status)}</td></tr>`)}</tbody></table></div>`
              : emptyState('No deadlines in the next 30 days', 'Compliance records with due dates appear here.')}
          </div>
        </section>

        <section class="card">
          <div class="card__header"><h2>Collections, last 12 months</h2><span class="text-muted text-sm">Total ${money(yearTotal)}</span></div>
          <div class="card__body">
            ${payments.length ? barChart(months.map((m) => ({ label: m.label, value: Math.round(m.value * 100) / 100, tip: `${m.label} ${m.year}: ${money(m.value)}` })), { format: (v) => money(v), axisFormat: (v) => moneyShort(v), caption: 'Collections by month' })
              : emptyState('No payments recorded yet', 'Payments recorded against invoices build this chart.')}
          </div>
        </section>

        <section class="card">
          <div class="card__header"><h2>Compliance overview</h2><a class="btn btn--sm" href="#/compliance/all">Open compliance</a></div>
          <div class="card__body card__body--flush"><div class="table-wrap"><table class="table">
            <thead><tr><th>Category</th><th class="num">Open</th><th class="num">Due in 7 days</th><th class="num">Overdue</th><th class="num">Filed / completed</th><th style="width:30%">Progress</th></tr></thead>
            <tbody>${COMPLIANCE_CATEGORIES.map((cat) => {
              const all = compliance.filter((c) => c.category === cat.value);
              const done = all.filter((c) => COMPLIANCE_DONE.includes(c.status)).length;
              const open = all.length - done;
              const od = all.filter((c) => !COMPLIANCE_DONE.includes(c.status) && c.dueDate && c.dueDate < t).length;
              const soon = all.filter((c) => !COMPLIANCE_DONE.includes(c.status) && c.dueDate >= t && c.dueDate <= week).length;
              const pct = all.length ? Math.round((done / all.length) * 100) : 0;
              return html`<tr>
                <td><a href="#/compliance/${cat.value.toLowerCase()}">${cat.label}</a></td>
                <td class="num">${open}</td><td class="num">${soon}</td>
                <td class="num ${od ? 'text-danger' : ''}">${od}</td><td class="num">${done}</td>
                <td><div class="row"><div class="progress" style="flex:1"><div class="progress__bar${od ? ' progress__bar--danger' : ''}" style="width:${pct}%"></div></div><span class="text-sm text-muted">${pct}%</span></div></td>
              </tr>`;
            })}</tbody></table></div></div>
        </section>
      </div>

      <div class="stack">
        <section class="card">
          <div class="card__header"><h2>Task summary</h2><a class="btn btn--sm" href="#/tasks/board">Board</a></div>
          <div class="card__body">
            ${tasks.length ? html`<div class="stack">${TASK_STATUS.map((st) => {
              const n = tasks.filter((k) => k.status === st).length;
              const pct = Math.round((n / tasks.length) * 100);
              return html`<div><div class="row text-sm"><a href="#/tasks?status=${encodeURIComponent(st)}">${st}</a><span class="spacer"></span><strong>${n}</strong></div>
                <div class="progress mt-8"><div class="progress__bar${st === 'Blocked' ? ' progress__bar--danger' : ''}" style="width:${pct}%"></div></div></div>`;
            })}
            ${overdueTasks.length ? html`<div class="alert alert--danger">${overdueTasks.length} task(s) overdue. <a href="#/tasks?overdue=1">View</a></div>` : ''}</div>`
              : emptyState('No tasks yet', '', html`<a class="btn btn--sm" href="#/tasks?new=1">Create task</a>`)}
          </div>
        </section>

        <section class="card">
          <div class="card__header"><h2>Recent activity</h2></div>
          <div class="card__body card__body--flush">
            ${activities.length ? html`<ul class="list">${activities.map((a) => html`<li class="list__item">
              <div class="list__main"><div>${a.message}</div><div class="list__meta">${fmtDateTime(a.at)}</div></div></li>`)}</ul>`
              : emptyState('No activity yet', 'Changes you make are recorded here.')}
          </div>
        </section>
      </div>
    </div>`;
}

export default { key: 'dashboard', title: 'Dashboard', icon: 'dashboard', render };
