/**
 * Application bootstrap: storage, settings, navigation, global event delegation,
 * search, notifications and view rendering.
 */

import { db } from './data/db.js';
import { createAdapter } from './data/adapters/index.js';
import { loadSettings, getSettings } from './services/settings.js';
import { on } from './core/events.js';
import { parseHash, setQuery, startRouter } from './core/router.js';
import { html, esc } from './core/dom.js';
import { icon, hydrateIcons } from './core/icons.js';
import { handleError, installGlobalHandlers, setErrorNotifier } from './core/errors.js';
import { debounce, initials, fmtDate, daysBetween, today } from './core/utils.js';
import { toast } from './ui/toast.js';
import { modalFor, topModal } from './ui/modal.js';
import { globalSearch } from './services/search.js';
import { computeAlerts, dispatchBrowserNotifications } from './services/notifications.js';
import { storageEstimate, requestPersistence } from './services/files.js';
import { downloadBackup } from './services/backup.js';
import { startEventForwarding } from './services/integrations.js';
import { COMPLIANCE_DONE } from './data/models.js';
import { hasPin, isLocked, setLocked, securitySettings } from './services/security.js';
import { showLock, openPinSetup } from './ui/lock.js';
import { showWelcome } from './ui/welcome.js';

import dashboard from './modules/dashboard.js';
import clients from './modules/clients.js';
import leads from './modules/leads.js';
import compliance from './modules/compliance.js';
import documents from './modules/documents.js';
import tasks from './modules/tasks.js';
import employees from './modules/employees.js';
import calendar from './modules/calendar.js';
import billing from './modules/billing.js';
import communications from './modules/communications.js';
import settings from './modules/settings.js';
import integrations from './modules/integrations.js';

const MODULES = [dashboard, clients, leads, compliance, documents, tasks, employees, calendar, billing, communications, settings, integrations];
const byKey = Object.fromEntries(MODULES.map((m) => [m.key, m]));

const NAV = [
  { title: 'Overview', items: ['dashboard', 'calendar'] },
  { title: 'Clients', items: ['clients', 'leads', 'communications'] },
  { title: 'Work', items: ['compliance', 'tasks', 'documents', 'employees'] },
  { title: 'Finance', items: ['billing'] },
  { title: 'System', items: ['settings', 'integrations'] },
];

const app = document.getElementById('app');
const view = document.getElementById('view');
let current = null;
let currentRoute = null;
let renderToken = 0;
let dirtyWhileModal = false;

/* ---------- Rendering ---------- */

async function renderView(route = currentRoute, { keepScroll = false } = {}) {
  if (!route || isLocked()) return;
  const mod = byKey[route.module];
  const token = ++renderToken;
  // Show a spinner only when a page takes noticeably long, so fast pages do not flicker.
  const slowTimer = keepScroll ? null : setTimeout(() => {
    if (token === renderToken) view.innerHTML = '<div class="view-loading"><div class="spinner spinner--sm"></div>Loading</div>';
  }, 200);
  const scroll = keepScroll ? window.scrollY : 0;
  currentRoute = route;
  if (!mod) {
    current = null;
    view.innerHTML = html`<div class="empty"><div class="empty__title">Page not found</div><a class="btn" href="#/dashboard">Go to dashboard</a></div>`.toString();
    return;
  }
  current = mod;
  try {
    const out = await mod.render(route);
    clearTimeout(slowTimer);
    if (token !== renderToken || isLocked()) return;
    view.innerHTML = String(out ?? '');
    if (mod.mount) await mod.mount(view, route);
    // One-shot "open the create form" links must not reopen the form on later re-renders.
    if (route.query.new) setQuery({ new: '' });
    document.title = `${mod.title} - ${getSettings().firm.name || 'CA Firm Manager'}`;
    if (keepScroll) window.scrollTo(0, scroll);
  } catch (err) {
    clearTimeout(slowTimer);
    if (token !== renderToken) return;
    handleError(err, mod.key);
    view.innerHTML = html`<div class="card"><div class="card__body"><div class="alert alert--danger">This page could not be loaded: ${err.message || err}</div><button class="btn" data-action="reload-view">Try again</button></div></div>`.toString();
  }
  highlightNav(route.module);
}

const rerender = debounce(() => {
  if (isLocked()) return;
  if (topModal()) { dirtyWhileModal = true; return; }
  renderView(parseHash(), { keepScroll: true });
}, 60);

/* ---------- Navigation ---------- */

function renderNav(counts = {}) {
  const nav = document.getElementById('nav');
  nav.innerHTML = html`${NAV.map((g) => html`<div class="nav-group">
    <div class="nav-group__title">${g.title}</div>
    ${g.items.map((k) => {
      const m = byKey[k];
      return html`<a class="nav-link" href="#/${k}" data-nav="${k}" title="${m.title}">
        ${icon(m.icon)}<span>${m.title}</span>${counts[k] ? html`<span class="nav-link__count" aria-label="${counts[k]} overdue">${counts[k]}</span>` : ''}
      </a>`;
    })}
  </div>`)}`.toString();
  if (currentRoute) highlightNav(currentRoute.module);
}

