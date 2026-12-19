/** Small presentational helpers shared by all modules. */

import { html, raw } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { toneOf } from '../data/models.js';
import { fmtDate, today } from '../core/utils.js';

export function pageHeader({ title, subtitle, actions, breadcrumb }) {
  return html`<div class="page-header">
    <div class="page-header__titles">
      ${breadcrumb ? html`<div class="breadcrumb">${breadcrumb}</div>` : ''}
      <h1>${title}</h1>
      ${subtitle ? html`<div class="page-header__sub">${subtitle}</div>` : ''}
    </div>
    ${actions ? html`<div class="page-header__actions">${actions}</div>` : ''}
  </div>`;
}

export function badge(text, tone = '') {
  if (!text) return '';
  return html`<span class="badge${tone ? ` badge--${tone}` : ''}">${text}</span>`;
}

export const statusBadge = (status) => badge(status, toneOf(status));

export function btn(label, action, { primary, danger, sm, ghost, iconName, attrs = '', title, disabled } = {}) {
  const cls = ['btn', primary && 'btn--primary', danger && 'btn--danger', sm && 'btn--sm', ghost && 'btn--ghost'].filter(Boolean).join(' ');
  return html`<button type="button" class="${cls}" data-action="${action}"${raw(attrs ? ` ${attrs}` : '')}${title ? html` title="${title}"` : ''}${disabled ? raw(' disabled') : ''}>${iconName ? icon(iconName) : ''}${label}</button>`;
}

export function iconBtn(iconName, action, label, attrs = '') {
  return html`<button type="button" class="icon-btn icon-btn--sm" data-action="${action}" aria-label="${label}" title="${label}"${raw(attrs ? ` ${attrs}` : '')}>${icon(iconName)}</button>`;
}

export function emptyState(title, text, action) {
  return html`<div class="empty"><div class="empty__title">${title}</div>${text ? html`<div>${text}</div>` : ''}${action || ''}</div>`;
}

export function stat({ label, value, hint, href, tone }) {
  const inner = html`<div class="stat__label">${label}</div><div class="stat__value">${value}</div>${hint ? html`<div class="stat__hint">${hint}</div>` : ''}`;
  const cls = `stat${tone ? ` stat--${tone}` : ''}`;
  return href ? html`<a class="${cls}" href="${href}">${inner}</a>` : html`<div class="${cls}">${inner}</div>`;
}

export function tabs(items, active, { action = 'tab', hrefBase } = {}) {
  return html`<div class="tabs" role="tablist">${items.map((t) => {
    const isActive = t.key === active;
    const count = t.count !== undefined ? html`<span class="tab__count">${t.count}</span>` : '';
    return hrefBase
      ? html`<a class="tab${isActive ? ' is-active' : ''}" role="tab" aria-selected="${isActive}" href="${hrefBase}${t.key}">${t.label}${count}</a>`
      : html`<button type="button" class="tab${isActive ? ' is-active' : ''}" role="tab" aria-selected="${isActive}" data-action="${action}" data-tab="${t.key}">${t.label}${count}</button>`;
  })}</div>`;
}

export function dl(pairs) {
  return html`<dl class="dl">${pairs.filter(([, v]) => v !== undefined).map(([k, v]) => html`<dt>${k}</dt><dd>${v === '' || v === null ? html`<span class="text-muted">-</span>` : v}</dd>`)}</dl>`;
}

/** Due date cell: shows date plus overdue/today markers. */
export function dueCell(dateKey, done = false) {
  if (!dateKey) return html`<span class="text-muted">-</span>`;
  const t = today();
  if (!done && dateKey < t) return html`<span class="text-danger nowrap">${fmtDate(dateKey)}</span> ${badge('Overdue', 'danger')}`;
  if (!done && dateKey === t) return html`<span class="text-warning nowrap">${fmtDate(dateKey)}</span> ${badge('Today', 'warning')}`;
  return html`<span class="nowrap">${fmtDate(dateKey)}</span>`;
}

export function card({ title, actions, body, flush }) {
  return html`<section class="card">
    ${title ? html`<div class="card__header"><h2>${title}</h2>${actions || ''}</div>` : ''}
    <div class="card__body${flush ? ' card__body--flush' : ''}">${body}</div>
  </section>`;
}

export function loading(text = 'Loading') {
  return html`<div class="loading">${text}</div>`;
}
