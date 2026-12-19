/**
 * Lock screen (PIN pad), PIN setup and PIN confirmation dialogs.
 * The lock screen is a full-screen overlay; the application view is emptied while it is shown.
 */

import { html } from '../core/dom.js';
import { getSettings } from '../services/settings.js';
import { verifyPin, useRecoveryCode, setPin, hasPin, lockoutRemaining, isValidPin, cryptoAvailable } from '../services/security.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';

const root = () => document.getElementById('overlay-root');

function fmtWait(ms) {
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.ceil(s / 60)} minute(s)` : `${s} seconds`;
}

/**
 * Show the lock screen. Resolves when the correct PIN (or recovery code) is entered.
 * @returns {Promise<'pin'|'recovery'>}
 */
export function showLock() {
  return new Promise((resolve) => {
    const firm = getSettings().firm;
    let entered = '';
    let busy = false;
    let mode = 'pin';
    let timer = null;

    const el = document.createElement('div');
    el.className = 'overlay';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Application locked');
    root().appendChild(el);

    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];

    function renderPin(message = '', error = false) {
      el.innerHTML = html`<div class="overlay__panel">
        <img class="overlay__logo" src="assets/img/logo.svg" alt="">
        <div class="overlay__title">${firm.name || 'CA Firm Manager'}</div>
        <div class="overlay__sub">Enter your 4-digit PIN</div>
        <div class="pin-dots${error ? ' is-error' : ''}" aria-hidden="true">${[0, 1, 2, 3].map((i) => html`<span class="pin-dot${i < entered.length ? ' is-filled' : ''}"></span>`)}</div>
        <div class="pin-message" role="alert">${message}</div>
        <div class="pin-pad">${keys.map((k) => (k === 'clear'
          ? html`<button type="button" class="pin-key pin-key--text" data-key="clear" aria-label="Clear">Clear</button>`
          : k === 'back'
            ? html`<button type="button" class="pin-key pin-key--text" data-key="back" aria-label="Delete last digit">Delete</button>`
            : html`<button type="button" class="pin-key" data-key="${k}">${k}</button>`))}</div>
        <button type="button" class="pin-link" data-key="forgot">Forgot PIN</button>
      </div>`.toString();
      applyLockout();
    }

    function renderRecovery(message = '') {
      el.innerHTML = html`<div class="overlay__panel">
        <img class="overlay__logo" src="assets/img/logo.svg" alt="">
        <div class="overlay__title">Recover access</div>
        <div class="overlay__sub">Enter the recovery code shown when the PIN was set. The PIN will be removed and you can set a new one in Settings.</div>
        <form data-recovery style="margin-top:20px"><input class="input" name="code" autocomplete="off" placeholder="XXXX-XXXX-XXXX" aria-label="Recovery code" style="text-align:center;font-family:var(--mono)">
          <div class="pin-message" role="alert">${message}</div>
          <button type="submit" class="btn btn--primary" style="width:100%;margin-top:8px">Unlock with recovery code</button></form>
        <button type="button" class="pin-link" data-key="use-pin">Back to PIN</button>
        <p class="overlay__sub" style="margin-top:16px">Without the PIN or recovery code, the data on this device cannot be opened here. Restore a backup in a new browser profile instead.</p>
      </div>`.toString();
      el.querySelector('input').focus();
    }

    function applyLockout() {
      const wait = lockoutRemaining();
      clearTimeout(timer);
      el.querySelectorAll('.pin-key').forEach((b) => { b.disabled = wait > 0; });
      if (wait > 0) {
        el.querySelector('.pin-message').textContent = `Too many attempts. Try again in ${fmtWait(wait)}.`;
        timer = setTimeout(() => renderPin(), Math.min(wait, 1000) + 50);
      }
    }

    function finish(how) {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey, true);
      el.remove();
      resolve(how);
    }

    async function submit() {
      busy = true;
      const res = await verifyPin(entered);
      busy = false;
      if (res.ok) { finish('pin'); return; }
      entered = '';
      if (res.waitMs) renderPin(`Too many attempts. Try again in ${fmtWait(res.waitMs)}.`, true);
      else renderPin(`Incorrect PIN.${res.attemptsLeft ? ` ${res.attemptsLeft} attempt(s) before a delay.` : ''}`, true);
    }

    function press(k) {
      if (busy || lockoutRemaining() > 0) return;
      if (k === 'clear') entered = '';
      else if (k === 'back') entered = entered.slice(0, -1);
      else if (/^\d$/.test(k) && entered.length < 4) entered += k;
      renderPin();
      if (entered.length === 4) submit();
    }

    function onKey(e) {
      if (mode !== 'pin') return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); press(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); press('back'); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); press('clear'); }
    }

    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-key]');
      if (!b || b.disabled) return;
      const k = b.dataset.key;
      if (k === 'forgot') { mode = 'recovery'; renderRecovery(); return; }
      if (k === 'use-pin') { mode = 'pin'; entered = ''; renderPin(); return; }
      press(k);
    });
    el.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const code = el.querySelector('[name=code]').value;
      const res = await useRecoveryCode(code);
      if (res.ok) {
        finish('recovery');
        toast('PIN removed. Set a new PIN in Settings > Security.', 'warning', 8000);
      } else renderRecovery(res.waitMs ? `Too many attempts. Try again in ${fmtWait(res.waitMs)}.` : 'That recovery code is not correct.');
    });
    document.addEventListener('keydown', onKey, true);
    renderPin();
  });
}

/**
 * Ask for a new PIN twice, save it and show the recovery code.
 * @returns {Promise<boolean>} true when a PIN was set
 */
export function openPinSetup({ title = 'Set a 4-digit PIN' } = {}) {
  if (!cryptoAvailable()) {
    toast('PIN lock needs https or http://localhost.', 'error');
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const m = openModal({
      title,
      size: 'sm',
      body: html`<form data-pin-setup novalidate>
        <p class="text-sm text-muted">The PIN is asked when the application opens and after a period of inactivity. Avoid repeated or sequential digits.</p>
        <div class="field mt-16"><label for="pin-new">New PIN</label><input class="input pin-input" id="pin-new" name="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password"></div>
        <div class="field mt-8"><label for="pin-confirm">Confirm PIN</label><input class="input pin-input" id="pin-confirm" name="confirm" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password"></div>
        <div class="field__error mt-8" hidden></div>
      </form>`,
      footer: html`<button type="button" class="btn" data-action="modal-close">Cancel</button><button type="button" class="btn btn--primary" data-action="pin-save">Set PIN</button>`,
      actions: {
        'pin-save': async (e, el) => {
          const pin = m.el.querySelector('[name=pin]').value.trim();
          const confirm = m.el.querySelector('[name=confirm]').value.trim();
          const err = m.el.querySelector('.field__error');
          const fail = (msg) => { err.textContent = msg; err.hidden = false; };
          if (!isValidPin(pin)) return fail('Enter exactly 4 digits.');
          if (pin !== confirm) return fail('The two PINs do not match.');
          el.disabled = true;
          let code;
          try { code = await setPin(pin); } catch (ex) { el.disabled = false; return fail(ex.message); }
          m.close(true);
          showRecoveryCode(code).then(() => finish(true));
        },
      },
      onSubmit: () => m.actions['pin-save'](null, m.el.querySelector('[data-action="pin-save"]')),
      onClose: (r) => { if (!r) finish(false); },
    });
    m.el.querySelectorAll('.pin-input').forEach((i) => i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, '').slice(0, 4); }));
  });
}

function showRecoveryCode(code) {
  return new Promise((resolve) => {
    const m = openModal({
      title: 'Save your recovery code',
      size: 'sm',
      body: html`<p>If the PIN is forgotten, this code unlocks the application and removes the PIN. It is shown only once.</p>
        <div class="recovery-code mt-16">${code}</div>
        <p class="text-sm text-muted mt-16">Write it down and keep it away from this computer, for example with the firm's important documents.</p>`,
      footer: html`<button type="button" class="btn" data-action="copy-code">Copy</button><button type="button" class="btn btn--primary" data-action="code-saved">I have saved it</button>`,
      actions: {
        'copy-code': async () => { await navigator.clipboard.writeText(code); toast('Recovery code copied', 'success'); },
        'code-saved': () => m.close(),
      },
      onClose: () => { toast('PIN set', 'success'); resolve(); },
    });
  });
}