function highlightNav(key) {
  document.querySelectorAll('.nav-link').forEach((a) => {
    const active = a.dataset.nav === key;
    a.classList.toggle('is-active', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

async function refreshNavCounts() {
  try {
    const t = today();
    const [cmp, tsk] = await Promise.all([db.list('compliance'), db.list('tasks')]);
    renderNav({
      compliance: cmp.filter((c) => c.dueDate && c.dueDate < t && !COMPLIANCE_DONE.includes(c.status)).length,
      tasks: tsk.filter((k) => k.dueDate && k.dueDate < t && k.status !== 'Done').length,
    });
  } catch (err) { console.error(err); }
}

function applyBranding() {
  const firm = getSettings().firm;
  const logoEl = document.getElementById('brand-logo');
  logoEl.innerHTML = firm.logo
    ? html`<img class="is-firm" src="${firm.logo}" alt="">`.toString()
    : '<img src="assets/img/logo.svg" alt="">';
  document.getElementById('lock-now-btn').hidden = !hasPin();
  document.getElementById('brand-name').textContent = firm.name || 'CA Firm Manager';
  document.getElementById('profile-initials').textContent = initials(firm.name || 'CA Firm');
  document.getElementById('profile-firm').textContent = firm.name || 'Firm details not set';
}

/* ---------- Notifications ---------- */

async function refreshAlerts({ dispatch = false } = {}) {
  try {
    const alerts = await computeAlerts();
    const urgent = alerts.filter((a) => a.severity !== 'upcoming').length;
    const badge = document.getElementById('notif-count');
    badge.hidden = !urgent || !getSettings().notifications.inApp;
    badge.textContent = urgent > 99 ? '99+' : String(urgent);
    const panel = document.getElementById('notif-panel');
    panel.innerHTML = html`<div class="popover__header">Alerts <span class="text-muted text-sm">(next ${getSettings().notifications.daysBefore} days)</span></div>
      ${alerts.length ? alerts.slice(0, 40).map((a) => html`<a class="notif-item" href="${a.href}">
        <div>${a.title}</div>
        <div class="notif-item__meta">${a.kind} | ${fmtDate(a.date)}${a.time ? ` ${a.time}` : ''} | <span class="${a.severity === 'overdue' ? 'text-danger' : a.severity === 'today' ? 'text-warning' : ''}">${a.severity === 'overdue' ? 'Overdue' : a.severity === 'today' ? 'Due today' : 'Upcoming'}</span></div>
      </a>`) : html`<div class="search-empty">No pending alerts.</div>`}
      <a class="popover__item text-sm" href="#/settings/notifications">Notification preferences</a>`.toString();
    if (dispatch) dispatchBrowserNotifications(alerts);
  } catch (err) { console.error('Alert refresh failed', err); }
}

/* ---------- Storage banner ---------- */

async function refreshStorageBanner() {
  const banner = document.getElementById('storage-banner');
  if (sessionStorage.getItem('cafm.bannerDismissed')) { banner.hidden = true; return; }
  const est = await storageEstimate();
  const s = getSettings();
  const clientsCount = await db.count('clients');
  const last = s.backup.lastBackupAt;
  const age = last ? daysBetween(last.slice(0, 10), today()) : null;
  const pct = est.quota && est.usage !== null ? (est.usage / est.quota) * 100 : 0;
  let msg = '';
  if (pct >= s.documents.warnAtPercent) msg = `Browser storage is ${pct.toFixed(0)}% used. Export a backup and remove documents you no longer need.`;
  else if (clientsCount && (!last || age >= s.backup.remindAfterDays)) msg = last ? `Last backup was ${age} days ago. Data lives only in this browser; export a backup regularly.` : 'No backup has been exported yet. Data lives only in this browser; clearing site data or changing device loses it.';
  else if (est.persisted === false && clientsCount) msg = 'The browser may clear this data under storage pressure. Request persistent storage to reduce that risk.';
  banner.hidden = !msg;
  if (msg) {
    banner.innerHTML = html`${icon('alert')}<span>${msg}</span>
      ${est.persisted === false ? html`<button type="button" class="btn btn--sm" data-action="request-persist">Request persistent storage</button>` : ''}
      <button type="button" class="btn btn--sm" data-action="backup-now">Back up now</button>
      <button type="button" class="btn btn--sm btn--ghost" data-action="dismiss-banner">Dismiss</button>`.toString();
  }
}

/* ---------- Global search ---------- */

function setupSearch() {
  const input = document.getElementById('global-search-input');
  const box = document.getElementById('global-search-results');
  let focusIdx = -1;
  const run = debounce(async () => {
    const term = input.value;
    if (term.trim().length < 2) { box.hidden = true; return; }
    try {
      const groups = await globalSearch(term);
      focusIdx = -1;
      box.innerHTML = groups.length
        ? html`${groups.map((g) => html`<div class="search-group__title">${g.title}</div>${g.items.map((i) => html`<a class="search-item" role="option" href="${i.href}">${i.label}<small>${i.sub}</small></a>`)}`)}`.toString()
        : html`<div class="search-empty">No results for "${term}"</div>`.toString();
      box.hidden = false;
    } catch (err) { handleError(err, 'search'); }
  }, 180);
  input.addEventListener('input', run);
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) run(); });
  input.addEventListener('keydown', (e) => {
    const items = [...box.querySelectorAll('.search-item')];
    if (e.key === 'Escape') { box.hidden = true; input.blur(); return; }
    if (!items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      focusIdx = (focusIdx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((el, i) => el.classList.toggle('is-focused', i === focusIdx));
      items[focusIdx].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      (items[focusIdx] || items[0]).click();
    }
  });
  box.addEventListener('click', (e) => {
    if (e.target.closest('.search-item')) { box.hidden = true; input.value = ''; }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.target.closest('input, textarea, select, [contenteditable]')) { e.preventDefault(); input.focus(); }
  });
}

/* ---------- Global actions ---------- */

function togglePopover(id) {
  const el = document.getElementById(id);
  const willOpen = el.hidden;
  document.querySelectorAll('.popover').forEach((p) => { p.hidden = true; });
  el.hidden = !willOpen;
}

const globalActions = {
  'toggle-sidebar': () => {
    const collapsed = app.dataset.sidebar === 'collapsed';
    app.dataset.sidebar = collapsed ? 'expanded' : 'collapsed';
    try { localStorage.setItem('cafm.sidebar', app.dataset.sidebar); } catch { /* ignore */ }
  },
  'open-sidebar': () => app.classList.add('is-nav-open'),
  'close-sidebar': () => app.classList.remove('is-nav-open'),
  'toggle-notifications': async () => { await refreshAlerts(); togglePopover('notif-panel'); },
  'toggle-profile': () => togglePopover('profile-panel'),
  'reload-view': () => renderView(currentRoute),
  'backup-now': async () => {
    const counts = await downloadBackup({ includeFiles: true });
    toast(`Backup downloaded (${Object.values(counts).reduce((a, b) => a + b, 0)} records).`, 'success');
    refreshStorageBanner();
  },
  'request-persist': async () => {
    const ok = await requestPersistence();
    toast(ok ? 'Persistent storage granted.' : 'The browser did not grant persistent storage. Keep exporting backups.', ok ? 'success' : 'warning');
    refreshStorageBanner();
  },
  'dismiss-banner': () => {
    sessionStorage.setItem('cafm.bannerDismissed', '1');
    document.getElementById('storage-banner').hidden = true;
  },
};

function setupDelegation() {
  document.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action]');
    if (!e.target.closest('.popover-wrap')) document.querySelectorAll('.popover').forEach((p) => { p.hidden = true; });
    if (!e.target.closest('#global-search')) document.getElementById('global-search-results').hidden = true;
    if (e.target.closest('.nav-link')) app.classList.remove('is-nav-open');
    if (!target || target.disabled) return;
    const action = target.dataset.action;
    const modal = modalFor(target);
    const handler = modal ? modal.actions[action] : (current?.actions?.[action] || globalActions[action]);
    if (!handler) return;
    e.preventDefault();
    try {
      await handler(e, target, modal);
    } catch (err) {
      handleError(err, action);
    }
  });

  document.addEventListener('submit', async (e) => {
    e.preventDefault();
    const modal = modalFor(e.target);
    try {
      if (modal?.onSubmit) await modal.onSubmit(e);
      else if (current?.onSubmit) await current.onSubmit(e.target, e);
    } catch (err) { handleError(err, 'submit'); }
  });

  document.addEventListener('change', async (e) => {
    const el = e.target.closest('[data-change]');
    if (!el || modalFor(el)) return;
    const handler = current?.changes?.[el.dataset.change];
    if (!handler) return;
    try { await handler(e, el); } catch (err) { handleError(err, el.dataset.change); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && topModal()) { e.preventDefault(); topModal().close(); }
  });

  // Chart tooltips
  document.addEventListener('mousemove', (e) => {
    const g = e.target.closest?.('.chart [data-tip]');
    const chart = e.target.closest?.('.chart');
    if (!chart) return;
    const tip = chart.querySelector('.chart__tip');
    if (!g) { tip.hidden = true; return; }
    const rect = chart.getBoundingClientRect();
    tip.textContent = g.dataset.tip;
    tip.style.left = `${e.clientX - rect.left}px`;
    tip.style.top = `${e.clientY - rect.top}px`;
    tip.hidden = false;
  });
  document.addEventListener('mouseout', (e) => {
    const chart = e.target.closest?.('.chart');
    if (chart && !chart.contains(e.relatedTarget)) chart.querySelector('.chart__tip').hidden = true;
  });
}

