import { getErrorMessage } from './core/errors.js';
import { eventBus } from './core/eventBus.js';
import { dataService } from './db/dataService.js';
import { renderPinLockScreen, renderStartupScreen } from './ui/authScreens.js';
import { showToast } from './ui/components.js';
import { NAV_ITEMS, refreshShellChrome, renderShell, setActiveNav } from './ui/shell.js';

import { renderDashboard } from './modules/dashboard.js';
import { renderClients } from './modules/clients.js';
import { renderLeads } from './modules/leads.js';
import { renderCompliance } from './modules/compliance.js';
import { renderDocuments } from './modules/documents.js';
import { renderTasks } from './modules/tasks.js';
import { renderCalendar } from './modules/calendar.js';
import { renderBilling } from './modules/billing.js';
import { renderCommunications } from './modules/communications.js';
import { renderSettings } from './modules/settings.js';

const ROUTES = {
  dashboard: renderDashboard,
  clients: renderClients,
  leads: renderLeads,
  compliance: renderCompliance,
  documents: renderDocuments,
  tasks: renderTasks,
  calendar: renderCalendar,
  billing: renderBilling,
  communications: renderCommunications,
  settings: renderSettings,
};

let currentCleanup = null;
let currentRoute = 'dashboard';
let dataListenerBound = false;
let hashListenerBound = false;

function getRouteFromHash() {
  const raw = (window.location.hash || '#dashboard').replace(/^#/, '').split('?')[0];
  return ROUTES[raw] ? raw : 'dashboard';
}

function navigate(routeId) {
  const target = ROUTES[routeId] ? routeId : 'dashboard';
  if (window.location.hash !== `#${target}`) {
    window.location.hash = `#${target}`;
    return;
  }
  renderRoute(target);
}

async function renderRoute(routeId) {
  const workspace = document.getElementById('workspace');
  if (!workspace) return;

  if (typeof currentCleanup === 'function') {
    try { currentCleanup(); } catch { /* noop */ }
    currentCleanup = null;
  }

  currentRoute = routeId;
  const navMeta = NAV_ITEMS.find((n) => n.id === routeId) || NAV_ITEMS[0];
  setActiveNav(routeId, navMeta.label);

  try {
    const cleanup = await ROUTES[routeId](workspace, { navigate });
    if (typeof cleanup === 'function') currentCleanup = cleanup;
  } catch (err) {
    console.error(`[router] Failed to render ${routeId}:`, err);
    workspace.innerHTML = `<div class="alert alert-danger">Failed to load view: ${getErrorMessage(err)}</div>`;
    showToast(getErrorMessage(err), 'error');
  }
}

async function mountAppShell(appRoot) {
  renderShell(appRoot, {
    onNavigate: navigate,
    onLock: () => {
      if (typeof currentCleanup === 'function') {
        try { currentCleanup(); } catch { /* noop */ }
        currentCleanup = null;
      }
      renderPinLockScreen(appRoot, { onUnlock: () => mountAppShell(appRoot) });
    },
  });
  await refreshShellChrome();

  if (!dataListenerBound) {
    eventBus.on('data:changed', () => {
      refreshShellChrome().catch(() => {});
    });
    dataListenerBound = true;
  }

  if (!hashListenerBound) {
    window.addEventListener('hashchange', () => {
      renderRoute(getRouteFromHash());
    });
    hashListenerBound = true;
  }

  renderRoute(getRouteFromHash());
}

async function bootstrap() {
  window.addEventListener('unhandledrejection', (e) => {
    console.error('Unhandled rejection:', e.reason);
    showToast(getErrorMessage(e.reason), 'error');
  });

  const appRoot = document.getElementById('app');
  try {
    await dataService.init();
  } catch (err) {
    appRoot.innerHTML = `<div style="padding:24px;max-width:600px;margin:40px auto;" class="alert alert-danger">${getErrorMessage(err)}</div>`;
    return;
  }

  const sec = await dataService.getSetting('app_security');
  if (!sec?.onboardingCompleted) {
    await renderStartupScreen(appRoot, {
      onComplete: () => mountAppShell(appRoot),
    });
    return;
  }

  if (sec?.pinEnabled && sec?.pinHash) {
    await renderPinLockScreen(appRoot, {
      onUnlock: () => mountAppShell(appRoot),
    });
    return;
  }

  await mountAppShell(appRoot);
}

bootstrap();
