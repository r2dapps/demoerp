/**
 * First-run startup page. Shown once on a new installation (no firm details, no clients).
 * Collects the firm name and state, offers a PIN, or sends the user to restore a backup.
 */

import { html } from '../core/dom.js';
import { saveSettings } from '../services/settings.js';
import { cryptoAvailable } from '../services/security.js';
import { renderFields, collect, showErrors } from './form.js';
import { STATE_OPTIONS, stateCodeOf } from '../data/models.js';
import { ValidationError, handleError } from '../core/errors.js';

const FIELDS = [
  { name: 'name', label: 'Firm name', type: 'text', required: true, full: true, maxLength: 200 },
  { name: 'state', label: 'State', type: 'select', options: STATE_OPTIONS, placeholder: 'Select state', hint: 'Used to decide CGST+SGST or IGST on invoices' },
  { name: 'gstin', label: 'Firm GSTIN', type: 'text', pattern: 'gstin', upper: true, hint: 'Optional. Leave blank if not registered' },
];

/**
 * @returns {Promise<{action:'start'|'skip'|'restore', wantsPin:boolean}>}
 */
export function showWelcome() {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'overlay';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'welcome-title');
    el.innerHTML = html`<div class="overlay__panel overlay__panel--wide">
      <div class="row" style="gap:14px;align-items:center">
        <img src="assets/img/logo.svg" alt="" width="48" height="48">
        <div><div class="overlay__title" id="welcome-title">Welcome to CA Firm Manager</div>
          <div class="overlay__sub">Set up your firm to get started. Everything can be changed later in Settings.</div></div>
      </div>
      <form data-welcome novalidate class="mt-16">
        ${renderFields(FIELDS, {}, { settings: {} }, {}, { formId: 'wel' })}
        ${cryptoAvailable() ? html`<label class="checkbox mt-16"><input type="checkbox" name="wantsPin" checked> Protect this application with a 4-digit PIN</label>` : ''}
        <div class="alert alert--warning mt-16">Your data is stored only in this browser on this computer. Download backups regularly from Settings > Backup and data.</div>
        <div class="row mt-16">
          <button type="button" class="btn" data-w="restore">Restore from a backup</button>
          <span class="spacer"></span>
          <button type="button" class="btn btn--ghost" data-w="skip">Skip for now</button>
          <button type="submit" class="btn btn--primary">Get started</button>
        </div>
      </form>
    </div>`.toString();
    document.getElementById('overlay-root').appendChild(el);
    const form = el.querySelector('form');
    form.querySelector('[name=name]').focus();

    const finish = async (action, patch = {}) => {
      await saveSettings({ welcomeDone: true, ...patch });
      el.remove();
      resolve({ action, wantsPin: action === 'start' && !!form.querySelector('[name=wantsPin]')?.checked });
    };

    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-w]');
      if (!b) return;
      try { await finish(b.dataset.w); } catch (err) { handleError(err, 'welcome'); }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        const v = collect(form, FIELDS);
        await finish('start', { firm: { name: v.name, state: v.state, stateCode: stateCodeOf(v.state), gstin: v.gstin, pan: v.gstin ? v.gstin.slice(2, 12) : '' }, setupCompleted: true });
      } catch (err) {
        if (err instanceof ValidationError) showErrors(form, err.errors);
        else handleError(err, 'welcome');
      }
    });
  });
}
