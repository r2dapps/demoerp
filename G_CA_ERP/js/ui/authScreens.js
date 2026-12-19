import { INDIAN_STATES } from '../core/constants.js';
import { generateSalt, hashPin, isValidPin, verifyPin } from '../core/security.js';
import { escapeHtml, getIndianFinancialYear } from '../core/utils.js';
import { dataService } from '../db/dataService.js';
import { selectOptionsHtml } from './components.js';

export async function renderStartupScreen(rootEl, { onComplete }) {
  const [firm, fy] = await Promise.all([
    dataService.getSetting('firm_profile'),
    dataService.getSetting('financial_year'),
  ]);

  rootEl.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card">
        <div class="auth-card-header">
          <img src="assets/logo.svg" alt="G_CA_ERP" width="36" height="36">
          <div>
            <h1 class="auth-card-title">G_CA_ERP Setup</h1>
            <div class="auth-card-sub">Local IndexedDB &middot; Manual Mode &middot; Zero Demo Data</div>
          </div>
        </div>
        <form class="auth-card-body" id="startup-form" novalidate>
          <div class="form-grid" style="grid-template-columns:1fr;">
            <div class="form-field">
              <label class="form-label">Firm Name (optional)</label>
              <input class="input" name="firmName" value="${escapeHtml(firm?.name || '')}" placeholder="e.g., Mehta &amp; Associates">
            </div>
            <div class="form-grid">
              <div class="form-field">
                <label class="form-label">State</label>
                <select class="select" name="state">${selectOptionsHtml(INDIAN_STATES, firm?.state || '', 'Select State')}</select>
              </div>
              <div class="form-field">
                <label class="form-label">Financial Year</label>
                <input class="input mono" name="currentFY" value="${escapeHtml(fy?.currentFY || getIndianFinancialYear())}" placeholder="2026-27">
              </div>
            </div>
            <div class="form-grid">
              <div class="form-field">
                <label class="form-label">4-Digit App PIN (optional)</label>
                <input class="input mono" type="password" inputmode="numeric" maxlength="4" name="pin" placeholder="____">
              </div>
              <div class="form-field">
                <label class="form-label">Confirm PIN</label>
                <input class="input mono" type="password" inputmode="numeric" maxlength="4" name="pinConfirm" placeholder="____">
              </div>
            </div>
            <div class="form-hint">
              PIN locks the screen on this browser only (salted SHA-256 hash). You can enable, change, or remove it anytime in Settings &rarr; Security.
            </div>
            <div class="form-error hidden" id="startup-error"></div>
          </div>
          <div class="flex justify-between gap-2 mt-3" style="padding-top:8px;">
            <button type="button" class="btn" id="startup-skip-btn">Skip to Dashboard</button>
            <button type="submit" class="btn btn-primary">Complete Setup</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const errEl = rootEl.querySelector('#startup-error');
  const showErr = (msg) => {
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
  };

  rootEl.querySelector('#startup-skip-btn')?.addEventListener('click', async () => {
    await dataService.saveSetting('app_security', { onboardingCompleted: true });
    onComplete();
  });

  rootEl.querySelector('#startup-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.classList.add('hidden');
    const fd = new FormData(e.target);
    const firmName = String(fd.get('firmName') || '').trim();
    const state = String(fd.get('state') || '').trim();
    const currentFY = String(fd.get('currentFY') || '').trim();
    const pin = String(fd.get('pin') || '').trim();
    const pinConfirm = String(fd.get('pinConfirm') || '').trim();

    if (pin || pinConfirm) {
      if (!isValidPin(pin)) return showErr('PIN must be exactly 4 digits.');
      if (pin !== pinConfirm) return showErr('PIN and Confirm PIN do not match.');
    }

    if (firmName || state) {
      await dataService.saveSetting('firm_profile', {
        ...(firmName ? { name: firmName } : {}),
        ...(state ? { state } : {}),
      });
    }
    if (currentFY) {
      await dataService.saveSetting('financial_year', { currentFY });
    }

    if (pin) {
      const salt = generateSalt();
      const hash = await hashPin(pin, salt);
      await dataService.saveSetting('app_security', {
        onboardingCompleted: true,
        pinEnabled: true,
        pinSalt: salt,
        pinHash: hash,
      });
    } else {
      await dataService.saveSetting('app_security', { onboardingCompleted: true });
    }

    onComplete();
  });
}

export async function renderPinLockScreen(rootEl, { onUnlock }) {
  const [firm, sec] = await Promise.all([
    dataService.getSetting('firm_profile'),
    dataService.getSetting('app_security'),
  ]);

  let entered = '';
  let checking = false;

  const paint = (isError = false, msg = '') => {
    const dots = [0, 1, 2, 3].map((i) =>
      `<span class="pin-dot ${i < entered.length ? 'filled' : ''} ${isError ? 'error' : ''}"></span>`
    ).join('');
    rootEl.querySelector('#pin-dots').innerHTML = dots;
    const errEl = rootEl.querySelector('#pin-error');
    if (msg) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    } else {
      errEl.classList.add('hidden');
    }
  };

  rootEl.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card auth-card-sm">
        <div class="auth-card-header">
          <img src="assets/logo.svg" alt="G_CA_ERP" width="32" height="32">
          <div>
            <h1 class="auth-card-title">${escapeHtml(firm?.name || 'G_CA_ERP')}</h1>
            <div class="auth-card-sub">Enter 4-digit PIN to unlock</div>
          </div>
        </div>
        <div class="auth-card-body">
          <div class="pin-dots" id="pin-dots"></div>
          <div class="form-error hidden" id="pin-error" style="text-align:center;margin-bottom:10px;"></div>
          <div class="pin-pad" id="pin-pad">
            ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => `<button type="button" class="pin-key" data-digit="${d}">${d}</button>`).join('')}
            <button type="button" class="pin-key secondary" data-action="clear">Clear</button>
            <button type="button" class="pin-key" data-digit="0">0</button>
            <button type="button" class="pin-key secondary" data-action="back">Del</button>
          </div>
        </div>
      </div>
    </div>
  `;

  paint();

  const tryVerify = async () => {
    if (checking || entered.length !== 4) return;
    checking = true;
    const ok = await verifyPin(entered, sec?.pinSalt, sec?.pinHash);
    checking = false;
    if (ok) {
      cleanup();
      onUnlock();
      return;
    }
    entered = '';
    paint(true, 'Incorrect PIN. Try again.');
    setTimeout(() => paint(false, 'Incorrect PIN. Try again.'), 550);
  };

  const pushDigit = (d) => {
    if (checking || entered.length >= 4) return;
    entered += d;
    paint();
    if (entered.length === 4) tryVerify();
  };

  const onPadClick = (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.digit !== undefined) pushDigit(btn.dataset.digit);
    else if (btn.dataset.action === 'clear') { entered = ''; paint(); }
    else if (btn.dataset.action === 'back') { entered = entered.slice(0, -1); paint(); }
  };

  const onKeyDown = (e) => {
    if (/^\d$/.test(e.key)) pushDigit(e.key);
    else if (e.key === 'Backspace') { entered = entered.slice(0, -1); paint(); }
    else if (e.key === 'Escape') { entered = ''; paint(); }
  };

  const cleanup = () => {
    document.removeEventListener('keydown', onKeyDown);
  };

  rootEl.querySelector('#pin-pad')?.addEventListener('click', onPadClick);
  document.addEventListener('keydown', onKeyDown);
}
