import { CLOSED_COMPLIANCE_STATUSES, STORES } from '../core/constants.js';
import { debounce, escapeHtml, formatDateIN, getIndianFinancialYear, todayIST } from '../core/utils.js';
import { dataService } from '../db/dataService.js';
import { openDrawer } from './components.js';

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10h4v-6h6v6h4V10' },
  { id: 'clients', label: 'Clients', icon: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-4a4 4 0 100-8 4 4 0 000 8z' },
  { id: 'leads', label: 'Leads', icon: 'M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M8.5 11a4 4 0 100-8 4 4 0 000 8zM20 8v6M23 11h-6' },
  { id: 'compliance', label: 'Compliance', icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' },
  { id: 'documents', label: 'Documents', icon: 'M7 21h10a2 2 0 002-2V9l-5-5H7a2 2 0 00-2 2v13a2 2 0 002 2zM13 4v5h5' },
  { id: 'tasks', label: 'Tasks & Staff', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4' },
  { id: 'calendar', label: 'Calendar', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
  { id: 'billing', label: 'Billing', icon: 'M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z' },
  { id: 'communications', label: 'Communications', icon: 'M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z' },
  { id: 'settings', label: 'Settings', icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z' },
];

function svgIcon(d) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"></path></svg>`;
}

export function renderShell(rootEl, { onNavigate, onLock }) {
  rootEl.innerHTML = `
    <aside class="sidebar" id="sidebar">
      <div class="sidebar-header">
        <div class="brand">
          <img src="assets/logo.svg" alt="G_CA_ERP" class="brand-logo-img">
          <span class="brand-name" id="brand-name">G_CA_ERP</span>
        </div>
        <button type="button" class="sidebar-toggle" id="sidebar-collapse-btn" title="Toggle sidebar" aria-label="Toggle sidebar">
          ${svgIcon('M15 19l-7-7 7-7')}
        </button>
      </div>
      <nav class="sidebar-nav" id="sidebar-nav">
        ${NAV_ITEMS.map((item) => `
          <a href="#${item.id}" class="nav-item" data-nav="${item.id}">
            ${svgIcon(item.icon)}
            <span class="nav-label">${escapeHtml(item.label)}</span>
          </a>
        `).join('')}
      </nav>
      <div class="sidebar-footer">
        <div class="mode-indicator">
          <span class="mode-dot"></span>
          <span class="sidebar-footer-text">Manual Mode (Local DB)</span>
        </div>
      </div>
    </aside>
    <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
    <div class="main-area">
      <header class="topbar">
        <div class="topbar-left">
          <button type="button" class="mobile-menu-btn" id="mobile-menu-btn" aria-label="Open menu">
            ${svgIcon('M4 6h16M4 12h16M4 18h16')}
          </button>
          <h1 class="page-title" id="page-title">Dashboard</h1>
        </div>
        <div class="topbar-right">
          <div class="global-search-wrap">
            ${svgIcon('M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z')}
            <input type="search" class="global-search-input" id="global-search-input" placeholder="Search clients, leads, invoices..." autocomplete="off">
            <div class="search-results-dropdown hidden" id="search-results-dropdown"></div>
          </div>
          <span class="fy-chip" id="fy-chip">FY ${escapeHtml(getIndianFinancialYear())}</span>
          <button type="button" class="icon-btn" id="notifications-btn" title="Notifications" aria-label="Notifications">
            ${svgIcon('M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9')}
            <span class="badge-count hidden" id="notif-badge">0</span>
          </button>
          <button type="button" class="icon-btn hidden" id="lock-app-btn" title="Lock App" aria-label="Lock App">
            ${svgIcon('M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z')}
          </button>
          <button type="button" class="icon-btn" id="settings-shortcut-btn" title="Settings" aria-label="Settings">
            ${svgIcon('M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z')}
          </button>
        </div>
      </header>
      <main class="workspace" id="workspace"></main>
    </div>
  `;

  rootEl.querySelector('#sidebar-collapse-btn')?.addEventListener('click', () => {
    rootEl.classList.toggle('sidebar-collapsed');
  });

  rootEl.querySelector('#mobile-menu-btn')?.addEventListener('click', () => {
    rootEl.classList.toggle('mobile-nav-open');
  });

  rootEl.querySelector('#sidebar-backdrop')?.addEventListener('click', () => {
    rootEl.classList.remove('mobile-nav-open');
  });

  rootEl.querySelector('#sidebar-nav')?.addEventListener('click', (e) => {
    const link = e.target.closest('[data-nav]');
    if (!link) return;
    rootEl.classList.remove('mobile-nav-open');
  });

  rootEl.querySelector('#settings-shortcut-btn')?.addEventListener('click', () => {
    onNavigate('settings');
  });

  rootEl.querySelector('#lock-app-btn')?.addEventListener('click', () => {
    if (typeof onLock === 'function') onLock();
  });

  rootEl.querySelector('#notifications-btn')?.addEventListener('click', openNotificationsDrawer);

  // Global search
  const searchInput = rootEl.querySelector('#global-search-input');
  const dropdown = rootEl.querySelector('#search-results-dropdown');

  const runSearch = debounce(async () => {
    const q = searchInput.value.trim().toLowerCase();
    if (!q) {
      dropdown.classList.add('hidden');
      dropdown.innerHTML = '';
      return;
    }
    const [clients, leads, compliance, invoices, tasks] = await Promise.all([
      dataService.getAll(STORES.CLIENTS),
      dataService.getAll(STORES.LEADS),
      dataService.getAll(STORES.COMPLIANCE),
      dataService.getAll(STORES.INVOICES),
      dataService.getAll(STORES.TASKS),
    ]);
    const hits = [];
    clients.filter((c) => [c.name, c.clientCode, c.pan, c.gstin, c.mobile].some((v) => String(v || '').toLowerCase().includes(q)))
      .slice(0, 5)
      .forEach((c) => hits.push({ label: `${c.name} (${c.clientCode})`, type: 'Client', route: 'clients' }));
    leads.filter((l) => [l.name, l.mobile, l.service].some((v) => String(v || '').toLowerCase().includes(q)))
      .slice(0, 4)
      .forEach((l) => hits.push({ label: l.name, type: 'Lead', route: 'leads' }));
    compliance.filter((r) => [r.formOrTitle, r.category, r.period].some((v) => String(v || '').toLowerCase().includes(q)))
      .slice(0, 4)
      .forEach((r) => hits.push({ label: `${r.category} — ${r.formOrTitle}`, type: 'Compliance', route: 'compliance' }));
    invoices.filter((i) => String(i.invoiceNumber || '').toLowerCase().includes(q))
      .slice(0, 4)
      .forEach((i) => hits.push({ label: i.invoiceNumber, type: 'Invoice', route: 'billing' }));
    tasks.filter((t) => String(t.title || '').toLowerCase().includes(q))
      .slice(0, 4)
      .forEach((t) => hits.push({ label: t.title, type: 'Task', route: 'tasks' }));

    if (hits.length === 0) {
      dropdown.innerHTML = '<div class="search-result-item"><span class="text-muted">No matching records</span></div>';
    } else {
      dropdown.innerHTML = hits.map((h) => `
        <div class="search-result-item" data-jump-route="${escapeHtml(h.route)}">
          <span>${escapeHtml(h.label)}</span>
          <span class="search-result-type">${escapeHtml(h.type)}</span>
        </div>
      `).join('');
    }
    dropdown.classList.remove('hidden');
  }, 150);

  searchInput?.addEventListener('input', runSearch);
  dropdown?.addEventListener('click', (e) => {
    const item = e.target.closest('[data-jump-route]');
    if (!item) return;
    dropdown.classList.add('hidden');
    searchInput.value = '';
    onNavigate(item.dataset.jumpRoute);
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.global-search-wrap')) {
      dropdown?.classList.add('hidden');
    }
  });
}

export function setActiveNav(routeId, title) {
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === routeId);
  });
  const titleEl = document.getElementById('page-title');
  if (titleEl) titleEl.textContent = title;
}

