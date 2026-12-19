/** Billing: service catalogue, invoices with GST, payments, receipts, printing and exports. */

import { html, options as renderOptions } from '../core/dom.js';
import { db } from '../data/db.js';
import { navigate } from '../core/router.js';
import { INVOICE_STATUS, PAYMENT_MODES, PAYMENT_FIELDS, SERVICE_FIELDS, TAX_MODES, GST_RATES, STATE_OPTIONS } from '../data/models.js';
import { loadLookups } from '../services/lookups.js';
import { getSettings, setSection, peekNumber, nextNumber, currentFY } from '../services/settings.js';
import { logActivity } from '../services/activity.js';
import { calcInvoice, suggestTaxMode, recordPayment, deletePayment, refreshInvoiceBalance, paymentsFor } from '../services/billing.js';
import { invoiceHTML, receiptHTML, printHTML } from '../services/print.js';
import { isReady, callIntegration } from '../services/integrations.js';
import { exportCSV } from '../services/csv.js';
import { createListView } from '../ui/listview.js';
import { openFormModal } from '../ui/form.js';
import { openModal, confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, statusBadge, btn, iconBtn, tabs, dl, dueCell, card, emptyState } from '../ui/components.js';
import { fmtDate, fmtDateTime, money, moneyPlain, num, round2, today, addDays, uid, fyOf, amountInWords } from '../core/utils.js';
import { AppError } from '../core/errors.js';
import { icon } from '../core/icons.js';

let ctx = null;
let lv = null;
let draft = null;

const OPEN = ['Unpaid', 'Partially Paid'];

function billingTabs(active) {
  return tabs([{ key: 'invoices', label: 'Invoices' }, { key: 'payments', label: 'Payments' }, { key: 'services', label: 'Service catalogue' }], active, { hrefBase: '#/billing/' });
}

/* ---------- Invoices list ---------- */

async function renderInvoices() {
  ctx = await loadLookups();
  ctx.invoices = await db.list('invoices');
  const open = ctx.invoices.filter((i) => OPEN.includes(i.status));
  const outstanding = open.reduce((s, i) => s + num(i.balance), 0);
  const overdue = open.filter((i) => i.dueDate && i.dueDate < today());
  const fy = currentFY();
  const fyBilled = ctx.invoices.filter((i) => !['Draft', 'Cancelled'].includes(i.status) && fyOf(i.date, ctx.settings.financialYear.startMonth) === fy).reduce((s, i) => s + num(i.total), 0);
  return html`${pageHeader({
    title: 'Billing',
    subtitle: `Outstanding ${money(outstanding)} across ${open.length} invoices${overdue.length ? `, ${overdue.length} overdue` : ''} | Billed in FY ${fy}: ${money(fyBilled)}`,
    actions: html`${btn('Export CSV', 'inv-export', { iconName: 'download' })}<a class="btn btn--primary" href="#/billing/new">${icon('plus')}New invoice</a>`,
  })}${billingTabs('invoices')}<section class="card"><div id="inv-list"></div></section>`;
}

function mountInvoices(view, route) {
  const t = today();
  const fyOpts = [...new Set(ctx.invoices.map((i) => fyOf(i.date, ctx.settings.financialYear.startMonth)))].sort().reverse();
  lv = createListView(view.querySelector('#inv-list'), {
    rows: ctx.invoices,
    syncUrl: true,
    initial: route.query,
    searchFields: ['number', 'reference', (r) => ctx.clientName(r.clientId), (r) => ctx.clientById.get(r.clientId)?.gstin],
    filters: [
      { key: 'q', type: 'search', placeholder: 'Search number, client, GSTIN' },
      { key: 'status', type: 'select', label: 'Status', options: [{ value: 'open', label: 'Outstanding' }, ...INVOICE_STATUS] },
      { key: 'clientId', type: 'select', label: 'Clients', options: ctx.clients.map((c) => ({ value: c.id, label: c.name })) },
      { key: 'fy', type: 'select', label: 'Years', options: fyOpts },
      { key: 'overdue', type: 'checkbox', label: 'Overdue only' },
    ],
    filterFn: (r, f) => (!f.status || (f.status === 'open' ? OPEN.includes(r.status) : r.status === f.status))
      && (!f.clientId || r.clientId === f.clientId)
      && (!f.fy || fyOf(r.date, ctx.settings.financialYear.startMonth) === f.fy)
      && (!f.overdue || (OPEN.includes(r.status) && r.dueDate && r.dueDate < t)),
    defaultSort: { key: 'date', dir: 'desc' },
    columns: [
      { key: 'number', label: 'Invoice', render: (r) => html`<a class="cell-title" href="#/billing/invoice/${r.id}">${r.number || 'Draft'}</a>` },
      { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
      { key: 'client', label: 'Client', sort: (r) => ctx.clientName(r.clientId), render: (r) => html`<a href="#/clients/${r.clientId}?tab=invoices">${ctx.clientName(r.clientId)}</a>` },
      { key: 'dueDate', label: 'Due', render: (r) => dueCell(r.dueDate, !OPEN.includes(r.status)) },
      { key: 'total', label: 'Total', num: true, render: (r) => money(r.total) },
      { key: 'paidAmount', label: 'Paid', num: true, render: (r) => money(r.paidAmount) },
      { key: 'balance', label: 'Balance', num: true, render: (r) => (OPEN.includes(r.status) ? html`<strong>${money(r.balance)}</strong>` : money(0)) },
      { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) },
      {
        key: 'actions', label: '', sort: false, cls: 'actions',
        render: (r) => html`${OPEN.includes(r.status) ? iconBtn('rupee', 'inv-pay', 'Record payment', `data-id="${r.id}"`) : ''}${r.status !== 'Draft' ? iconBtn('printer', 'inv-print', 'Print or save PDF', `data-id="${r.id}"`) : ''}`,
      },
    ],
    footer: (rows) => html`<tfoot><tr><td colspan="4">Total of ${rows.length} invoices</td>
      <td class="num">${money(rows.filter((r) => r.status !== 'Cancelled' && r.status !== 'Draft').reduce((s, r) => s + num(r.total), 0))}</td>
      <td class="num">${money(rows.reduce((s, r) => s + num(r.paidAmount), 0))}</td>
      <td class="num">${money(rows.filter((r) => OPEN.includes(r.status)).reduce((s, r) => s + num(r.balance), 0))}</td><td colspan="2"></td></tr></tfoot>`,
    onRowClick: (r) => navigate(`billing/invoice/${r.id}`),
    emptyTitle: 'No invoices yet',
    emptyText: 'Create invoices for clients and record payments against them.',
    emptyAction: html`<a class="btn btn--primary" href="#/billing/new">New invoice</a>`,
  });
}

