/**
 * Form rendering from field definitions, value reading, error display and dependent-field refresh.
 */

import { html, attr, options as renderOptions, checked, raw, qsa } from '../core/dom.js';
import { normalize, validate, hasErrors } from '../core/validate.js';
import { ValidationError, handleError } from '../core/errors.js';
import { openModal } from './modal.js';

const isVisible = (f, values) => (typeof f.showIf === 'function' ? !!f.showIf(values) : true);
const isRequired = (f, values) => (typeof f.required === 'function' ? !!f.required(values) : !!f.required);

function resolveOptions(f, ctx, values) {
  const opts = typeof f.options === 'function' ? f.options(ctx, values) : f.options || [];
  return opts.map((o) => (typeof o === 'object' ? o : { value: o, label: String(o) }));
}

function inputFor(f, value, ctx, values, id) {
  const common = html`${attr('id', id)}${attr('name', f.name)}${attr('readonly', !!f.readonly)}${attr('placeholder', f.placeholder)}${attr('maxlength', f.maxLength)}`;
  switch (f.type) {
    case 'textarea':
      return html`<textarea class="textarea" ${common} rows="${f.rows || 3}">${value ?? ''}</textarea>`;
    case 'select':
      return html`<select class="select" ${attr('id', id)}${attr('name', f.name)}${attr('disabled', !!f.readonly)}>
        ${renderOptions(resolveOptions(f, ctx, values), value ?? '', { placeholder: f.placeholder !== undefined ? f.placeholder : (isRequired(f, values) ? 'Select' : undefined) })}
      </select>`;
    case 'combo': {
      const listId = `${id}-list`;
      return html`<input class="input" ${common} list="${listId}" value="${value ?? ''}" autocomplete="off">
        <datalist id="${listId}">${resolveOptions(f, ctx, values).map((o) => html`<option value="${o.value}"></option>`)}</datalist>`;
    }
    case 'checkbox':
      return html`<label class="checkbox"><input type="checkbox" ${attr('id', id)}${attr('name', f.name)}${checked(!!value)}${attr('disabled', !!f.readonly)}> ${f.checkboxLabel || 'Yes'}</label>`;
    case 'multiselect': {
      const set = new Set(Array.isArray(value) ? value : []);
      const opts = resolveOptions(f, ctx, values);
      return html`<div class="checkbox-list" ${attr('id', id)}>${opts.length ? opts.map(
        (o) => html`<label class="checkbox"><input type="checkbox" name="${f.name}" value="${o.value}"${checked(set.has(String(o.value)))}> ${o.label}</label>`
      ) : html`<span class="text-muted text-sm">No options configured. Add them in Settings.</span>`}</div>`;
    }
    case 'money':
    case 'number':
      return html`<input class="input" type="number" step="${f.step || (f.type === 'money' ? '0.01' : 'any')}" ${common}${attr('min', f.min)}${attr('max', f.max)} value="${value ?? ''}" inputmode="decimal">`;
    case 'mobile':
      return html`<input class="input" type="tel" ${common} value="${value ?? ''}" inputmode="tel" autocomplete="tel">`;
    case 'email':
      return html`<input class="input" type="email" ${common} value="${value ?? ''}" autocomplete="email">`;
    case 'date':
    case 'time':
    case 'datetime-local':
      return html`<input class="input" type="${f.type}" ${common} value="${value ?? ''}">`;
    default:
      return html`<input class="input" type="text" ${common} value="${value ?? ''}"${f.upper ? raw(' style="text-transform:uppercase"') : ''}>`;
  }
}

export function renderField(f, values, ctx, error, formId = 'f') {
  if (f.type === 'section') return html`<div class="form-section-title">${f.label}</div>`;
  const id = `${formId}-${f.name}`;
  let value = values[f.name];
  if ((value === undefined || value === null || value === '') && f.computeDefault) value = f.computeDefault(values);
  if (value === undefined || value === null) value = f.default ?? (f.type === 'multiselect' ? [] : '');
  const visible = isVisible(f, values);
  const multi = f.type === 'multiselect' || f.type === 'checkbox';
  return html`<div class="field${f.full ? ' field--full' : ''}${error ? ' has-error' : ''}" data-field="${f.name}"${visible ? '' : raw(' hidden')}>
    ${multi ? html`<span class="field__label">${f.label}${isRequired(f, values) ? html` <span class="req">*</span>` : ''}</span>`
      : html`<label for="${id}">${f.label}${isRequired(f, values) ? html` <span class="req">*</span>` : ''}</label>`}
    ${inputFor(f, value, ctx, values, id)}
    ${f.hint ? html`<span class="field__hint">${f.hint}</span>` : ''}
    <span class="field__error"${error ? '' : raw(' hidden')}>${error || ''}</span>
  </div>`;
}

