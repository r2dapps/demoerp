import { escapeHtml } from '../core/utils.js';

export function showToast(message, type = 'info', duration = 3200) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), duration);
}

export function renderEmptyState(title, actionLabel = '', actionAttr = '') {
  return `
    <div class="empty-state">
      <div class="empty-state-title">${escapeHtml(title)}</div>
      ${actionLabel ? `<div class="empty-state-actions"><button type="button" class="btn btn-primary btn-sm" ${actionAttr}>${escapeHtml(actionLabel)}</button></div>` : ''}
    </div>
  `;
}

export function statusPill(label, variant = 'neutral') {
  return `<span class="pill pill-${variant}">${escapeHtml(label)}</span>`;
}

export function openModal({ title, bodyHtml, footerHtml = '', size = '', onMount = null }) {
  const root = document.getElementById('modal-root');
  if (!root) return () => {};

  root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <div class="modal ${size ? `modal-${size}` : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="modal-header">
          <h3 class="modal-title">${escapeHtml(title)}</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-modal-close aria-label="Close">Close</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>
    </div>
  `;

  const close = () => {
    root.innerHTML = '';
    document.removeEventListener('keydown', onKey);
  };

  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };

  document.addEventListener('keydown', onKey);
  root.querySelector('[data-modal-close]')?.addEventListener('click', close);
  root.querySelector('[data-modal-backdrop]')?.addEventListener('click', (e) => {
    if (e.target.hasAttribute('data-modal-backdrop')) close();
  });

  if (typeof onMount === 'function') {
    onMount(root.querySelector('.modal'), close);
  }
  return close;
}

export function confirmDialog({ title = 'Confirm Action', message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (val) => {
      if (resolved) return;
      resolved = true;
      close();
      resolve(val);
    };
    const close = openModal({
      title,
      size: 'sm',
      bodyHtml: `<p style="margin:0;color:var(--text-secondary);">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn" data-confirm-cancel>Cancel</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm-ok>${escapeHtml(confirmLabel)}</button>
      `,
      onMount: (modal) => {
        modal.querySelector('[data-confirm-cancel]')?.addEventListener('click', () => finish(false));
        modal.querySelector('[data-confirm-ok]')?.addEventListener('click', () => finish(true));
      },
    });
  });
}

export function openDrawer({ title, bodyHtml, onMount = null }) {
  const root = document.getElementById('drawer-root');
  if (!root) return () => {};

  root.innerHTML = `
    <div class="drawer-backdrop" data-drawer-backdrop></div>
    <div class="drawer" role="dialog" aria-label="${escapeHtml(title)}">
      <div class="modal-header">
        <h3 class="modal-title">${escapeHtml(title)}</h3>
        <button type="button" class="btn btn-ghost btn-sm" data-drawer-close>Close</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
    </div>
  `;

  const close = () => {
    root.innerHTML = '';
  };

  root.querySelector('[data-drawer-close]')?.addEventListener('click', close);
  root.querySelector('[data-drawer-backdrop]')?.addEventListener('click', close);

  if (typeof onMount === 'function') {
    onMount(root.querySelector('.drawer'), close);
  }
  return close;
}

export function showFieldErrors(formEl, fieldErrors = {}) {
  formEl.querySelectorAll('.form-error').forEach((el) => el.remove());
  for (const [name, msg] of Object.entries(fieldErrors)) {
    const field = formEl.querySelector(`[name="${CSS.escape(name)}"]`);
    if (field) {
      const err = document.createElement('div');
      err.className = 'form-error';
      err.textContent = msg;
      field.closest('.form-field')?.appendChild(err);
    }
  }
}

export function selectOptionsHtml(options, selected = '', includeEmpty = '') {
  const head = includeEmpty !== null
    ? `<option value="">${escapeHtml(includeEmpty)}</option>`
    : '';
  return head + options.map((opt) => {
    const val = typeof opt === 'string' ? opt : opt.value;
    const lbl = typeof opt === 'string' ? opt : opt.label;
    return `<option value="${escapeHtml(val)}" ${val === selected ? 'selected' : ''}>${escapeHtml(lbl)}</option>`;
  }).join('');
}