/* ---------- Invoice editor ---------- */

function emptyLine() {
  return { key: uid(), serviceId: '', description: '', sac: '', qty: 1, rate: 0, discountPct: 0, gstRate: 18 };
}

async function renderEditor(route) {
  ctx = await loadLookups();
  const s = getSettings();
  const editingId = route.segments[0] === 'edit' ? route.segments[1] : null;
  if (editingId) {
    const inv = await db.get('invoices', editingId);
    if (!inv) return emptyState('Invoice not found');
    if (inv.status === 'Cancelled') return emptyState('Cancelled invoices cannot be edited', '', html`<a class="btn" href="#/billing/invoice/${inv.id}">Back</a>`);
    draft = { ...inv, items: (inv.items || []).map((it) => ({ ...it, key: uid() })) };
  } else {
    const client = route.query.client ? ctx.clientById.get(route.query.client) : null;
    draft = {
      clientId: client?.id || '', number: '', date: today(), dueDate: addDays(today(), Number(s.invoice.defaultDueDays) || 0),
      taxMode: client ? suggestTaxMode(client) : (s.firm.gstin ? 'intra' : 'none'), placeOfSupply: client?.state || s.firm.state || '',
      reference: '', items: [emptyLine()], discount: 0, notes: s.invoice.notes || '', terms: s.invoice.terms || '',
    };
  }
  if (!ctx.clients.length) return html`${pageHeader({ title: 'New invoice' })}${emptyState('Add a client first', 'Invoices are raised against client records.', html`<a class="btn btn--primary" href="#/clients?new=1">New client</a>`)}`;
  const nextNo = draft.number || (await peekNumber('invoice', draft.date));
  const isDraft = !draft.id || draft.status === 'Draft';

  return html`${pageHeader({
    breadcrumb: html`<a href="#/billing">Billing</a>`,
    title: draft.id ? `Edit ${draft.number || 'draft invoice'}` : 'New invoice',
    subtitle: draft.number ? '' : `Number on issue: ${nextNo}`,
    actions: html`<a class="btn" href="${draft.id ? `#/billing/invoice/${draft.id}` : '#/billing'}">Cancel</a>
      ${isDraft ? btn('Save draft', 'ed-save', { attrs: 'data-mode="draft"' }) : ''}
      ${btn(isDraft ? 'Save and issue' : 'Save changes', 'ed-save', { primary: true, attrs: `data-mode="${isDraft ? 'issue' : 'save'}"` })}`,
  })}
  ${!getSettings().firm.name ? html`<div class="alert alert--warning">Firm details are not set. Printed invoices will not show your firm name. <a href="#/settings/firm">Enter firm details</a></div>` : ''}
  <form id="inv-editor" novalidate>
    <section class="card"><div class="card__body"><div class="form-grid form-grid--3">
      <div class="field"><label for="ed-client">Client <span class="req">*</span></label>
        <select class="select" id="ed-client" data-ed="clientId">${renderOptions(ctx.clients.filter((c) => c.status !== 'Inactive' || c.id === draft.clientId).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` })), draft.clientId, { placeholder: 'Select client' })}</select>
        <span class="field__error" data-err="clientId" hidden></span></div>
      <div class="field"><label for="ed-date">Invoice date <span class="req">*</span></label><input class="input" type="date" id="ed-date" data-ed="date" value="${draft.date}"><span class="field__error" data-err="date" hidden></span></div>
      <div class="field"><label for="ed-due">Due date</label><input class="input" type="date" id="ed-due" data-ed="dueDate" value="${draft.dueDate || ''}"><span class="field__error" data-err="dueDate" hidden></span></div>
      <div class="field"><label for="ed-tax">GST</label><select class="select" id="ed-tax" data-ed="taxMode">${renderOptions(TAX_MODES, draft.taxMode)}</select>
        <span class="field__hint" id="ed-tax-hint"></span></div>
      <div class="field"><label for="ed-pos">Place of supply</label><select class="select" id="ed-pos" data-ed="placeOfSupply">${renderOptions(STATE_OPTIONS, draft.placeOfSupply, { placeholder: 'Not specified' })}</select></div>
      <div class="field"><label for="ed-ref">Reference</label><input class="input" id="ed-ref" data-ed="reference" value="${draft.reference || ''}" placeholder="Engagement or PO reference"></div>
      ${isDraft && !draft.number ? html`<div class="field"><label for="ed-num">Invoice number</label><input class="input" id="ed-num" data-ed="number" value="" placeholder="Automatic: ${nextNo}"><span class="field__hint">Leave blank for automatic numbering</span><span class="field__error" data-err="number" hidden></span></div>` : ''}
    </div></div></section>

    <section class="card"><div class="card__header"><h2>Line items</h2>${btn('Add line', 'ed-add-line', { sm: true, iconName: 'plus' })}</div>
      <div class="table-wrap"><table class="table line-items"><thead><tr>
        <th style="min-width:160px">Service</th><th style="min-width:220px">Description</th><th>SAC</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Disc %</th><th>GST %</th><th class="num">Amount</th><th></th>
      </tr></thead><tbody id="ed-lines">${draft.items.map(lineRow)}</tbody></table></div>
      <div class="card__body"><span class="field__error" data-err="items" hidden></span>
        <div class="row" style="align-items:flex-start">
          <div style="flex:1;min-width:260px" class="stack">
            <div class="field"><label for="ed-notes">Notes</label><textarea class="textarea" id="ed-notes" data-ed="notes" rows="2">${draft.notes || ''}</textarea></div>
            <div class="field"><label for="ed-terms">Terms</label><textarea class="textarea" id="ed-terms" data-ed="terms" rows="3">${draft.terms || ''}</textarea></div>
          </div>
          <div class="totals" id="ed-totals"></div>
        </div>
      </div>
    </section>
  </form>`;
}

function lineRow(it) {
  const services = getSettings().services.filter((s) => s.active !== false);
  return html`<tr data-line="${it.key}">
    <td><select class="select" data-li="serviceId" aria-label="Service">${renderOptions(services.map((s) => ({ value: s.id, label: s.name })), it.serviceId, { placeholder: services.length ? 'Custom' : 'No services set up' })}</select></td>
    <td><input class="input" data-li="description" value="${it.description}" aria-label="Description"></td>
    <td><input class="input" data-li="sac" value="${it.sac || ''}" style="width:90px" aria-label="SAC"></td>
    <td><input class="input" type="number" min="0" step="any" data-li="qty" value="${it.qty}" style="width:70px;text-align:right" aria-label="Quantity"></td>
    <td><input class="input" type="number" min="0" step="0.01" data-li="rate" value="${it.rate}" style="width:110px;text-align:right" aria-label="Rate"></td>
    <td><input class="input" type="number" min="0" max="100" step="0.01" data-li="discountPct" value="${it.discountPct || 0}" style="width:70px;text-align:right" aria-label="Discount percent"></td>
    <td><select class="select" data-li="gstRate" style="width:80px" aria-label="GST rate">${renderOptions(GST_RATES.map((r) => ({ value: r, label: `${r}%` })), it.gstRate)}</select></td>
    <td class="num" data-li-amount>${moneyPlain(num(it.qty, 1) * num(it.rate) * (1 - num(it.discountPct) / 100))}</td>
    <td class="actions">${iconBtn('trash', 'ed-remove-line', 'Remove line', `data-key="${it.key}"`)}</td>
  </tr>`;
}

function renderTotals(root) {
  const c = calcInvoice(draft);
  const lineDisc = round2(c.lines.reduce((sum, l) => sum + l.lineDisc, 0));
  root.querySelector('#ed-totals').innerHTML = html`
    <div class="totals__row"><span>Subtotal</span><span>${moneyPlain(c.subtotal)}</span></div>
    ${lineDisc > 0 ? html`<div class="totals__row"><span>Line discounts</span><span>-${moneyPlain(lineDisc)}</span></div>` : ''}
    <div class="totals__row"><label for="ed-discount">Additional discount</label><input class="input" type="number" min="0" step="0.01" id="ed-discount" data-ed="discount" value="${draft.discount || 0}" style="width:120px;height:28px;text-align:right"></div>
    <div class="totals__row"><span>Taxable value</span><span>${moneyPlain(c.taxable)}</span></div>
    ${draft.taxMode === 'intra' ? html`<div class="totals__row"><span>CGST</span><span>${moneyPlain(c.cgst)}</span></div><div class="totals__row"><span>SGST</span><span>${moneyPlain(c.sgst)}</span></div>` : ''}
    ${draft.taxMode === 'inter' ? html`<div class="totals__row"><span>IGST</span><span>${moneyPlain(c.igst)}</span></div>` : ''}
    ${c.roundOff ? html`<div class="totals__row"><span>Round off</span><span>${moneyPlain(c.roundOff)}</span></div>` : ''}
    <div class="totals__row totals__row--grand"><span>Total</span><span>${money(c.total)}</span></div>
    <div class="text-sm text-muted">${amountInWords(c.total)}</div>
    ${draft.id && num(draft.paidAmount) > 0 ? html`<div class="totals__row"><span>Already paid</span><span>${money(draft.paidAmount)}</span></div>` : ''}`.toString();
  root.querySelectorAll('#ed-lines tr[data-line]').forEach((tr) => {
    const it = draft.items.find((x) => x.key === tr.dataset.line);
    const cell = tr.querySelector('[data-li-amount]');
    if (it && cell) cell.textContent = moneyPlain(round2(num(it.qty, 1) * num(it.rate) * (1 - num(it.discountPct) / 100)));
  });
}

function updateTaxHint(root) {
  const client = ctx.clientById.get(draft.clientId);
  const hint = root.querySelector('#ed-tax-hint');
  if (!hint) return;
  const suggested = client ? suggestTaxMode(client) : null;
  hint.textContent = suggested && suggested !== draft.taxMode ? `Suggested for this client: ${TAX_MODES.find((m) => m.value === suggested).label}` : '';
}

function mountEditor(view) {
  const root = view.querySelector('#inv-editor');
  if (!root) return;
  renderTotals(view);
  updateTaxHint(view);
  const onField = (e) => {
    const el = e.target;
    if (el.dataset.ed) {
      const k = el.dataset.ed;
      draft[k] = ['discount'].includes(k) ? num(el.value) : el.value;
      if (k === 'clientId' && e.type === 'change') {
        const client = ctx.clientById.get(draft.clientId);
        if (client) {
          draft.taxMode = suggestTaxMode(client);
          root.querySelector('#ed-tax').value = draft.taxMode;
          if (client.state) { draft.placeOfSupply = client.state; root.querySelector('#ed-pos').value = client.state; }
        }
      }
      if (k === 'clientId' || k === 'taxMode') updateTaxHint(view);
      if (k !== 'discount' || e.type === 'change') renderTotals(view);
      else renderTotalsDeferred(view);
      return;
    }
    if (el.dataset.li) {
      const tr = el.closest('tr[data-line]');
      const it = draft.items.find((x) => x.key === tr.dataset.line);
      if (!it) return;
      const k = el.dataset.li;
      it[k] = ['qty', 'rate', 'discountPct', 'gstRate'].includes(k) ? num(el.value) : el.value;
      if (k === 'serviceId' && e.type === 'change') {
        const svc = getSettings().services.find((s) => s.id === el.value);
        if (svc) {
          Object.assign(it, { description: svc.name, sac: svc.sac || '', rate: num(svc.fee), gstRate: num(svc.gstRate) });
          tr.outerHTML = lineRow(it).toString();
        }
      }
      renderTotals(view);
    }
  };
  root.addEventListener('input', onField);
  root.addEventListener('change', onField);
}

let totalsTimer;
function renderTotalsDeferred(view) {
  clearTimeout(totalsTimer);
  totalsTimer = setTimeout(() => {
    const active = document.activeElement?.id;
    renderTotals(view);
    if (active === 'ed-discount') {
      const inp = view.querySelector('#ed-discount');
      inp.focus();
      inp.setSelectionRange?.(inp.value.length, inp.value.length);
    }
  }, 400);
}

function editorErrors(view, errors) {
  view.querySelectorAll('[data-err]').forEach((el) => {
    const msg = errors[el.dataset.err];
    el.textContent = msg || '';
    el.hidden = !msg;
  });
  if (Object.keys(errors).length) toast('Please correct the highlighted fields', 'error');
}

async function saveEditor(mode, view) {
  const errors = {};
  if (!draft.clientId) errors.clientId = 'Select a client';
  if (!draft.date) errors.date = 'Invoice date is required';
  if (draft.dueDate && draft.date && draft.dueDate < draft.date) errors.dueDate = 'Due date cannot be before the invoice date';
  const items = draft.items.filter((it) => it.description.trim() || num(it.rate));
  if (!items.length) errors.items = 'Add at least one line item';
  else if (items.some((it) => !it.description.trim())) errors.items = 'Every line needs a description';
  else if (items.some((it) => num(it.qty, 1) <= 0 || num(it.rate) < 0 || num(it.discountPct) < 0 || num(it.discountPct) > 100)) errors.items = 'Quantity must be above zero, rate cannot be negative and discount must be between 0 and 100';
  const manualNo = (draft.number || '').trim();
  if (manualNo && (await db.byIndex('invoices', 'number', manualNo)).some((i) => i.id !== draft.id)) errors.number = 'This invoice number is already used';
  editorErrors(view, errors);
  if (Object.keys(errors).length) return;

  const cleanItems = items.map(({ key, ...rest }) => ({ ...rest, qty: num(rest.qty, 1), rate: round2(rest.rate), discountPct: num(rest.discountPct), gstRate: num(rest.gstRate) }));
  const c = calcInvoice({ items: cleanItems, discount: draft.discount, taxMode: draft.taxMode });
  if (draft.id && c.total < num(draft.paidAmount)) {
    editorErrors(view, { items: `The total cannot be lower than the amount already received (${money(draft.paidAmount)})` });
    return;
  }
  const payload = {
    clientId: draft.clientId, date: draft.date, dueDate: draft.dueDate || '', taxMode: draft.taxMode, placeOfSupply: draft.placeOfSupply || '',
    reference: draft.reference || '', items: cleanItems, discount: round2(draft.discount), notes: draft.notes || '', terms: draft.terms || '',
    subtotal: c.subtotal, discountTotal: c.discountTotal, taxable: c.taxable, cgst: c.cgst, sgst: c.sgst, igst: c.igst, tax: c.tax, roundOff: c.roundOff, total: c.total,
  };
  const issuing = mode === 'issue';
  let number = draft.number || '';
  if (issuing && !number) number = manualNo || (await nextNumber('invoice', draft.date));
  let saved;
  if (draft.id) {
    const status = issuing ? 'Unpaid' : draft.status;
    saved = await db.update('invoices', draft.id, { ...payload, number, status });
    saved = await refreshInvoiceBalance(saved.id);
    await logActivity(issuing ? 'invoice issued' : 'invoice updated', `Invoice ${number || 'draft'} ${issuing ? 'issued' : 'updated'} for ${money(c.total)}`, { entityType: 'invoice', entityId: saved.id, clientId: saved.clientId });
  } else {
    saved = await db.create('invoices', { ...payload, number, status: issuing ? 'Unpaid' : 'Draft', paidAmount: 0, balance: c.total });
    await logActivity(issuing ? 'invoice issued' : 'invoice drafted', `Invoice ${number || '(draft)'} ${issuing ? 'issued' : 'drafted'} for ${money(c.total)}`, { entityType: 'invoice', entityId: saved.id, clientId: saved.clientId });
  }
  toast(issuing ? `Invoice ${number} issued` : 'Invoice saved', 'success');
  draft = null;
  navigate(`billing/invoice/${saved.id}`);
}

/* ---------- Invoice detail ---------- */

async function renderInvoice(id) {
  const inv = await db.get('invoices', id);
  if (!inv) return emptyState('Invoice not found', '', html`<a class="btn" href="#/billing">Back to billing</a>`);
  ctx = await loadLookups();
  const client = ctx.clientById.get(inv.clientId);
  const pays = (await paymentsFor(id)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const c = calcInvoice(inv);
  const payReady = OPEN.includes(inv.status) && (await isReady('payments'));
  return html`${pageHeader({
    breadcrumb: html`<a href="#/billing">Billing</a>`,
    title: inv.number ? `Invoice ${inv.number}` : 'Draft invoice',
    subtitle: html`${statusBadge(inv.status)} <a href="#/clients/${inv.clientId}">${client?.name || 'Unknown client'}</a> | ${fmtDate(inv.date)}`,
    actions: html`
      ${inv.status === 'Draft' ? html`${btn('Delete draft', 'inv-delete', { danger: true, attrs: `data-id="${id}"` })}<a class="btn" href="#/billing/edit/${id}">Edit</a>${btn('Issue invoice', 'inv-issue', { primary: true, attrs: `data-id="${id}"` })}` : ''}
      ${!['Draft', 'Cancelled'].includes(inv.status) ? html`
        ${!pays.length ? btn('Cancel invoice', 'inv-cancel', { danger: true, attrs: `data-id="${id}"` }) : ''}
        <a class="btn" href="#/billing/edit/${id}">${icon('edit')}Edit</a>
        ${payReady ? btn('Payment link', 'inv-link', { iconName: 'link', attrs: `data-id="${id}"` }) : ''}
        ${btn('Print / PDF', 'inv-print', { iconName: 'printer', attrs: `data-id="${id}"` })}
        ${OPEN.includes(inv.status) ? btn('Record payment', 'inv-pay', { primary: true, iconName: 'rupee', attrs: `data-id="${id}"` }) : ''}` : ''}`,
  })}
  <div class="grid grid--main-side">
    <div class="stack">
      ${card({ title: 'Line items', flush: true, body: html`<div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>Description</th><th>SAC</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Discount</th><th class="num">Taxable</th><th class="num">GST</th></tr></thead><tbody>
        ${c.lines.map((l, i) => html`<tr><td>${i + 1}</td><td>${l.description}</td><td>${l.sac || ''}</td><td class="num">${l.qty}</td><td class="num">${moneyPlain(l.rate)}</td><td class="num">${l.lineDisc ? moneyPlain(l.lineDisc) : '-'}</td><td class="num">${moneyPlain(l.taxable)}</td><td class="num">${inv.taxMode === 'none' ? '-' : `${l.gstRate}%`}</td></tr>`)}
        </tbody></table></div>
        <div class="card__body"><div class="totals">
          <div class="totals__row"><span>Taxable value</span><span>${moneyPlain(c.taxable)}</span></div>
          ${inv.taxMode === 'intra' ? html`<div class="totals__row"><span>CGST</span><span>${moneyPlain(c.cgst)}</span></div><div class="totals__row"><span>SGST</span><span>${moneyPlain(c.sgst)}</span></div>` : ''}
          ${inv.taxMode === 'inter' ? html`<div class="totals__row"><span>IGST</span><span>${moneyPlain(c.igst)}</span></div>` : ''}
          ${c.roundOff ? html`<div class="totals__row"><span>Round off</span><span>${moneyPlain(c.roundOff)}</span></div>` : ''}
          <div class="totals__row totals__row--grand"><span>Total</span><span>${money(inv.total)}</span></div>
          <div class="totals__row"><span>Paid</span><span>${money(inv.paidAmount)}</span></div>
          <div class="totals__row"><strong>Balance</strong><strong class="${num(inv.balance) > 0 && OPEN.includes(inv.status) ? 'text-danger' : ''}">${money(OPEN.includes(inv.status) ? inv.balance : 0)}</strong></div>
        </div></div>` })}
      ${card({ title: 'Payments', flush: true, body: pays.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Receipt</th><th>Date</th><th>Mode</th><th>Reference</th><th class="num">Amount</th><th></th></tr></thead><tbody>
        ${pays.map((p) => html`<tr><td>${p.receiptNumber}</td><td>${fmtDate(p.date)}</td><td>${p.mode}</td><td>${p.reference || p.chequeNo || ''}</td><td class="num">${money(p.amount)}</td>
          <td class="actions">${iconBtn('printer', 'pay-receipt', 'Print receipt', `data-id="${p.id}"`)}${iconBtn('trash', 'pay-delete', 'Delete payment', `data-id="${p.id}"`)}</td></tr>`)}
        </tbody></table></div>` : emptyState('No payments recorded') })}
    </div>
    ${card({ title: 'Details', body: dl([
      ['Client', client ? html`<a href="#/clients/${client.id}">${client.name}</a>` : ''], ['GSTIN', client?.gstin || ''],
      ['Invoice date', fmtDate(inv.date)], ['Due date', dueCell(inv.dueDate, !OPEN.includes(inv.status))],
      ['GST', TAX_MODES.find((m) => m.value === inv.taxMode)?.label], ['Place of supply', inv.placeOfSupply || ''],
      ['Reference', inv.reference || ''], ['Notes', inv.notes || ''],
      ...(inv.paymentLinkUrl ? [['Payment link', html`<a href="${inv.paymentLinkUrl}" target="_blank" rel="noopener noreferrer">Open link</a>`]] : []),
      ['Created', fmtDateTime(inv.createdAt)], ['Updated', fmtDateTime(inv.updatedAt)],
    ]) })}
  </div>`;
}

async function openPaymentForm(invoiceId) {
  const inv = await db.require('invoices', invoiceId, 'Invoice');
  const lk = await loadLookups();
  return openFormModal({
    title: `Record payment for ${inv.number}`,
    fields: PAYMENT_FIELDS,
    values: { date: today(), amount: round2(inv.balance), mode: 'UPI' },
    ctx: lk,
    intro: html`<div class="alert alert--info">Invoice total ${money(inv.total)}, received ${money(inv.paidAmount)}, balance <strong>${money(inv.balance)}</strong>. Enter a smaller amount for a part payment.</div>`,
    submitText: 'Record payment',
    onSubmit: async (data) => {
      const { payment, invoice } = await recordPayment(invoiceId, data);
      toast(`Receipt ${payment.receiptNumber} recorded. Balance ${money(invoice.balance)}.`, 'success');
    },
  });
}

async function printInvoice(id) {
  const inv = await db.require('invoices', id, 'Invoice');
  const client = await db.get('clients', inv.clientId);
  printHTML(invoiceHTML(inv, client));
}

async function printReceipt(paymentId) {
  const p = await db.require('payments', paymentId, 'Payment');
  const [inv, client] = await Promise.all([db.get('invoices', p.invoiceId), db.get('clients', p.clientId)]);
  printHTML(receiptHTML(p, inv, client));
}

/* ---------- Payments list ---------- */

async function renderPayments() {
  ctx = await loadLookups();
  ctx.payments = await db.list('payments');
  const total = ctx.payments.reduce((s, p) => s + num(p.amount), 0);
  return html`${pageHeader({
    title: 'Billing',
    subtitle: `${ctx.payments.length} payments | ${money(total)} received`,
    actions: btn('Export CSV', 'pay-export', { iconName: 'download' }),
  })}${billingTabs('payments')}<section class="card"><div id="pay-list"></div></section>`;
}

function mountPayments(view, route) {
  lv = createListView(view.querySelector('#pay-list'), {
    rows: ctx.payments,
    syncUrl: true,
    initial: route.query,
    searchFields: ['receiptNumber', 'invoiceNumber', 'reference', 'chequeNo', (r) => ctx.clientName(r.clientId)],
    filters: [
      { key: 'q', type: 'search', placeholder: 'Search receipt, invoice, client, reference' },
      { key: 'mode', type: 'select', label: 'Modes', options: PAYMENT_MODES },
      { key: 'clientId', type: 'select', label: 'Clients', options: ctx.clients.map((c) => ({ value: c.id, label: c.name })) },
      { key: 'month', type: 'select', label: 'Months', options: [...new Set(ctx.payments.map((p) => (p.date || '').slice(0, 7)))].sort().reverse() },
    ],
    filterFn: (r, f) => (!f.mode || r.mode === f.mode) && (!f.clientId || r.clientId === f.clientId) && (!f.month || (r.date || '').startsWith(f.month)),
    defaultSort: { key: 'date', dir: 'desc' },
    columns: [
      { key: 'receiptNumber', label: 'Receipt', render: (r) => html`<span class="mono">${r.receiptNumber}</span>` },
      { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
      { key: 'client', label: 'Client', sort: (r) => ctx.clientName(r.clientId), render: (r) => ctx.clientName(r.clientId) },
      { key: 'invoiceNumber', label: 'Invoice', render: (r) => html`<a href="#/billing/invoice/${r.invoiceId}">${r.invoiceNumber}</a>` },
      { key: 'mode', label: 'Mode' },
      { key: 'reference', label: 'Reference', render: (r) => r.reference || r.chequeNo || '' },
      { key: 'amount', label: 'Amount', num: true, render: (r) => money(r.amount) },
      { key: 'actions', label: '', sort: false, cls: 'actions', render: (r) => html`${iconBtn('printer', 'pay-receipt', 'Print receipt', `data-id="${r.id}"`)}${iconBtn('trash', 'pay-delete', 'Delete', `data-id="${r.id}"`)}` },
    ],
    footer: (rows) => html`<tfoot><tr><td colspan="6">Total of ${rows.length} payments</td><td class="num">${money(rows.reduce((s, r) => s + num(r.amount), 0))}</td><td></td></tr></tfoot>`,
    emptyTitle: 'No payments recorded',
    emptyText: 'Record payments from an invoice.',
  });
}

/* ---------- Service catalogue ---------- */

async function renderServices() {
  const services = getSettings().services;
  return html`${pageHeader({
    title: 'Billing',
    subtitle: `${services.length} services in the catalogue`,
    actions: btn('New service', 'svc-new', { primary: true, iconName: 'plus' }),
  })}${billingTabs('services')}
  <section class="card">${services.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Service</th><th>SAC</th><th class="num">Default fee</th><th class="num">GST</th><th>Status</th><th></th></tr></thead><tbody>
    ${services.map((s) => html`<tr><td class="cell-title">${s.name}<div class="cell-sub">${s.description || ''}</div></td><td class="mono">${s.sac || ''}</td><td class="num">${money(s.fee)}</td><td class="num">${s.gstRate}%</td>
      <td>${statusBadge(s.active === false ? 'Inactive' : 'Active')}</td><td class="actions">${iconBtn('edit', 'svc-edit', 'Edit', `data-id="${s.id}"`)}${iconBtn('trash', 'svc-delete', 'Delete', `data-id="${s.id}"`)}</td></tr>`)}
  </tbody></table></div>` : emptyState('No services yet', 'Add the services you bill for. Each line item on an invoice can start from a catalogue service.', btn('New service', 'svc-new', { primary: true }))}</section>`;
}

function openServiceForm(existing) {
  return openFormModal({
    title: existing ? `Edit ${existing.name}` : 'New service',
    fields: SERVICE_FIELDS,
    values: existing || { active: true, gstRate: 18, fee: 0 },
    ctx: { settings: getSettings() },
    onSubmit: async (data) => {
      const list = [...getSettings().services];
      if (list.some((s) => s.name.toLowerCase() === data.name.toLowerCase() && s.id !== existing?.id)) throw new AppError('A service with this name already exists.');
      const rec = { ...data, gstRate: num(data.gstRate), fee: round2(data.fee) };
      if (existing) list.splice(list.findIndex((s) => s.id === existing.id), 1, { ...existing, ...rec });
      else list.push({ id: uid(), ...rec });
      await setSection('services', list);
      toast('Service saved', 'success');
    },
  });
}

/* ---------- Module ---------- */

export default {
  key: 'billing',
  title: 'Billing',
  icon: 'receipt',
  render: (route) => {
    const s = route.segments[0];
    if (s === 'new' || s === 'edit') return renderEditor(route);
    if (s === 'invoice') return renderInvoice(route.segments[1]);
    if (s === 'payments') return renderPayments();
    if (s === 'services') return renderServices();
    return renderInvoices();
  },
  mount: (view, route) => {
    const s = route.segments[0];
    lv = null;
    if (s === 'new' || s === 'edit') mountEditor(view);
    else if (s === 'payments') mountPayments(view, route);
    else if (!s || s === 'invoices') mountInvoices(view, route);
  },
  actions: {
    'ed-add-line': (e, el) => {
      const it = emptyLine();
      draft.items.push(it);
      const tbody = document.getElementById('ed-lines');
      tbody.insertAdjacentHTML('beforeend', lineRow(it).toString());
      tbody.lastElementChild.querySelector('select')?.focus();
    },
    'ed-remove-line': (e, el) => {
      if (draft.items.length === 1) { toast('An invoice needs at least one line.', 'warning'); return; }
      draft.items = draft.items.filter((x) => x.key !== el.dataset.key);
      el.closest('tr').remove();
      renderTotals(document.getElementById('view'));
    },
    'ed-save': (e, el) => saveEditor(el.dataset.mode, document.getElementById('view')),
    'inv-pay': (e, el) => openPaymentForm(el.dataset.id),
    'inv-print': (e, el) => printInvoice(el.dataset.id),
    'inv-issue': async (e, el) => {
      const inv = await db.require('invoices', el.dataset.id, 'Invoice');
      if (!(await confirmDialog({ title: 'Issue invoice', message: 'Issuing assigns the next invoice number. Continue?', confirmText: 'Issue' }))) return;
      const number = inv.number || (await nextNumber('invoice', inv.date));
      await db.update('invoices', inv.id, { number, status: 'Unpaid', balance: inv.total, paidAmount: 0 });
      await logActivity('invoice issued', `Invoice ${number} issued for ${money(inv.total)}`, { entityType: 'invoice', entityId: inv.id, clientId: inv.clientId });
      toast(`Invoice ${number} issued`, 'success');
    },
    'inv-cancel': async (e, el) => {
      const inv = await db.require('invoices', el.dataset.id, 'Invoice');
      if ((await paymentsFor(inv.id)).length) throw new AppError('Delete the payments recorded against this invoice before cancelling it.');
      if (!(await confirmDialog({ title: 'Cancel invoice', message: `Cancel invoice ${inv.number}? The number stays used and the invoice is kept for records.`, confirmText: 'Cancel invoice', danger: true }))) return;
      await db.update('invoices', inv.id, { status: 'Cancelled', balance: 0 });
      await logActivity('invoice cancelled', `Invoice ${inv.number} cancelled`, { entityType: 'invoice', entityId: inv.id, clientId: inv.clientId });
      toast('Invoice cancelled', 'success');
    },
    'inv-delete': async (e, el) => {
      const inv = await db.require('invoices', el.dataset.id, 'Invoice');
      if (inv.status !== 'Draft') throw new AppError('Only draft invoices can be deleted. Cancel issued invoices instead.');
      if (!(await confirmDialog({ title: 'Delete draft', message: 'Delete this draft invoice?', confirmText: 'Delete', danger: true }))) return;
      await db.remove('invoices', inv.id);
      await logActivity('invoice deleted', 'Draft invoice deleted', { entityType: 'invoice', entityId: inv.id, clientId: inv.clientId });
      navigate('billing');
    },
    'inv-link': async (e, el) => {
      const inv = await db.require('invoices', el.dataset.id, 'Invoice');
      const client = await db.get('clients', inv.clientId);
      const res = await callIntegration('payments', 'payments/link', {
        invoiceId: inv.id, invoiceNumber: inv.number, amount: inv.balance, currency: 'INR',
        client: { name: client?.name, email: client?.email, mobile: client?.mobile },
      });
      if (!res.url || !/^https:\/\//.test(res.url)) throw new AppError('The payment service did not return a valid https link.');
      await db.update('invoices', inv.id, { paymentLinkUrl: res.url, paymentLinkId: res.id || '' });
      const m = openModal({
        title: 'Payment link',
        size: 'sm',
        body: html`<p>Share this link with the client. Record the payment in Billing once it is received.</p><input class="input" readonly value="${res.url}">`,
        footer: html`<button type="button" class="btn" data-action="modal-close">Close</button><button type="button" class="btn btn--primary" data-action="copy-link">Copy link</button>`,
        actions: { 'copy-link': async () => { await navigator.clipboard.writeText(res.url); toast('Link copied', 'success'); m.close(); } },
      });
    },
    'inv-export': () => {
      const rows = lv ? lv.getFiltered() : ctx.invoices;
      exportCSV(rows, [
        { key: 'number', label: 'Invoice number' }, { key: 'date', label: 'Date' }, { key: 'dueDate', label: 'Due date' },
        { key: 'client', label: 'Client', get: (r) => ctx.clientName(r.clientId) }, { key: 'gstin', label: 'Client GSTIN', get: (r) => ctx.clientById.get(r.clientId)?.gstin || '' },
        { key: 'taxable', label: 'Taxable value' }, { key: 'cgst', label: 'CGST' }, { key: 'sgst', label: 'SGST' }, { key: 'igst', label: 'IGST' },
        { key: 'roundOff', label: 'Round off' }, { key: 'total', label: 'Total' }, { key: 'paidAmount', label: 'Paid' }, { key: 'balance', label: 'Balance' }, { key: 'status', label: 'Status' },
      ], `invoices-${today()}.csv`);
    },
    'pay-receipt': (e, el) => printReceipt(el.dataset.id),
    'pay-delete': async (e, el) => {
      const p = await db.require('payments', el.dataset.id, 'Payment');
      if (!(await confirmDialog({ title: 'Delete payment', message: `Delete receipt ${p.receiptNumber} for ${money(p.amount)}? The invoice balance will be recalculated.`, confirmText: 'Delete', danger: true }))) return;
      await deletePayment(p.id);
      toast('Payment deleted', 'success');
    },
    'pay-export': () => {
      const rows = lv ? lv.getFiltered() : ctx.payments;
      exportCSV(rows, [
        { key: 'receiptNumber', label: 'Receipt' }, { key: 'date', label: 'Date' }, { key: 'client', label: 'Client', get: (r) => ctx.clientName(r.clientId) },
        { key: 'invoiceNumber', label: 'Invoice' }, { key: 'mode', label: 'Mode' }, { key: 'reference', label: 'Reference' }, { key: 'chequeNo', label: 'Cheque number' },
        { key: 'bankName', label: 'Bank' }, { key: 'amount', label: 'Amount' }, { key: 'notes', label: 'Notes' },
      ], `payments-${today()}.csv`);
    },
    'svc-new': () => openServiceForm(null),
    'svc-edit': (e, el) => openServiceForm(getSettings().services.find((s) => s.id === el.dataset.id)),
    'svc-delete': async (e, el) => {
      const svc = getSettings().services.find((s) => s.id === el.dataset.id);
      if (!svc || !(await confirmDialog({ title: 'Delete service', message: `Delete "${svc.name}" from the catalogue? Existing invoices are not affected.`, confirmText: 'Delete', danger: true }))) return;
      await setSection('services', getSettings().services.filter((s) => s.id !== svc.id));
      toast('Service deleted', 'success');
    },
  },
};