/**
 * Ask for the current PIN before a sensitive action. Resolves true immediately when no PIN is set.
 */
export function confirmWithPin({ title = 'Confirm with PIN', message = 'Enter your PIN to continue.' } = {}) {
  if (!hasPin()) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const m = openModal({
      title,
      size: 'sm',
      body: html`<form novalidate><p>${message}</p>
        <div class="field mt-16"><label for="pin-check">PIN</label><input class="input pin-input" id="pin-check" name="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="current-password"></div>
        <div class="field__error mt-8" hidden></div></form>`,
      footer: html`<button type="button" class="btn" data-action="modal-close">Cancel</button><button type="button" class="btn btn--primary" data-action="pin-check">Continue</button>`,
      actions: {
        'pin-check': async () => {
          const err = m.el.querySelector('.field__error');
          const res = await verifyPin(m.el.querySelector('[name=pin]').value.trim());
          if (res.ok) { finish(true); m.close(); return; }
          err.textContent = res.waitMs ? `Too many attempts. Try again in ${fmtWait(res.waitMs)}.` : 'Incorrect PIN.';
          err.hidden = false;
          m.el.querySelector('[name=pin]').value = '';
        },
      },
      onSubmit: () => m.actions['pin-check'](),
      onClose: () => finish(false),
    });
  });
}
