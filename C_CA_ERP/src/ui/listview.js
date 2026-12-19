/**
 * ListView: toolbar filters + sortable, paginated table bound to a container element.
 * It owns one click/input listener on its root, so re-rendering the view never stacks listeners.
 */

import { html, attr, options as renderOptions, raw } from '../core/dom.js';
import { sortBy, matchesSearch, debounce } from '../core/utils.js';
import { setQuery } from '../core/router.js';

/**
 * @param {HTMLElement} root
 * @param {object} cfg
 * @param {Array<{key:string,label:string,render?:Function,sort?:Function|string|false,num?:boolean,cls?:string}>} cfg.columns
 * @param {Array<{key:string,type:'search'|'select'|'checkbox',label?:string,options?:Array,placeholder?:string}>} [cfg.filters]
 * @param {Function} [cfg.filterFn] (row, filterValues) => boolean, applied after search
 * @param {Array<string|Function>} [cfg.searchFields]
 * @param {Function} [cfg.onRowClick]
 * @param {object} [cfg.initial] initial filter values (usually from the URL query)
 * @param {boolean} [cfg.syncUrl]
 */
export function createListView(root, cfg) {
  const state = {
    rows: cfg.rows || [],
    filters: { ...(cfg.initial || {}) },
    sortKey: cfg.initial?.sort || cfg.defaultSort?.key || null,
    sortDir: cfg.initial?.dir || cfg.defaultSort?.dir || 'asc',
    page: 1,
    pageSize: cfg.pageSize || 50,
  };

  root.innerHTML = html`
    ${cfg.filters?.length || cfg.toolbarExtra ? html`<div class="toolbar">
      ${(cfg.filters || []).map((f) => renderFilter(f, state.filters[f.key]))}
      <span class="toolbar__spacer"></span>
      <span class="toolbar__count" data-lv="count"></span>
      ${cfg.toolbarExtra || ''}
    </div>` : ''}
    <div class="table-wrap" data-lv="table"></div>
    <div data-lv="pager"></div>`.toString();

  const tableEl = root.querySelector('[data-lv="table"]');
  const pagerEl = root.querySelector('[data-lv="pager"]');
  const countEl = root.querySelector('[data-lv="count"]');

  function filtered() {
    let rows = state.rows;
    const term = state.filters.q;
    if (term && cfg.searchFields) rows = rows.filter((r) => matchesSearch(r, term, cfg.searchFields));
    if (cfg.filterFn) rows = rows.filter((r) => cfg.filterFn(r, state.filters));
    if (state.sortKey) {
      const col = cfg.columns.find((c) => c.key === state.sortKey);
      if (col) {
        const getter = typeof col.sort === 'function' ? col.sort : typeof col.sort === 'string' ? (r) => r[col.sort] : (r) => r[col.key];
        rows = sortBy(rows, getter, state.sortDir);
      }
    }
    return rows;
  }

  function render() {
    const rows = filtered();
    const pages = Math.max(1, Math.ceil(rows.length / state.pageSize));
    if (state.page > pages) state.page = pages;
    const slice = rows.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
    if (countEl) countEl.textContent = `${rows.length} of ${state.rows.length}`;

    if (!rows.length) {
      tableEl.innerHTML = html`<div class="empty"><div class="empty__title">${state.rows.length ? 'No matching records' : cfg.emptyTitle || 'No records yet'}</div>
        <div>${state.rows.length ? 'Change the search or filters.' : cfg.emptyText || ''}</div>${state.rows.length ? '' : cfg.emptyAction || ''}</div>`.toString();
      pagerEl.innerHTML = '';
      return;
    }

    tableEl.innerHTML = html`<table class="table">
      <thead><tr>${cfg.columns.map((c) => {
        const sortable = c.sort !== false;
        const ind = state.sortKey === c.key ? (state.sortDir === 'asc' ? 'ASC' : 'DESC') : '';
        return html`<th${attr('class', [c.num ? 'num' : '', c.cls || ''].join(' ').trim() || null)}${sortable ? html` data-sort="${c.key}" tabindex="0" aria-sort="${state.sortKey === c.key ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}"` : ''}>${c.label}${ind ? html`<span class="sort-ind">${ind}</span>` : ''}</th>`;
      })}</tr></thead>
      <tbody>${slice.map((r) => html`<tr data-row-id="${r.id}"${cfg.onRowClick ? raw(' class="is-clickable"') : ''}>${cfg.columns.map(
        (c) => html`<td${attr('class', [c.num ? 'num' : '', c.cls || ''].join(' ').trim() || null)}>${c.render ? c.render(r) : r[c.key] ?? ''}</td>`
      )}</tr>`)}</tbody>
      ${cfg.footer ? cfg.footer(rows) : ''}
    </table>`.toString();

    pagerEl.innerHTML = pages > 1 ? html`<div class="pagination">
      <span>Page ${state.page} of ${pages}</span>
      <button type="button" class="btn btn--sm" data-lv-page="${state.page - 1}"${attr('disabled', state.page <= 1)}>Previous</button>
      <button type="button" class="btn btn--sm" data-lv-page="${state.page + 1}"${attr('disabled', state.page >= pages)}>Next</button>
    </div>`.toString() : '';
  }

  function syncUrl() {
    if (!cfg.syncUrl) return;
    const q = { ...state.filters, sort: state.sortKey || '', dir: state.sortKey ? state.sortDir : '' };
    setQuery(q);
  }

  const onFilter = (target) => {
    const key = target.dataset.lvFilter;
    state.filters[key] = target.type === 'checkbox' ? (target.checked ? '1' : '') : target.value;
    state.page = 1;
    syncUrl();
    render();
  };
  const debounced = debounce(onFilter, 150);

  root.addEventListener('input', (e) => {
    if (e.target.dataset?.lvFilter && e.target.type === 'search') debounced(e.target);
  });
  root.addEventListener('change', (e) => {
    if (e.target.dataset?.lvFilter && e.target.type !== 'search') onFilter(e.target);
  });
  const sortHandler = (th) => {
    const key = th.dataset.sort;
    if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    else { state.sortKey = key; state.sortDir = 'asc'; }
    syncUrl();
    render();
  };
  root.addEventListener('keydown', (e) => {
    const th = e.target.closest?.('th[data-sort]');
    if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sortHandler(th); }
  });
  root.addEventListener('click', (e) => {
    const th = e.target.closest('th[data-sort]');
    if (th && root.contains(th)) { sortHandler(th); return; }
    const pg = e.target.closest('[data-lv-page]');
    if (pg) { state.page = Number(pg.dataset.lvPage); render(); return; }
    if (cfg.onRowClick) {
      if (e.target.closest('button, a, input, select, label, textarea')) return;
      const tr = e.target.closest('tr[data-row-id]');
      if (tr) {
        const row = state.rows.find((r) => String(r.id) === tr.dataset.rowId);
        if (row) cfg.onRowClick(row);
      }
    }
  });

  render();

  return {
    setRows(rows) { state.rows = rows; render(); },
    getFiltered: filtered,
    getFilters: () => ({ ...state.filters }),
    refresh: render,
  };
}

function renderFilter(f, value) {
  if (f.type === 'search') {
    return html`<input type="search" class="input toolbar__search" data-lv-filter="${f.key}" placeholder="${f.placeholder || 'Search'}" value="${value || ''}" aria-label="${f.placeholder || 'Search'}">`;
  }
  if (f.type === 'checkbox') {
    return html`<label class="checkbox"><input type="checkbox" data-lv-filter="${f.key}"${value ? raw(' checked') : ''}> ${f.label}</label>`;
  }
  return html`<select class="select" data-lv-filter="${f.key}" aria-label="${f.label}">${renderOptions(f.options || [], value || '', { placeholder: f.placeholder || `All ${f.label.toLowerCase()}` })}</select>`;
}
