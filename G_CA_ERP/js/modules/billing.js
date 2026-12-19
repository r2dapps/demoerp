import { INVOICE_STATUSES, PAYMENT_MODES, STORES } from '../core/constants.js';
import { getErrorMessage } from '../core/errors.js';
import {
  downloadText,
  escapeHtml,
  formatCurrencyIN,
  formatDateIN,
  labelFromOptions,
  round2,
  toCsv,
  todayIST,
} from '../core/utils.js';
import { dataService } from '../db/dataService.js';
import {
  confirmDialog,
  openModal,
  renderEmptyState,
  selectOptionsHtml,
  showFieldErrors,
  showToast,
  statusPill,
} from '../ui/components.js';

export async function renderBilling(container) {
  let tab = 'invoices'; // invoices | payments
  let statusFilter = '';

  const render = async () => {
    const [invoices, payments, clients] = await Promise.all([
      dataService.getAll(STORES.INVOICES),
      dataService.getAll(STORES.PAYMENTS),
      dataService.getAll(STORES.CLIENTS),
    ]);
    const clientMap = new Map(clients.map((c) => [c.id, c.name]));
    const invMap = new Map(invoices.map((i) => [i.id, i.invoiceNumber]));

    const totalBilled = round2(invoices.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + i.totalAmount, 0));
    const totalCollected = round2(payments.reduce((s, p) => s + p.amount, 0));
    const totalOutstanding = round2(invoices.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + i.balanceAmount, 0));

    const filteredInv = invoices
      .filter((i) => !statusFilter || i.status === statusFilter)
      .sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Total Billed</div><div class="kpi-value">${formatCurrencyIN(totalBilled, { decimals: 0 })}</div></div>
        <div class="kpi-card"><div class="kpi-label">Total Collected</div><div class="kpi-value success">${formatCurrencyIN(totalCollected, { decimals: 0 })}</div></div>
        <div class="kpi-card"><div class="kpi-label">Outstanding</div><div class="kpi-value ${totalOutstanding > 0 ? 'danger' : ''}">${formatCurrencyIN(totalOutstanding, { decimals: 0 })}</div></div>
      </div>
      <div class="tabs">
        <button type="button" class="tab-btn ${tab === 'invoices' ? 'active' : ''}" data-btab="invoices">Invoices (${invoices.length})</button>
        <button type="button" class="tab-btn ${tab === 'payments' ? 'active' : ''}" data-btab="payments">Payments &amp; Receipts (${payments.length})</button>
      </div>
      <div class="toolbar">
        <div class="toolbar-group">
          ${tab === 'invoices' ? `<select class="select input-inline" id="inv-status-filter">${selectOptionsHtml(INVOICE_STATUSES, statusFilter, 'All Statuses')}</select>` : ''}
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn" id="export-inv-csv">Export CSV</button>
          <button type="button" class="btn btn-primary" id="new-inv-btn">Create Invoice</button>
        </div>
      </div>
      <div class="panel">
        <div class="table-wrap" id="billing-table-wrap"></div>
      </div>
    `;

    const wrap = container.querySelector('#billing-table-wrap');
    if (tab === 'invoices') {
      wrap.innerHTML = filteredInv.length === 0
        ? renderEmptyState('No invoices created yet.', 'Create Invoice', 'data-empty-new-inv')
        : `<table class="data-table">
            <thead><tr><th>Invoice No</th><th>Client</th><th>Issue Date</th><th>Due Date</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th><th class="actions-cell">Actions</th></tr></thead>
            <tbody>
              ${filteredInv.map((i) => `
                <tr>
                  <td class="mono fw-600">${escapeHtml(i.invoiceNumber)}</td>
                  <td>${escapeHtml(clientMap.get(i.clientId) || 'Unknown')}</td>
                  <td>${escapeHtml(formatDateIN(i.issueDate))}</td>
                  <td>${escapeHtml(formatDateIN(i.dueDate))}</td>
                  <td class="num">${formatCurrencyIN(i.totalAmount)}</td>
                  <td class="num">${formatCurrencyIN(i.paidAmount)}</td>
                  <td class="num ${i.balanceAmount > 0 ? 'text-danger' : ''}">${formatCurrencyIN(i.balanceAmount)}</td>
                  <td>${statusPill(labelFromOptions(INVOICE_STATUSES, i.status), i.status === 'paid' ? 'success' : i.status === 'partial' ? 'warning' : i.status === 'cancelled' ? 'danger' : 'neutral')}</td>
                  <td class="actions-cell">
                    ${i.balanceAmount > 0 && i.status !== 'cancelled' ? `<button type="button" class="btn btn-sm btn-primary" data-pay-inv="${i.id}">Pay</button>` : ''}
                    <button type="button" class="btn btn-sm" data-print-inv="${i.id}">Print / PDF</button>
                    <button type="button" class="btn btn-sm" data-edit-inv="${i.id}">Edit</button>
                    <button type="button" class="btn btn-sm btn-danger" data-del-inv="${i.id}">Delete</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>`;
    } else {
      const sorted = [...payments].sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
      wrap.innerHTML = sorted.length === 0
        ? renderEmptyState('No payments recorded yet.')
        : `<table class="data-table">
            <thead><tr><th>Receipt No</th><th>Invoice No</th><th>Client</th><th>Date</th><th>Mode</th><th>Reference</th><th class="num">Amount</th><th class="actions-cell">Actions</th></tr></thead>
            <tbody>
              ${sorted.map((p) => `
                <tr>
                  <td class="mono fw-600">${escapeHtml(p.receiptNumber)}</td>
                  <td class="mono">${escapeHtml(invMap.get(p.invoiceId) || '—')}</td>
                  <td>${escapeHtml(clientMap.get(p.clientId) || '—')}</td>
                  <td>${escapeHtml(formatDateIN(p.paymentDate))}</td>
                  <td>${escapeHtml(labelFromOptions(PAYMENT_MODES, p.mode))}</td>
                  <td class="mono">${escapeHtml(p.referenceNo || '—')}</td>
                  <td class="num text-success">${formatCurrencyIN(p.amount)}</td>
                  <td class="actions-cell">
                    <button type="button" class="btn btn-sm" data-print-rcp="${p.id}">Receipt</button>
                    <button type="button" class="btn btn-sm btn-danger" data-del-pay="${p.id}">Delete</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>`;
    }

    container.querySelector('#inv-status-filter')?.addEventListener('change', (e) => { statusFilter = e.target.value; render(); });
    container.querySelector('#new-inv-btn')?.addEventListener('click', () => openInvoiceModal(null, render));
    container.querySelector('[data-empty-new-inv]')?.addEventListener('click', () => openInvoiceModal(null, render));
    container.querySelector('#export-inv-csv')?.addEventListener('click', () => {
      const csv = toCsv([
        { label: 'Invoice No', key: 'invoiceNumber' },
        { label: 'Client', value: (r) => clientMap.get(r.clientId) || '' },
        { label: 'Issue Date', key: 'issueDate' },
        { label: 'Due Date', key: 'dueDate' },
        { label: 'Total', key: 'totalAmount' },
        { label: 'Paid', key: 'paidAmount' },
        { label: 'Balance', key: 'balanceAmount' },
        { label: 'Status', key: 'status' },
      ], invoices);
      downloadText(csv, `Invoices_${todayIST()}.csv`, 'text/csv;charset=utf-8');
      showToast('Invoices CSV exported.', 'success');
    });
  };

  const onClick = async (e) => {
    const tbtn = e.target.closest('[data-btab]');
    if (tbtn) { tab = tbtn.dataset.btab; render(); return; }
    const payBtn = e.target.closest('[data-pay-inv]');
    if (payBtn) { openPaymentModal(payBtn.dataset.payInv, render); return; }
    const editBtn = e.target.closest('[data-edit-inv]');
    if (editBtn) { openInvoiceModal(await dataService.get(STORES.INVOICES, editBtn.dataset.editInv), render); return; }
    const printInvBtn = e.target.closest('[data-print-inv]');
    if (printInvBtn) { openPrintInvoiceModal(printInvBtn.dataset.printInv); return; }
    const printRcpBtn = e.target.closest('[data-print-rcp]');
    if (printRcpBtn) { openPrintReceiptModal(printRcpBtn.dataset.printRcp); return; }
    const delInv = e.target.closest('[data-del-inv]');
    if (delInv) {
      if (!(await confirmDialog({ title: 'Delete Invoice', message: 'Delete this invoice and its linked payments?', confirmLabel: 'Delete', danger: true }))) return;
      await dataService.deleteInvoice(delInv.dataset.delInv);
      showToast('Invoice deleted.', 'success');
      render();
      return;
    }
    const delPay = e.target.closest('[data-del-pay]');
    if (delPay) {
      if (!(await confirmDialog({ title: 'Delete Payment', message: 'Delete this payment and recalculate invoice balance?', confirmLabel: 'Delete', danger: true }))) return;
      await dataService.deletePayment(delPay.dataset.delPay);
      showToast('Payment deleted.', 'success');
      render();
    }
  };

  container.addEventListener('click', onClick);
  await render();
  return () => container.removeEventListener('click', onClick);
}

async function openInvoiceModal(existing, onSaved) {
  const [clients, svcCat, nextNo] = await Promise.all([
    dataService.getAll(STORES.CLIENTS),
    dataService.getSetting('service_catalogue'),
    existing ? Promise.resolve(existing.invoiceNumber) : dataService.peekNextInvoiceNumber(),
  ]);
  const clientOpts = clients.map((c) => ({ value: c.id, label: `${c.name} (${c.clientCode})` }));
  const services = svcCat?.items || [];
  let lineItems = existing?.lineItems?.length
    ? existing.lineItems.map((i) => ({ ...i }))
    : [{ description: '', sacCode: '998221', quantity: 1, rate: 0 }];

  const close = openModal({
    title: existing ? `Edit Invoice — ${existing.invoiceNumber}` : 'Create Invoice',
    size: 'lg',
    bodyHtml: `
      <form id="inv-form" novalidate>
        <div class="form-grid mb-3">
          <div class="form-field"><label class="form-label">Invoice Number <span class="req">*</span></label><input class="input mono" name="invoiceNumber" value="${escapeHtml(nextNo)}"></div>
          <div class="form-field"><label class="form-label">Client <span class="req">*</span></label><select class="select" name="clientId">${selectOptionsHtml(clientOpts, existing?.clientId || '', 'Select Client')}</select></div>
          <div class="form-field"><label class="form-label">Issue Date</label><input class="input" type="date" name="issueDate" value="${escapeHtml(existing?.issueDate || todayIST())}"></div>
          <div class="form-field"><label class="form-label">Due Date</label><input class="input" type="date" name="dueDate" value="${escapeHtml(existing?.dueDate || '')}"></div>
          <div class="form-field"><label class="form-label">Status</label><select class="select" name="status">${selectOptionsHtml(INVOICE_STATUSES, existing?.status || 'sent', null)}</select></div>
          ${services.length > 0 ? `<div class="form-field"><label class="form-label">Quick Add from Catalogue</label><select class="select" id="cat-pick">${selectOptionsHtml(services.map((s) => ({ value: s.id, label: `${s.name} (${formatCurrencyIN(s.defaultFee, { decimals: 0 })})` })), '', 'Select service...')}</select></div>` : ''}
        </div>
        <div class="panel mb-3">
          <div class="panel-header"><span class="panel-title">Line Items</span><button type="button" class="btn btn-sm" id="add-line-btn">Add Line</button></div>
          <div class="table-wrap"><table class="data-table"><thead><tr><th>Description</th><th style="width:90px;">SAC</th><th style="width:70px;">Qty</th><th style="width:110px;">Rate (INR)</th><th class="num" style="width:110px;">Amount</th><th style="width:60px;"></th></tr></thead><tbody id="inv-lines-body"></tbody></table></div>
        </div>
        <div class="form-grid-3 mb-3">
          <div class="form-field"><label class="form-label">Discount (INR)</label><input class="input num" type="number" min="0" step="0.01" name="discountAmount" value="${existing?.discountAmount ?? 0}"></div>
          <div class="form-field"><label class="form-label">GST / Tax Rate (%)</label><input class="input num" type="number" min="0" max="100" step="0.01" name="taxRate" value="${existing?.taxRate ?? 18}"></div>
          <div class="form-field"><label class="form-label">Grand Total</label><div id="inv-total-preview" class="kpi-value" style="font-size:17px;padding-top:4px;">₹0.00</div></div>
        </div>
        <div class="form-field"><label class="form-label">Notes / Terms</label><textarea class="textarea" name="notes">${escapeHtml(existing?.notes || '')}</textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save Invoice</button>`,
    onMount: (modal, close) => {
      const form = modal.querySelector('#inv-form');
      const linesBody = modal.querySelector('#inv-lines-body');

      const updateTotals = () => {
        const sub = round2(lineItems.reduce((s, li) => s + (Number(li.quantity) || 0) * (Number(li.rate) || 0), 0));
        const disc = Number(form.querySelector('[name="discountAmount"]').value) || 0;
        const rate = Number(form.querySelector('[name="taxRate"]').value) || 0;
        const taxable = Math.max(0, sub - disc);
        const total = round2(taxable + (taxable * rate) / 100);
        modal.querySelector('#inv-total-preview').textContent = formatCurrencyIN(total);
      };

      const renderLines = () => {
        linesBody.innerHTML = lineItems.map((li, idx) => `
          <tr>
            <td><input class="input" data-li-idx="${idx}" data-li-field="description" value="${escapeHtml(li.description)}"></td>
            <td><input class="input mono" data-li-idx="${idx}" data-li-field="sacCode" value="${escapeHtml(li.sacCode || '')}"></td>
            <td><input class="input num" type="number" min="0.01" step="0.01" data-li-idx="${idx}" data-li-field="quantity" value="${li.quantity}"></td>
            <td><input class="input num" type="number" min="0" step="0.01" data-li-idx="${idx}" data-li-field="rate" value="${li.rate}"></td>
            <td class="num" data-li-amt="${idx}">${formatCurrencyIN(round2((Number(li.quantity) || 0) * (Number(li.rate) || 0)))}</td>
            <td><button type="button" class="btn btn-sm btn-danger" data-li-del="${idx}">X</button></td>
          </tr>
        `).join('');
        updateTotals();
      };

      linesBody.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.liIdx);
        const field = e.target.dataset.liField;
        if (!field || Number.isNaN(idx)) return;
        lineItems[idx][field] = (field === 'quantity' || field === 'rate') ? Number(e.target.value) : e.target.value;
        const amtCell = linesBody.querySelector(`[data-li-amt="${idx}"]`);
        if (amtCell) amtCell.textContent = formatCurrencyIN(round2((Number(lineItems[idx].quantity) || 0) * (Number(lineItems[idx].rate) || 0)));
        updateTotals();
      });

      linesBody.addEventListener('click', (e) => {
        const del = e.target.closest('[data-li-del]');
        if (!del) return;
        lineItems.splice(Number(del.dataset.liDel), 1);
        if (lineItems.length === 0) lineItems.push({ description: '', sacCode: '', quantity: 1, rate: 0 });
        renderLines();
      });

      modal.querySelector('#add-line-btn')?.addEventListener('click', () => {
        lineItems.push({ description: '', sacCode: '998221', quantity: 1, rate: 0 });
        renderLines();
      });

      modal.querySelector('#cat-pick')?.addEventListener('change', (e) => {
        const svc = services.find((s) => s.id === e.target.value);
        if (!svc) return;
        if (lineItems.length === 1 && !lineItems[0].description) {
          lineItems[0] = { description: svc.name, sacCode: svc.sacCode || '', quantity: 1, rate: svc.defaultFee || 0 };
        } else {
          lineItems.push({ description: svc.name, sacCode: svc.sacCode || '', quantity: 1, rate: svc.defaultFee || 0 });
        }
        e.target.value = '';
        renderLines();
      });

      form.querySelector('[name="discountAmount"]').addEventListener('input', updateTotals);
      form.querySelector('[name="taxRate"]').addEventListener('input', updateTotals);

      renderLines();

      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const fd = new FormData(form);
        try {
          await dataService.saveInvoice({
            invoiceNumber: fd.get('invoiceNumber'),
            clientId: fd.get('clientId'),
            issueDate: fd.get('issueDate'),
            dueDate: fd.get('dueDate'),
            status: fd.get('status'),
            discountAmount: Number(fd.get('discountAmount')) || 0,
            taxRate: Number(fd.get('taxRate')) || 0,
            notes: fd.get('notes'),
            lineItems,
            customNumber: !existing && fd.get('invoiceNumber') !== nextNo,
          }, existing?.id || null);
          close();
          showToast(existing ? 'Invoice updated.' : 'Invoice created.', 'success');
          if (onSaved) onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}

async function openPaymentModal(invoiceId, onSaved) {
  const [invoice, nextRcp] = await Promise.all([
    dataService.get(STORES.INVOICES, invoiceId),
    dataService.peekNextReceiptNumber(),
  ]);
  if (!invoice) return;

  const close = openModal({
    title: `Record Payment — ${invoice.invoiceNumber}`,
    size: 'sm',
    bodyHtml: `
      <div class="alert alert-info">Balance Due: <strong>${formatCurrencyIN(invoice.balanceAmount)}</strong></div>
      <form id="pay-form" class="form-grid" style="grid-template-columns:1fr;" novalidate>
        <div class="form-field"><label class="form-label">Receipt No</label><input class="input mono" name="receiptNumber" value="${escapeHtml(nextRcp)}"></div>
        <div class="form-field"><label class="form-label">Amount (INR) <span class="req">*</span></label><input class="input num" type="number" step="0.01" min="0.01" max="${invoice.balanceAmount}" name="amount" value="${invoice.balanceAmount}"></div>
        <div class="form-field"><label class="form-label">Payment Date <span class="req">*</span></label><input class="input" type="date" name="paymentDate" value="${todayIST()}"></div>
        <div class="form-field"><label class="form-label">Mode <span class="req">*</span></label><select class="select" name="mode">${selectOptionsHtml(PAYMENT_MODES, 'upi', null)}</select></div>
        <div class="form-field"><label class="form-label">Reference No (UTR / Cheque No)</label><input class="input mono" name="referenceNo"></div>
        <div class="form-field"><label class="form-label">Notes</label><textarea class="textarea" name="notes"></textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Record Payment</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const form = modal.querySelector('#pay-form');
        const fd = new FormData(form);
        try {
          await dataService.recordPayment({
            invoiceId,
            receiptNumber: fd.get('receiptNumber'),
            amount: Number(fd.get('amount')),
            paymentDate: fd.get('paymentDate'),
            mode: fd.get('mode'),
            referenceNo: fd.get('referenceNo'),
            notes: fd.get('notes'),
          });
          close();
          showToast('Payment recorded and balance updated.', 'success');
          if (onSaved) onSaved();
        } catch (err) {
          showFieldErrors(form, err.fieldErrors || {});
          showToast(getErrorMessage(err), 'error');
        }
      });
    },
  });
}

