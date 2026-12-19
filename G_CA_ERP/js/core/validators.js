import { ValidationError } from './errors.js';

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const TAN_RE = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_IN_RE = /^[6-9]\d{9}$/;

function cleanMobile(val) {
  return String(val || '').replace(/[\s\-()+]/g, '').replace(/^91(?=\d{10}$)/, '');
}

export function assertValid(errors) {
  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Please correct the highlighted fields.', errors);
  }
}

export function validateClient(data) {
  const errors = {};
  if (!data.name || !String(data.name).trim()) errors.name = 'Client name is required.';
  if (data.pan && !PAN_RE.test(String(data.pan).trim().toUpperCase())) {
    errors.pan = 'Invalid PAN format (e.g., ABCDE1234F).';
  }
  if (data.gstin && !GSTIN_RE.test(String(data.gstin).trim().toUpperCase())) {
    errors.gstin = 'Invalid GSTIN format (15 characters, e.g., 27ABCDE1234F1Z5).';
  }
  if (data.tan && !TAN_RE.test(String(data.tan).trim().toUpperCase())) {
    errors.tan = 'Invalid TAN format (e.g., ABCD12345E).';
  }
  if (data.email && !EMAIL_RE.test(String(data.email).trim())) {
    errors.email = 'Invalid email address.';
  }
  if (data.mobile && !MOBILE_IN_RE.test(cleanMobile(data.mobile))) {
    errors.mobile = 'Enter a valid 10-digit Indian mobile number.';
  }
  assertValid(errors);
}

export function validateLead(data) {
  const errors = {};
  if (!data.name || !String(data.name).trim()) errors.name = 'Lead name is required.';
  if (data.email && !EMAIL_RE.test(String(data.email).trim())) {
    errors.email = 'Invalid email address.';
  }
  if (data.mobile && !MOBILE_IN_RE.test(cleanMobile(data.mobile))) {
    errors.mobile = 'Enter a valid 10-digit Indian mobile number.';
  }
  if (data.expectedFee !== '' && data.expectedFee !== undefined && Number(data.expectedFee) < 0) {
    errors.expectedFee = 'Expected fee cannot be negative.';
  }
  assertValid(errors);
}

export function validateEmployee(data) {
  const errors = {};
  if (!data.name || !String(data.name).trim()) errors.name = 'Employee name is required.';
  if (data.email && !EMAIL_RE.test(String(data.email).trim())) {
    errors.email = 'Invalid email address.';
  }
  if (data.mobile && !MOBILE_IN_RE.test(cleanMobile(data.mobile))) {
    errors.mobile = 'Enter a valid 10-digit Indian mobile number.';
  }
  assertValid(errors);
}

export function validateCompliance(data) {
  const errors = {};
  if (!data.clientId) errors.clientId = 'Select a client.';
  if (!data.category) errors.category = 'Select a compliance category.';
  if (!data.formOrTitle || !String(data.formOrTitle).trim()) {
    errors.formOrTitle = 'Form or compliance title is required.';
  }
  assertValid(errors);
}

export function validateTask(data) {
  const errors = {};
  if (!data.title || !String(data.title).trim()) errors.title = 'Task title is required.';
  assertValid(errors);
}

export function validateInvoice(data) {
  const errors = {};
  if (!data.invoiceNumber || !String(data.invoiceNumber).trim()) {
    errors.invoiceNumber = 'Invoice number is required.';
  }
  if (!data.clientId) errors.clientId = 'Select a client.';
  if (!Array.isArray(data.lineItems) || data.lineItems.length === 0) {
    errors.lineItems = 'Add at least one line item.';
  } else {
    const invalidItem = data.lineItems.find(
      (i) => !i.description || Number(i.quantity) <= 0 || Number(i.rate) < 0
    );
    if (invalidItem) {
      errors.lineItems = 'Each line item needs a description, positive quantity, and non-negative rate.';
    }
  }
  if (Number(data.discountAmount) < 0) errors.discountAmount = 'Discount cannot be negative.';
  if (Number(data.taxRate) < 0 || Number(data.taxRate) > 100) errors.taxRate = 'Tax rate must be between 0 and 100.';
  assertValid(errors);
}

export function validatePayment(data, maxBalance = null) {
  const errors = {};
  if (!data.invoiceId) errors.invoiceId = 'Select an invoice.';
  const amt = Number(data.amount);
  if (!Number.isFinite(amt) || amt <= 0) errors.amount = 'Payment amount must be greater than zero.';
  if (maxBalance !== null && amt > maxBalance + 0.01) {
    errors.amount = 'Payment amount exceeds outstanding invoice balance.';
  }
  if (!data.paymentDate) errors.paymentDate = 'Payment date is required.';
  if (!data.mode) errors.mode = 'Select a payment mode.';
  assertValid(errors);
}

export function validateCommunication(data) {
  const errors = {};
  if (!data.clientId && !data.leadId) errors.clientId = 'Link to a client or lead.';
  if (!data.summary || !String(data.summary).trim()) errors.summary = 'Summary is required.';
  assertValid(errors);
}

export function normalizePAN(v) {
  return String(v || '').trim().toUpperCase();
}

export function normalizeGSTIN(v) {
  return String(v || '').trim().toUpperCase();
}

export function normalizeTAN(v) {
  return String(v || '').trim().toUpperCase();
}