export function renderFields(fields, values = {}, ctx = {}, errors = {}, { formId = 'f', columns = 2 } = {}) {
  return html`<div class="form-grid${columns === 3 ? ' form-grid--3' : ''}">${fields.map((f) => renderField(f, values, ctx, errors[f.name], formId))}</div>`;
}

/** Read raw values for the given fields from a form element. */
export function readForm(formEl, fields) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'section') continue;
    if (f.type === 'multiselect') {
      out[f.name] = qsa(`input[name="${CSS.escape(f.name)}"]:checked`, formEl).map((i) => i.value);
    } else if (f.type === 'checkbox') {
      out[f.name] = !!formEl.querySelector(`[name="${CSS.escape(f.name)}"]`)?.checked;
    } else {
      out[f.name] = formEl.querySelector(`[name="${CSS.escape(f.name)}"]`)?.value ?? '';
    }
  }
  return out;
}

export function showErrors(formEl, errors) {
  qsa('.field', formEl).forEach((el) => {
    const name = el.dataset.field;
    const msg = errors[name];
    el.classList.toggle('has-error', !!msg);
    const errEl = el.querySelector('.field__error');
    if (errEl) { errEl.textContent = msg || ''; errEl.hidden = !msg; }
  });
  const firstBad = formEl.querySelector('.field.has-error input, .field.has-error select, .field.has-error textarea');
  firstBad?.focus();
}

/** Normalize and validate visible fields. Throws ValidationError. */
export function collect(formEl, fields) {
  const rawValues = readForm(formEl, fields);
  const visible = fields.filter((f) => f.type !== 'section' && isVisible(f, rawValues));
  const data = normalize(visible, rawValues);
  for (const f of fields) if (f.type !== 'section' && !visible.includes(f)) data[f.name] = f.type === 'multiselect' ? [] : f.type === 'checkbox' ? false : '';
  const errors = validate(visible, data);
  if (hasErrors(errors)) throw new ValidationError(errors);
  return data;
}

/** Re-render dependent and conditional fields when a controlling field changes. Returns a cleanup function. */
export function bindDependencies(formEl, fields, ctx, formId = 'f') {
  const handler = (e) => {
    const name = e.target?.name;
    if (!name) return;
    const values = readForm(formEl, fields);
    for (const f of fields) {
      if (f.type === 'section') continue;
      const dependent = f.dependsOn === name || (Array.isArray(f.dependsOn) && f.dependsOn.includes(name));
      const conditional = typeof f.showIf === 'function';
      const requiredFn = typeof f.required === 'function';
      if (!dependent && !conditional && !requiredFn) continue;
      const el = formEl.querySelector(`[data-field="${CSS.escape(f.name)}"]`);
      if (!el) continue;
      const v = { ...values };
      if (dependent && f.computeDefault) v[f.name] = f.computeDefault(values);
      if (dependent && f.type === 'select') {
        const opts = resolveOptions(f, ctx, values).map((o) => String(o.value));
        if (!opts.includes(String(v[f.name]))) v[f.name] = '';
      }
      const tmp = document.createElement('div');
      tmp.innerHTML = renderField(f, v, ctx, null, formId).toString();
      el.replaceWith(tmp.firstElementChild);
    }
  };
  formEl.addEventListener('change', handler);
  return () => formEl.removeEventListener('change', handler);
}

/**
 * Generic create/edit modal.
 * onSubmit(data, modal) may throw ValidationError to show field errors; other errors show a toast.
 */
export function openFormModal({ title, fields, values = {}, ctx = {}, submitText = 'Save', size = 'md', intro, onSubmit, columns = 2, extraActions = {}, footerLeft }) {
  const formId = `fm${Date.now().toString(36)}`;
  const modal = openModal({
    title,
    size,
    body: html`<form data-form="modal" novalidate id="${formId}">${intro || ''}${renderFields(fields, values, ctx, {}, { formId, columns })}</form>`,
    footer: html`${footerLeft ? html`<div class="left">${footerLeft}</div>` : ''}
      <button type="button" class="btn" data-action="modal-close">Cancel</button>
      <button type="button" class="btn btn--primary" data-action="form-save">${submitText}</button>`,
    actions: extraActions,
  });
  const formEl = modal.el.querySelector('form');
  modal.addCleanup(bindDependencies(formEl, fields, ctx, formId));
  const save = async () => {
    const btn = modal.el.querySelector('[data-action="form-save"]');
    if (btn.disabled) return;
    try {
      const data = collect(formEl, fields);
      btn.disabled = true;
      await onSubmit(data, modal);
      modal.close(data);
    } catch (err) {
      if (err instanceof ValidationError) showErrors(formEl, err.errors);
      else handleError(err, title);
    } finally {
      if (document.contains(btn)) btn.disabled = false;
    }
  };
  modal.actions['form-save'] = save;
  modal.onSubmit = save;
  modal.form = formEl;
  return modal;
}