async function openPrintInvoiceModal(invoiceId) {
  const [inv, firm] = await Promise.all([
    dataService.get(STORES.INVOICES, invoiceId),
    dataService.getSetting('firm_profile'),
  ]);
  if (!inv) return;
  const client = await dataService.get(STORES.CLIENTS, inv.clientId);
  const taxable = Math.max(0, round2(inv.subtotal - inv.discountAmount));

  openModal({
    title: `Invoice Preview — ${inv.invoiceNumber}`,
    size: 'lg',
    bodyHtml: `
      <div class="print-doc">
        <div class="print-doc-header">
          <div>
            ${firm?.logoDataUrl ? `<img class="print-logo" src="${firm.logoDataUrl}" alt="Logo">` : ''}
            <div style="font-size:16px;font-weight:700;">${escapeHtml(firm?.name || 'CA Firm')}</div>
            <div style="font-size:11.5px;color:#475569;">${escapeHtml([firm?.address, firm?.city, firm?.state, firm?.pin].filter(Boolean).join(', '))}</div>
            ${firm?.gstin ? `<div style="font-size:11.5px;" class="mono">GSTIN: ${escapeHtml(firm.gstin)}</div>` : ''}
            ${firm?.pan ? `<div style="font-size:11.5px;" class="mono">PAN: ${escapeHtml(firm.pan)}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:18px;font-weight:700;letter-spacing:0.04em;">INVOICE</div>
            <div class="mono" style="font-weight:600;">${escapeHtml(inv.invoiceNumber)}</div>
            <div style="font-size:11.5px;">Date: ${escapeHtml(formatDateIN(inv.issueDate))}</div>
            ${inv.dueDate ? `<div style="font-size:11.5px;">Due: ${escapeHtml(formatDateIN(inv.dueDate))}</div>` : ''}
          </div>
        </div>
        <div style="margin-bottom:14px;font-size:12.5px;">
          <div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:600;">Bill To</div>
          <div style="font-weight:600;">${escapeHtml(client?.name || '—')}</div>
          <div>${escapeHtml(client?.address || '')}</div>
          ${client?.gstin ? `<div class="mono">GSTIN: ${escapeHtml(client.gstin)}</div>` : ''}
          ${client?.pan ? `<div class="mono">PAN: ${escapeHtml(client.pan)}</div>` : ''}
        </div>
        <table class="data-table">
          <thead><tr><th>#</th><th>Description</th><th>SAC</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
          <tbody>
            ${inv.lineItems.map((li, idx) => `<tr><td>${idx + 1}</td><td>${escapeHtml(li.description)}</td><td class="mono">${escapeHtml(li.sacCode || '')}</td><td class="num">${li.quantity}</td><td class="num">${formatCurrencyIN(li.rate)}</td><td class="num">${formatCurrencyIN(li.amount)}</td></tr>`).join('')}
          </tbody>
        </table>
        <div class="print-totals">
          <div class="print-totals-row"><span>Subtotal</span><span class="mono">${formatCurrencyIN(inv.subtotal)}</span></div>
          ${inv.discountAmount > 0 ? `<div class="print-totals-row"><span>Discount</span><span class="mono">-${formatCurrencyIN(inv.discountAmount)}</span></div>` : ''}
          <div class="print-totals-row"><span>Taxable Value</span><span class="mono">${formatCurrencyIN(taxable)}</span></div>
          <div class="print-totals-row"><span>Tax (${inv.taxRate}%)</span><span class="mono">${formatCurrencyIN(inv.taxAmount)}</span></div>
          <div class="print-totals-row grand"><span>Total</span><span class="mono">${formatCurrencyIN(inv.totalAmount)}</span></div>
          <div class="print-totals-row"><span>Paid</span><span class="mono">${formatCurrencyIN(inv.paidAmount)}</span></div>
          <div class="print-totals-row"><span>Balance Due</span><span class="mono">${formatCurrencyIN(inv.balanceAmount)}</span></div>
        </div>
        ${firm?.bankDetails || firm?.upiId ? `<div style="margin-top:18px;font-size:11.5px;border-top:1px solid #e2e8f0;padding-top:10px;"><strong>Payment Details:</strong><br>${escapeHtml(firm.bankDetails || '')}${firm.upiId ? `<br>UPI ID: ${escapeHtml(firm.upiId)}` : ''}</div>` : ''}
        ${inv.notes ? `<div style="margin-top:10px;font-size:11.5px;color:#475569;">${escapeHtml(inv.notes)}</div>` : ''}
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-primary no-print" onclick="window.print()">Print / Save as PDF</button>`,
  });
}