export async function refreshShellChrome() {
  const [firm, fy, sec, compliance, tasks, invoices] = await Promise.all([
    dataService.getSetting('firm_profile'),
    dataService.getSetting('financial_year'),
    dataService.getSetting('app_security'),
    dataService.getAll(STORES.COMPLIANCE),
    dataService.getAll(STORES.TASKS),
    dataService.getAll(STORES.INVOICES),
  ]);

  const brandEl = document.getElementById('brand-name');
  if (brandEl) brandEl.textContent = firm?.name || 'G_CA_ERP';

  const fyEl = document.getElementById('fy-chip');
  if (fyEl) fyEl.textContent = `FY ${fy?.currentFY || getIndianFinancialYear()}`;

  const lockBtn = document.getElementById('lock-app-btn');
  if (lockBtn) lockBtn.classList.toggle('hidden', !sec?.pinEnabled);

  const today = todayIST();
  const overdueComp = compliance.filter((c) => c.dueDate && c.dueDate < today && !CLOSED_COMPLIANCE_STATUSES.includes(c.status)).length;
  const overdueTasks = tasks.filter((t) => t.dueDate && t.dueDate < today && t.status !== 'completed').length;
  const overdueInv = invoices.filter((i) => i.dueDate && i.dueDate < today && i.balanceAmount > 0 && i.status !== 'cancelled').length;
  const totalAlerts = overdueComp + overdueTasks + overdueInv;

  const badge = document.getElementById('notif-badge');
  if (badge) {
    badge.textContent = String(totalAlerts);
    badge.classList.toggle('hidden', totalAlerts === 0);
  }
}

