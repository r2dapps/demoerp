import { CLOSED_COMPLIANCE_STATUSES, STORES } from '../core/constants.js';
import {
  daysDiffFromTodayIST,
  escapeHtml,
  formatCurrencyIN,
  formatDateIN,
  formatDateTimeIN,
  round2,
  todayIST,
} from '../core/utils.js';
import { dataService } from '../db/dataService.js';
import { renderBarChart, renderHorizontalBreakdown } from '../ui/charts.js';
import { renderEmptyState, statusPill } from '../ui/components.js';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function renderDashboard(container, { navigate }) {
  const [clients, leads, compliance, documents, tasks, invoices, payments, activities] = await Promise.all([
    dataService.getAll(STORES.CLIENTS),
    dataService.getAll(STORES.LEADS),
    dataService.getAll(STORES.COMPLIANCE),
    dataService.getAll(STORES.DOCUMENTS),
    dataService.getAll(STORES.TASKS),
    dataService.getAll(STORES.INVOICES),
    dataService.getAll(STORES.PAYMENTS),
    dataService.getAll(STORES.ACTIVITIES),
  ]);

  const clientMap = new Map(clients.map((c) => [c.id, c.name]));
  const today = todayIST();
  const thisMonth = today.slice(0, 7);

  const activeClients = clients.filter((c) => c.status === 'active').length;
  const newLeads = leads.filter((l) => l.status === 'new').length;
  const pendingCompliance = compliance.filter((c) => !CLOSED_COMPLIANCE_STATUSES.includes(c.status)).length;
  const upcomingDeadlinesList = compliance
    .filter((c) => c.dueDate && !CLOSED_COMPLIANCE_STATUSES.includes(c.status) && daysDiffFromTodayIST(c.dueDate) >= 0 && daysDiffFromTodayIST(c.dueDate) <= 30)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const overdueCompliance = compliance.filter((c) => c.dueDate && c.dueDate < today && !CLOSED_COMPLIANCE_STATUSES.includes(c.status)).length;
  const overdueTasks = tasks.filter((t) => t.dueDate && t.dueDate < today && t.status !== 'completed').length;
  const overdueWork = overdueCompliance + overdueTasks;
  const pendingDocs = documents.filter((d) => d.verificationStatus === 'pending').length;
  const outstandingAmount = round2(invoices.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + (Number(i.balanceAmount) || 0), 0));
  const monthlyCollections = round2(payments.filter((p) => (p.paymentDate || '').startsWith(thisMonth)).reduce((s, p) => s + (Number(p.amount) || 0), 0));

  // Last 6 months collections chart (IST)
  const [yr, mo] = thisMonth.split('-').map(Number);
  const revenueSeries = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(yr, mo - 1 - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const sum = round2(payments.filter((p) => (p.paymentDate || '').startsWith(key)).reduce((s, p) => s + (Number(p.amount) || 0), 0));
    revenueSeries.push({ label: `${MONTH_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, value: sum });
  }

  const recentActivities = [...activities]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);

  const compBreakdown = [
    { label: 'GST', value: compliance.filter((c) => c.category === 'GST').length, variant: '' },
    { label: 'ITR', value: compliance.filter((c) => c.category === 'ITR').length, variant: '' },
    { label: 'TDS', value: compliance.filter((c) => c.category === 'TDS').length, variant: 'warning' },
    { label: 'ROC / MCA', value: compliance.filter((c) => c.category === 'ROC_MCA').length, variant: 'warning' },
  ];

  const taskSummary = {
    todo: tasks.filter((t) => t.status === 'todo').length,
    in_progress: tasks.filter((t) => t.status === 'in_progress').length,
    review: tasks.filter((t) => t.status === 'review').length,
    completed: tasks.filter((t) => t.status === 'completed').length,
  };

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Total Clients</div><div class="kpi-value">${clients.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Active Clients</div><div class="kpi-value accent">${activeClients}</div></div>
      <div class="kpi-card"><div class="kpi-label">New Leads</div><div class="kpi-value">${newLeads}</div></div>
      <div class="kpi-card"><div class="kpi-label">Pending Compliance</div><div class="kpi-value">${pendingCompliance}</div></div>
      <div class="kpi-card"><div class="kpi-label">Upcoming Deadlines (30d)</div><div class="kpi-value">${upcomingDeadlinesList.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Overdue Work</div><div class="kpi-value ${overdueWork > 0 ? 'danger' : ''}">${overdueWork}</div></div>
      <div class="kpi-card"><div class="kpi-label">Pending Documents</div><div class="kpi-value">${pendingDocs}</div></div>
      <div class="kpi-card"><div class="kpi-label">Outstanding Invoices</div><div class="kpi-value ${outstandingAmount > 0 ? 'danger' : ''}">${formatCurrencyIN(outstandingAmount, { decimals: 0 })}</div></div>
      <div class="kpi-card"><div class="kpi-label">Monthly Collections</div><div class="kpi-value success">${formatCurrencyIN(monthlyCollections, { decimals: 0 })}</div></div>
    </div>

    <div class="grid-2 mb-3">
      <div class="panel">
        <div class="panel-header"><h2 class="panel-title">Collections (Last 6 Months)</h2></div>
        <div class="panel-body">${renderBarChart(revenueSeries)}</div>
      </div>
      <div class="panel">
        <div class="panel-header"><h2 class="panel-title">Compliance Overview</h2><button type="button" class="btn btn-sm" data-nav-go="compliance">View All</button></div>
        <div class="panel-body">${renderHorizontalBreakdown(compBreakdown)}</div>
      </div>
    </div>

    <div class="grid-2 mb-3">
      <div class="panel">
        <div class="panel-header"><h2 class="panel-title">Upcoming Deadlines</h2><button type="button" class="btn btn-sm" data-nav-go="compliance">Open</button></div>
        <div class="table-wrap">
          ${upcomingDeadlinesList.length === 0
            ? renderEmptyState('No upcoming deadlines in the next 30 days.')
            : `<table class="data-table"><thead><tr><th>Client</th><th>Compliance</th><th>Due Date</th><th>Status</th></tr></thead><tbody>
                ${upcomingDeadlinesList.slice(0, 6).map((c) => `<tr><td>${escapeHtml(clientMap.get(c.clientId) || '—')}</td><td>${escapeHtml(c.category)} — ${escapeHtml(c.formOrTitle)}</td><td>${escapeHtml(formatDateIN(c.dueDate))}</td><td>${statusPill(c.status, 'warning')}</td></tr>`).join('')}
              </tbody></table>`}
        </div>
      </div>

      <div class="panel">
        <div class="panel-header"><h2 class="panel-title">Task Summary</h2><button type="button" class="btn btn-sm" data-nav-go="tasks">Open</button></div>
        <div class="panel-body">
          <div class="form-grid">
            <div class="kpi-card"><div class="kpi-label">To Do</div><div class="kpi-value">${taskSummary.todo}</div></div>
            <div class="kpi-card"><div class="kpi-label">In Progress</div><div class="kpi-value accent">${taskSummary.in_progress}</div></div>
            <div class="kpi-card"><div class="kpi-label">In Review</div><div class="kpi-value">${taskSummary.review}</div></div>
            <div class="kpi-card"><div class="kpi-label">Completed</div><div class="kpi-value success">${taskSummary.completed}</div></div>
          </div>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header"><h2 class="panel-title">Recent Activity</h2></div>
      <div class="panel-body">
        ${recentActivities.length === 0
          ? renderEmptyState('No activity recorded yet.')
          : recentActivities.map((a) => `
              <div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid var(--border-color);font-size:12px;">
                <span>${escapeHtml(a.description)}</span>
                <span class="text-muted mono" style="font-size:11px;white-space:nowrap;">${escapeHtml(formatDateTimeIN(a.createdAt))}</span>
              </div>
            `).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-nav-go]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.navGo));
  });
}
