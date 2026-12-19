/**
 * Printable invoice and receipt documents. Printing goes through the browser print dialog,
 * where "Save as PDF" produces the PDF export. No external PDF library is used.
 */

import { html, raw } from '../core/dom.js';
import { fmtDate, moneyPlain, amountInWords, num } from '../core/utils.js';
import { getSettings } from './settings.js';
import { calcInvoice } from './billing.js';
import { stateCodeOf } from '../data/models.js';

const PRINT_CSS = `
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 12px; margin: 0; padding: 24px; }
  h1 { font-size: 20px; margin: 0; letter-spacing: .04em; }
  .head { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #1e293b; padding-bottom: 12px; margin-bottom: 14px; }
  .firm { display: flex; gap: 12px; }
  .firm img { max-height: 64px; max-width: 120px; object-fit: contain; }
  .firm-name { font-size: 16px; font-weight: 700; }
  .muted { color: #6b7280; }
  .meta td { padding: 2px 0 2px 12px; }
  .parties { display: flex; gap: 24px; margin-bottom: 14px; }
  .parties > div { flex: 1; border: 1px solid #e5e7eb; padding: 10px; border-radius: 4px; }
  .label { font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: #6b7280; margin-bottom: 4px; }
  table.items { width: 100%; border-collapse: collapse; }
  table.items th { background: #f1f5f9; text-align: left; font-size: 11px; padding: 6px; border: 1px solid #e2e8f0; }
  table.items td { padding: 6px; border: 1px solid #e2e8f0; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; }
  .totals { width: 300px; margin-left: auto; margin-top: 10px; border-collapse: collapse; }
  .totals td { padding: 4px 6px; }
  .totals tr.grand td { font-weight: 700; font-size: 14px; border-top: 2px solid #1e293b; }
  .words { margin-top: 8px; font-style: italic; }
  .foot { display: flex; gap: 24px; margin-top: 18px; }
  .foot > div { flex: 1; }
  .sign { text-align: right; margin-top: 40px; }
  .stamp { display: inline-block; border: 2px solid #15803d; color: #15803d; padding: 4px 10px; font-weight: 700; transform: rotate(-4deg); }
  @page { size: A4; margin: 12mm; }
  @media print { body { padding: 0; } }
`;

function firmBlock(firm) {
  return html`<div class="firm">
    ${firm.logo ? html`<img src="${firm.logo}" alt="">` : ''}
    <div>
      <div class="firm-name">${firm.name || 'Firm name not set'}</div>
      ${firm.address ? html`<div>${firm.address}</div>` : ''}
      <div>${[firm.city, firm.state, firm.pincode].filter(Boolean).join(', ')}</div>
      <div>${[firm.phone && `Phone: ${firm.phone}`, firm.email && `Email: ${firm.email}`].filter(Boolean).join(' | ')}</div>
      <div>${[firm.gstin && `GSTIN: ${firm.gstin}`, firm.pan && `PAN: ${firm.pan}`].filter(Boolean).join(' | ')}</div>
    </div>
  </div>`;
}

function clientBlock(client) {
  if (!client) return html`<div class="muted">Client record not found</div>`;
  return html`<div><strong>${client.name}</strong></div>
    ${client.address ? html`<div>${client.address}</div>` : ''}
    <div>${[client.city, client.state, client.pincode].filter(Boolean).join(', ')}</div>
    ${client.gstin ? html`<div>GSTIN: ${client.gstin}</div>` : ''}
    ${client.pan ? html`<div>PAN: ${client.pan}</div>` : ''}
    ${client.state ? html`<div>State code: ${stateCodeOf(client.state)}</div>` : ''}`;
}