/* ---------- Lock ---------- */

let lastActivity = Date.now();

function setInert(v) {
  for (const id of ['app', 'modal-root']) {
    const el = document.getElementById(id);
    if (v) el.setAttribute('inert', ''); else el.removeAttribute('inert');
  }
}

/** Cover the application with the PIN screen. Open forms stay as they were underneath. */
async function lockApp() {
  if (!hasPin() || isLocked()) return;
  setLocked(true);
  document.querySelectorAll('.popover').forEach((p) => { p.hidden = true; });
  document.getElementById('global-search-results').hidden = true;
  app.classList.remove('is-nav-open');
  setInert(true);
  await showLock();
  setInert(false);
  setLocked(false);
  lastActivity = Date.now();
  applyBranding();
  if (topModal()) dirtyWhileModal = true; else renderView(parseHash(), { keepScroll: true });
  refreshAlerts();
}

function setupAutoLock() {
  const touch = () => { lastActivity = Date.now(); };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => document.addEventListener(t, touch, { passive: true, capture: true }));
  setInterval(() => {
    const mins = Number(securitySettings().autoLockMinutes) || 0;
    if (!mins || !hasPin() || isLocked()) return;
    if (Date.now() - lastActivity >= mins * 60000) lockApp();
  }, 15000);
}

