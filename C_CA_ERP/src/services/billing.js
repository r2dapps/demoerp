/** Invoice arithmetic and payment bookkeeping. All amounts rounded to 2 decimals. */

import { db } from '../data/db.js';
import { round2, num, today } from '../core/utils.js';
import { nextNumber, getSettings } from './settings.js';
import { logActivity } from './activity.js';
import { AppError } from '../core/errors.js';
import { stateCodeOf } from '../data/models.js';

/**
 * Line: { description, sac, qty, rate, discountPct, gstRate }
 * Invoice-level: discount (flat amount, applied before tax proportionally), taxMode intra|inter|none
 */
export function calcInvoice({ items = [], discount = 0, taxMode = 'intra' }) {
  const lines = items.map((it) => {
    const gross = round2(num(it.qty, 1) * num(it.rate));
    const lineDisc = round2(gross * (num(it.discountPct) / 100));
    return { ...it, gross, lineDisc, net: round2(gross - lineDisc) };
  });
  const subtotal = round2(lines.reduce((s, l) => s + l.gross, 0));
  const lineDiscounts = round2(lines.reduce((s, l) => s + l.lineDisc, 0));
  const netBeforeInvDisc = round2(subtotal - lineDiscounts);
  const invDisc = Math.min(round2(num(discount)), netBeforeInvDisc);

  let taxable = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  for (const l of lines) {
    const share = netBeforeInvDisc > 0 ? l.net / netBeforeInvDisc : 0;
    const lineTaxable = round2(l.net - invDisc * share);
    l.taxable = lineTaxable;
    taxable += lineTaxable;
    const rate = taxMode === 'none' ? 0 : num(l.gstRate);
    if (taxMode === 'inter') igst += lineTaxable * rate / 100;
    else if (taxMode === 'intra') { cgst += lineTaxable * rate / 200; sgst += lineTaxable * rate / 200; }
  }
  taxable = round2(taxable);
  cgst = round2(cgst); sgst = round2(sgst); igst = round2(igst);
  const totalBeforeRound = round2(taxable + cgst + sgst + igst);
  const total = Math.round(totalBeforeRound);
  const roundOff = round2(total - totalBeforeRound);
  return {
    lines, subtotal, discountTotal: round2(lineDiscounts + invDisc), taxable,
    cgst, sgst, igst, tax: round2(cgst + sgst + igst), roundOff, total,
  };
}

/** Decide tax mode from the firm state and the client state (or GSTIN state code). */
export function suggestTaxMode(client) {
  const firm = getSettings().firm;
  if (!firm.gstin) return 'none';
  const firmCode = firm.gstin.slice(0, 2) || stateCodeOf(firm.state);
  const clientCode = client?.gstin ? client.gstin.slice(0, 2) : stateCodeOf(client?.state);
  if (!clientCode || !firmCode) return 'intra';
  return firmCode === clientCode ? 'intra' : 'inter';
}

export function invoiceStatus(inv, paidAmount) {
  if (inv.status === 'Draft' || inv.status === 'Cancelled') return inv.status;
  const paid = round2(paidAmount);
  if (paid <= 0) return 'Unpaid';
  if (paid + 0.005 >= inv.total) return 'Paid';
  return 'Partially Paid';
}

export async function paymentsFor(invoiceId) {
  return db.byIndex('payments', 'invoiceId', invoiceId);
}

/** Recalculate paid amount, balance and status from payment records. */
export async function refreshInvoiceBalance(invoiceId) {
  const inv = await db.require('invoices', invoiceId, 'Invoice');
  const pays = await paymentsFor(invoiceId);
  const paid = round2(pays.reduce((s, p) => s + num(p.amount), 0));
  const status = invoiceStatus(inv, paid);
  return db.update('invoices', invoiceId, { paidAmount: paid, balance: round2(inv.total - paid), status });
}

export async function recordPayment(invoiceId, data) {
  const inv = await db.require('invoices', invoiceId, 'Invoice');
  if (inv.status === 'Draft') throw new AppError('Issue the invoice before recording payments.');
  if (inv.status === 'Cancelled') throw new AppError('Payments cannot be recorded against a cancelled invoice.');
  const balance = round2(inv.total - num(inv.paidAmount));
  if (round2(data.amount) > balance + 0.005) {
    throw new AppError(`Amount exceeds the outstanding balance of ${balance.toFixed(2)}.`);
  }
  const receiptNumber = await nextNumber('receipt', data.date || today());
  const payment = await db.create('payments', {
    ...data, amount: round2(data.amount), invoiceId, clientId: inv.clientId, invoiceNumber: inv.number, receiptNumber,
  });
  const updated = await refreshInvoiceBalance(invoiceId);
  await logActivity('payment', `Payment ${receiptNumber} of ${payment.amount.toFixed(2)} received against ${inv.number} (${data.mode})`, {
    entityType: 'invoice', entityId: invoiceId, clientId: inv.clientId,
  });
  return { payment, invoice: updated };
}

export async function deletePayment(paymentId) {
  const p = await db.require('payments', paymentId, 'Payment');
  await db.remove('payments', paymentId);
  await refreshInvoiceBalance(p.invoiceId);
  await logActivity('payment deleted', `Payment ${p.receiptNumber} of ${num(p.amount).toFixed(2)} deleted from ${p.invoiceNumber}`, {
    entityType: 'invoice', entityId: p.invoiceId, clientId: p.clientId,
  });
}