async function openPrintReceiptModal(paymentId) {
  const [pay, firm] = await Promise.all([
    dataService.get(STORES.PAYMENTS, paymentId),
    dataService.getSetting('firm_profile'),
  ]);
  if (!pay) return;
  const [client, inv] = await Promise.all([
    dataService.get(STORES.CLIENTS, pay.clientId),
    dataService.get(STORES.INVOICES, pay.invoiceId),
  ]);

  openModal({
    title: `Payment Receipt — ${pay.receiptNumber}`,
    bodyHtml: `
      <div class="print-doc">
        <div class="print-doc-header">
          <div>
            <div style="font-size:15px;font-weight:700;">${escapeHtml(firm?.name || 'CA Firm')}</div>
            <div style="font-size:11.5px;color:#475569;">${escapeHtml([firm?.city, firm?.state].filter(Boolean).join(', '))}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:16px;font-weight:700;">PAYMENT RECEIPT</div>
            <div class="mono">${escapeHtml(pay.receiptNumber)}</div>
          </div>
        </div>
        <div style="font-size:12.5px;line-height:1.9;">
          <div><strong>Received From:</strong> ${escapeHtml(client?.name || '—')}</div>
          <div><strong>Amount Received:</strong> <span class="mono" style="font-weight:700;">${formatCurrencyIN(pay.amount)}</span></div>
          <div><strong>Date:</strong> ${escapeHtml(formatDateIN(pay.paymentDate))}</div>
          <div><strong>Against Invoice:</strong> <span class="mono">${escapeHtml(inv?.invoiceNumber || '—')}</span></div>
          <div><strong>Payment Mode:</strong> ${escapeHtml(labelFromOptions(PAYMENT_MODES, pay.mode))}</div>
          ${pay.referenceNo ? `<div><strong>Reference No:</strong> <span class="mono">${escapeHtml(pay.referenceNo)}</span></div>` : ''}
          ${pay.notes ? `<div><strong>Notes:</strong> ${escapeHtml(pay.notes)}</div>` : ''}
        </div>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-primary no-print" onclick="window.print()">Print Receipt</button>`,
  });
}