globalActions['lock-now'] = () => lockApp();

/* ---------- Boot ---------- */

function setSplash(text, error = false) {
  const t = document.getElementById('splash-text');
  t.textContent = text;
  t.classList.toggle('is-error', error);
  if (error) document.querySelector('#splash .spinner')?.remove();
}

function hideSplash() {
  const s = document.getElementById('splash');
  if (!s || s.classList.contains('is-hidden')) return;
  s.classList.add('is-hidden');
  setTimeout(() => s.remove(), 400);
}

async function firstRun() {
  const s = getSettings();
  if (s.welcomeDone || s.setupCompleted) return false;
  if (await db.count('clients')) return false;
  hideSplash();
  const res = await showWelcome();
  if (res.action === 'restore') location.hash = '#/settings/data';
  else if (res.action === 'start' && !location.hash.replace(/^#\/?/, '')) location.hash = '#/dashboard';
  if (res.wantsPin) await openPinSetup();
  return true;
}

async function boot() {
  installGlobalHandlers();
  setErrorNotifier((msg, type) => toast(msg, type));
  hydrateIcons();
  try { if (localStorage.getItem('cafm.sidebar') === 'collapsed' && window.innerWidth > 900) app.dataset.sidebar = 'collapsed'; } catch { /* ignore */ }

  try {
    await db.init(createAdapter());
    await loadSettings();
  } catch (err) {
    console.error(err);
    setSplash(`Storage could not be opened: ${err.message || String(err)}. Private browsing modes and some browser settings block IndexedDB. Open the application in a normal window over http://localhost or https.`, true);
    return;
  }

  renderNav();
  applyBranding();
  setupDelegation();
  setupSearch();
  startEventForwarding();

  on('route', (route) => {
    if (isLocked()) return;
    if (topModal()) topModal().close();
    renderView(route);
    window.scrollTo(0, 0);
    view.focus({ preventScroll: true });
  });
  on('db:change', () => { rerender(); refreshNavCounts(); refreshAlerts(); });
  on('settings:change', () => { applyBranding(); refreshAlerts(); rerender(); });
  on('modal:closed', () => { if (dirtyWhileModal) { dirtyWhileModal = false; rerender(); } });

  // A PIN chosen on the startup page is first asked the next time the application opens.
  const justSetUp = await firstRun();

  if (hasPin() && !justSetUp) {
    setLocked(true);
    setInert(true);
    hideSplash();
    await showLock();
    setInert(false);
    setLocked(false);
    applyBranding();
  }

  startRouter();
  hideSplash();
  setupAutoLock();
  refreshNavCounts();
  refreshAlerts({ dispatch: true });
  refreshStorageBanner();
  setInterval(() => { if (!isLocked()) refreshAlerts({ dispatch: true }); }, 60000);
  window.addEventListener('focus', () => { if (!isLocked()) refreshAlerts(); });
}

boot().catch((err) => {
  console.error(err);
  if (document.getElementById('splash')) setSplash(`Startup failed: ${err.message || String(err)}`, true);
  else view.innerHTML = `<div class="alert alert--danger">Startup failed: ${esc(err.message || String(err))}</div>`;
});
