/**
 * Modal dialogs. Each open modal owns an `actions` map; the global click delegate in main.js
 * routes [data-action] clicks inside a modal to that map first.
 */

import { html, esc, raw } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { emit } from '../core/events.js';

const stack = [];

export function topModal() { return stack[stack.length - 1] || null; }
export function modalFor(el) { return stack.find((m) => m.el.contains(el)) || null; }

/**
 * @param {object} o
 * @param {string} o.title
 * @param {*} o.body       SafeHTML
 * @param {*} [o.footer]   SafeHTML
 * @param {'sm'|'md'|'lg'|'xl'} [o.size]
 * @param {Record<string,Function>} [o.actions]  handlers receive (event, target, modal)
 * @param {Function} [o.onClose]
 */
export function openModal({ title, body, footer, size = 'md', actions = {}, onClose, onSubmit } = {}) {
  const root = document.getElementById('modal-root');
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const titleId = `modal-title-${Date.now()}`;
  backdrop.innerHTML = html`
    <div class="modal modal--${size}" role="dialog" aria-modal="true" aria-labelledby="${titleId}">
      <div class="modal__header">
        <h2 id="${titleId}">${title}</h2>
        <button type="button" class="icon-btn" data-action="modal-close" aria-label="Close">${icon('x')}</button>
      </div>
      <div class="modal__body">${body}</div>
      ${footer ? html`<div class="modal__footer">${footer}</div>` : ''}
    </div>`.toString();
  root.appendChild(backdrop);

  const previousFocus = document.activeElement;
  const cleanups = [];
  const modal = {
    el: backdrop,
    body: backdrop.querySelector('.modal__body'),
    actions: { ...actions },
    onSubmit,
    addCleanup(fn) { cleanups.push(fn); },
    setBody(content) { this.body.innerHTML = content.toString(); },
    closed: false,
    close(result) {
      if (modal.closed) return;
      modal.closed = true;
      const i = stack.indexOf(modal);
      if (i >= 0) stack.splice(i, 1);
      cleanups.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
      backdrop.remove();
      if (previousFocus && document.contains(previousFocus)) previousFocus.focus();
      onClose?.(result);
      emit('modal:closed');
    },
  };
  modal.actions['modal-close'] = () => modal.close();
  stack.push(modal);

  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) modal.close();
  });

  const first = backdrop.querySelector('.modal__body input:not([readonly]):not([type=hidden]), .modal__body select, .modal__body textarea, .modal__body button');
  (first || backdrop.querySelector('.modal')).focus?.();
  return modal;
}

export function closeTopModal() {
  topModal()?.close();
}

export function confirmDialog({ title = 'Confirm', message, confirmText = 'Confirm', danger = false, details } = {}) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (v) => { if (!resolved) { resolved = true; resolve(v); } };
    const m = openModal({
      title,
      size: 'sm',
      body: html`<p>${message}</p>${details ? html`<div class="alert alert--warning">${details}</div>` : ''}`,
      footer: html`
        <button type="button" class="btn" data-action="modal-close">Cancel</button>
        <button type="button" class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-action="confirm-ok">${confirmText}</button>`,
      actions: { 'confirm-ok': () => { finish(true); m.close(); } },
      onClose: () => finish(false),
    });
    m.el.querySelector('[data-action="confirm-ok"]').focus();
  });
}

/** Ask for a single text value. Resolves to the string, or null when cancelled. */
export function promptDialog({ title, label, value = '', required = true, multiline = false, confirmText = 'Save' }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const field = multiline
      ? `<textarea class="textarea" name="value" rows="3">${esc(value)}</textarea>`
      : `<input class="input" name="value" value="${esc(value)}">`;
    const m = openModal({
      title,
      size: 'sm',
      body: html`<form data-form="prompt"><div class="field"><label>${label}</label>${raw(field)}</div><div class="field__error" hidden></div></form>`,
      footer: html`<button type="button" class="btn" data-action="modal-close">Cancel</button>
        <button type="button" class="btn btn--primary" data-action="prompt-ok">${confirmText}</button>`,
      actions: {
        'prompt-ok': () => {
          const v = m.el.querySelector('[name=value]').value.trim();
          if (required && !v) {
            const err = m.el.querySelector('.field__error');
            err.textContent = `${label} is required`;
            err.hidden = false;
            return;
          }
          finish(v);
          m.close();
        },
      },
      onSubmit: () => m.actions['prompt-ok'](),
      onClose: () => finish(null),
    });
  });
}