async function openNotificationsDrawer() {
  const today = todayIST();
  const [compliance, tasks, invoices, clients] = await Promise.all([
    dataService.getAll(STORES.COMPLIANCE),
    dataService.getAll(STORES.TASKS),
    dataService.getAll(STORES.INVOICES),
    dataService.getAll(STORES.CLIENTS),
  ]);
  const clientMap = new Map(clients.map((c) => [c.id, c.name]));

  const items = [];
  compliance.filter((c) => c.dueDate && c.dueDate < today && !CLOSED_COMPLIANCE_STATUSES.includes(c.status))
    .forEach((c) => items.push({ kind: 'Compliance Overdue', title: `${c.category} — ${c.formOrTitle}`, sub: `${clientMap.get(c.clientId) || ''} | Due ${formatDateIN(c.dueDate)}` }));
  tasks.filter((t) => t.dueDate && t.dueDate < today && t.status !== 'completed')
    .forEach((t) => items.push({ kind: 'Task Overdue', title: t.title, sub: `Due ${formatDateIN(t.dueDate)}` }));
  invoices.filter((i) => i.dueDate && i.dueDate < today && i.balanceAmount > 0 && i.status !== 'cancelled')
    .forEach((i) => items.push({ kind: 'Payment Overdue', title: i.invoiceNumber, sub: `${clientMap.get(i.clientId) || ''} | Due ${formatDateIN(i.dueDate)}` }));

  const html = items.length === 0
    ? '<div class="empty-state"><div class="empty-state-title">No overdue alerts.</div></div>'
    : items.map((it) => `
        <div style="padding:9px 0;border-bottom:1px solid var(--border-color);">
          <div style="font-size:11px;font-weight:600;color:var(--danger);text-transform:uppercase;">${escapeHtml(it.kind)}</div>
          <div style="font-size:12.5px;font-weight:600;">${escapeHtml(it.title)}</div>
          <div style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(it.sub)}</div>
        </div>
      `).join('');

  openDrawer({ title: 'Overdue Alerts', bodyHtml: html });
}