export function invoiceHTML(inv, client) {
  const firm = getSettings().firm;
  const c = calcInvoice(inv);
  const taxCols = inv.taxMode !== 'none';
  const title = inv.taxMode === 'none' ? 'INVOICE' : 'TAX INVOICE';
  return html`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${inv.number}</title><style>${raw(PRINT_CSS)}</style></head><body>
    <div class="head">
      ${firmBlock(firm)}
      <div style="text-align:right">
        <h1>${title}</h1>
        <table class="meta" style="margin-left:auto">
          <tr><td class="muted">Invoice no.</td><td><strong>${inv.number}</strong></td></tr>
          <tr><td class="muted">Date</td><td>${fmtDate(inv.date)}</td></tr>
          ${inv.dueDate ? html`<tr><td class="muted">Due date</td><td>${fmtDate(inv.dueDate)}</td></tr>` : ''}
          ${inv.placeOfSupply ? html`<tr><td class="muted">Place of supply</td><td>${inv.placeOfSupply}</td></tr>` : ''}
        </table>
        ${inv.status === 'Paid' ? html`<div class="stamp">PAID</div>` : ''}
        ${inv.status === 'Cancelled' ? html`<div class="stamp" style="color:#b91c1c;border-color:#b91c1c">CANCELLED</div>` : ''}
      </div>
    </div>
    <div class="parties">
      <div><div class="label">Bill to</div>${clientBlock(client)}</div>
      ${inv.reference ? html`<div><div class="label">Reference</div>${inv.reference}</div>` : ''}
    </div>
    <table class="items">
      <thead><tr><th style="width:28px">#</th><th>Description</th><th>SAC</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Discount</th><th class="num">Taxable</th>${taxCols ? html`<th class="num">GST %</th>` : ''}</tr></thead>
      <tbody>${c.lines.map((l, i) => html`<tr>
        <td>${i + 1}</td><td>${l.description}</td><td>${l.sac || ''}</td>
        <td class="num">${num(l.qty, 1)}</td><td class="num">${moneyPlain(l.rate)}</td>
        <td class="num">${l.lineDisc ? moneyPlain(l.lineDisc) : '-'}</td><td class="num">${moneyPlain(l.taxable)}</td>
        ${taxCols ? html`<td class="num">${num(l.gstRate)}%</td>` : ''}
      </tr>`)}</tbody>
    </table>
    <table class="totals">
      <tr><td>Subtotal</td><td class="num">${moneyPlain(c.subtotal)}</td></tr>
      ${c.discountTotal ? html`<tr><td>Discount</td><td class="num">-${moneyPlain(c.discountTotal)}</td></tr>` : ''}
      <tr><td>Taxable value</td><td class="num">${moneyPlain(c.taxable)}</td></tr>
      ${inv.taxMode === 'intra' ? html`<tr><td>CGST</td><td class="num">${moneyPlain(c.cgst)}</td></tr><tr><td>SGST</td><td class="num">${moneyPlain(c.sgst)}</td></tr>` : ''}
      ${inv.taxMode === 'inter' ? html`<tr><td>IGST</td><td class="num">${moneyPlain(c.igst)}</td></tr>` : ''}
      ${c.roundOff ? html`<tr><td>Round off</td><td class="num">${moneyPlain(c.roundOff)}</td></tr>` : ''}
      <tr class="grand"><td>Total (INR)</td><td class="num">${moneyPlain(c.total)}</td></tr>
      ${num(inv.paidAmount) > 0 ? html`<tr><td>Paid</td><td class="num">${moneyPlain(inv.paidAmount)}</td></tr><tr><td><strong>Balance due</strong></td><td class="num"><strong>${moneyPlain(inv.balance)}</strong></td></tr>` : ''}
    </table>
    <div class="words">${amountInWords(c.total)}</div>
    <div class="foot">
      <div>
        ${firm.bankAccount ? html`<div class="label">Bank details</div>
          <div>${firm.bankName}${firm.bankBranch ? `, ${firm.bankBranch}` : ''}</div>
          <div>Account: ${firm.bankAccount}</div><div>IFSC: ${firm.bankIfsc}</div>` : ''}
        ${firm.upiId ? html`<div style="margin-top:6px">UPI: ${firm.upiId}</div>` : ''}
        ${inv.notes ? html`<div class="label" style="margin-top:10px">Notes</div><div>${inv.notes}</div>` : ''}
        ${inv.terms ? html`<div class="label" style="margin-top:10px">Terms</div><div style="white-space:pre-wrap">${inv.terms}</div>` : ''}
      </div>
      <div class="sign">
        <div>For ${firm.name || ''}</div>
        <div style="margin-top:48px">${firm.signatory || 'Authorised signatory'}</div>
      </div>
    </div>
  </body></html>`.toString();
}

export function receiptHTML(payment, inv, client) {
  const firm = getSettings().firm;
  return html`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${payment.receiptNumber}</title><style>${raw(PRINT_CSS)}</style></head><body>
    <div class="head">${firmBlock(firm)}<div style="text-align:right"><h1>PAYMENT RECEIPT</h1>
      <table class="meta" style="margin-left:auto">
        <tr><td class="muted">Receipt no.</td><td><strong>${payment.receiptNumber}</strong></td></tr>
        <tr><td class="muted">Date</td><td>${fmtDate(payment.date)}</td></tr>
      </table></div></div>
    <p>Received with thanks from <strong>${client?.name || ''}</strong> the sum of <strong>Rs ${moneyPlain(payment.amount)}</strong>
      (${amountInWords(payment.amount)}) by ${payment.mode}${payment.reference ? ` (reference ${payment.reference})` : ''}${payment.chequeNo ? `, cheque no. ${payment.chequeNo}${payment.chequeDate ? ` dated ${fmtDate(payment.chequeDate)}` : ''}${payment.bankName ? `, ${payment.bankName}` : ''}` : ''}
      against invoice <strong>${inv?.number || payment.invoiceNumber}</strong>${inv ? ` dated ${fmtDate(inv.date)}` : ''}.</p>
    ${inv ? html`<table class="totals" style="margin-left:0">
      <tr><td>Invoice total</td><td class="num">${moneyPlain(inv.total)}</td></tr>
      <tr><td>Total received to date</td><td class="num">${moneyPlain(inv.paidAmount)}</td></tr>
      <tr class="grand"><td>Balance outstanding</td><td class="num">${moneyPlain(inv.balance)}</td></tr>
    </table>` : ''}
    ${payment.mode === 'Cheque' ? html`<p class="muted">Subject to realisation of the cheque.</p>` : ''}
    <div class="sign"><div>For ${firm.name || ''}</div><div style="margin-top:48px">${firm.signatory || 'Authorised signatory'}</div></div>
  </body></html>`.toString();
}

/** Print an HTML document through a hidden iframe. */
export function printHTML(docHTML) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  frame.onload = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } finally {
      setTimeout(() => frame.remove(), 60000);
    }
  };
  frame.srcdoc = docHTML;
}
