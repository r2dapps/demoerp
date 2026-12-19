/**
 * Application settings and document numbering.
 * Stored in the `settings` store as two records: `app` (configuration) and `counters` (sequences).
 * Defaults contain configuration lists only, never business data.
 */

import { db } from '../data/db.js';
import { emit } from '../core/events.js';
import { fyOf, today, deepClone } from '../core/utils.js';

export const DEFAULT_SETTINGS = {
  id: 'app',
  setupCompleted: false,
  firm: {
    name: '', legalName: '', pan: '', gstin: '', registrationNo: '',
    address: '', city: '', state: '', stateCode: '', pincode: '',
    phone: '', email: '', website: '', logo: '',
    bankName: '', bankAccount: '', bankIfsc: '', bankBranch: '', upiId: '', signatory: '',
  },
  financialYear: { startMonth: 4 },
  lists: {
    clientTypes: ['Individual', 'HUF', 'Proprietorship', 'Partnership Firm', 'LLP', 'Private Limited', 'Public Limited', 'Trust', 'Society', 'AOP/BOI'],
    clientServices: ['GST', 'Income Tax', 'TDS', 'ROC/MCA', 'Audit', 'Accounting', 'Payroll', 'Advisory'],
    leadSources: ['Referral', 'Walk-in', 'Website', 'Phone', 'Social Media', 'Existing Client', 'Other'],
    documentCategories: ['KYC', 'PAN Card', 'Aadhaar', 'Bank Statement', 'Sales Register', 'Purchase Register', 'Form 16', 'Form 26AS / AIS', 'Investment Proof', 'Financial Statements', 'Acknowledgement', 'Notice', 'Agreement', 'Other'],
    employeeRoles: ['Partner', 'Manager', 'Senior Associate', 'Associate', 'Article Assistant', 'Accountant', 'Admin'],
    complianceTypes: {
      GST: ['GSTR-1', 'GSTR-3B', 'GSTR-4', 'CMP-08', 'GSTR-9', 'GSTR-9C', 'ITC-04', 'GST Registration', 'GST Notice Reply'],
      ITR: ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6', 'ITR-7', 'Advance Tax', 'Tax Audit Report', 'Income Tax Notice Reply'],
      TDS: ['TDS Payment', 'Form 24Q', 'Form 26Q', 'Form 27Q', 'Form 27EQ', 'Form 16', 'Form 16A', 'TDS Notice Reply'],
      ROC: ['AOC-4', 'MGT-7', 'MGT-7A', 'ADT-1', 'DIR-3 KYC', 'DPT-3', 'MSME-1', 'INC-20A', 'LLP Form 8', 'LLP Form 11'],
    },
  },
  services: [],
  invoice: {
    prefix: 'INV', format: '{PREFIX}/{FY}/{SEQ}', padding: 4, resetEachFY: true,
    defaultDueDays: 15, terms: '', notes: '',
  },
  receipt: { prefix: 'RCT', format: '{PREFIX}/{FY}/{SEQ}', padding: 4, resetEachFY: true },
  codes: { clientPrefix: 'CL', clientPadding: 4, employeePrefix: 'EMP', employeePadding: 3 },
  notifications: {
    inApp: true, browser: false, daysBefore: 7,
    compliance: true, tasks: true, followUps: true, invoices: true, reminders: true,
  },
  documents: { maxFileMB: 10, warnAtPercent: 80 },
  backup: { lastBackupAt: null, remindAfterDays: 7 },
  welcomeDone: false,
  security: {
    pinHash: '', salt: '', iterations: 150000, recoveryHash: '', recoverySalt: '',
    failedAttempts: 0, lockedUntil: null, pinSetAt: null, autoLockMinutes: 15,
  },
};

let cache = null;

function merge(base, patch) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base?.[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = merge(base[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function loadSettings() {
  const stored = await db.get('settings', 'app');
  cache = merge(deepClone(DEFAULT_SETTINGS), stored || {});
  if (!stored) await db.putRaw('settings', { ...cache, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  return cache;
}

export function getSettings() {
  if (!cache) throw new Error('Settings not loaded');
  return cache;
}

export async function saveSettings(patch) {
  const next = merge(getSettings(), patch);
  const saved = await db.save('settings', { ...next, id: 'app' }, { silent: true });
  cache = merge(deepClone(DEFAULT_SETTINGS), saved);
  emit('settings:change', cache);
  return cache;
}

/** Replace a whole list or object section (merge would keep removed array items otherwise). */
export async function setSection(path, value) {
  const s = deepClone(getSettings());
  const keys = path.split('.');
  let o = s;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys[keys.length - 1]] = value;
  const saved = await db.save('settings', s, { silent: true });
  cache = merge(deepClone(DEFAULT_SETTINGS), saved);
  emit('settings:change', cache);
  return cache;
}

export const currentFY = () => fyOf(today(), getSettings().financialYear.startMonth);

/* ---------- Numbering ---------- */

async function getCounters() {
  return (await db.get('settings', 'counters')) || { id: 'counters', client: 0, employee: 0, invoice: {}, receipt: {} };
}

function formatNumber(fmt, { prefix, fy, seq, padding }) {
  return String(fmt || '{PREFIX}/{FY}/{SEQ}')
    .replace('{PREFIX}', prefix || '')
    .replace('{FY}', fy)
    .replace('{SEQ}', String(seq).padStart(Number(padding) || 1, '0'));
}

function seqKey(cfg, fy) { return cfg.resetEachFY ? fy : 'all'; }

/** Preview the next number without consuming it. kind: client | employee | invoice | receipt */
export async function peekNumber(kind, dateKey = today()) {
  const s = getSettings();
  const c = await getCounters();
  if (kind === 'client') return `${s.codes.clientPrefix}-${String((c.client || 0) + 1).padStart(s.codes.clientPadding, '0')}`;
  if (kind === 'employee') return `${s.codes.employeePrefix}-${String((c.employee || 0) + 1).padStart(s.codes.employeePadding, '0')}`;
  const cfg = s[kind];
  const fy = fyOf(dateKey, s.financialYear.startMonth);
  const seq = ((c[kind] || {})[seqKey(cfg, fy)] || 0) + 1;
  return formatNumber(cfg.format, { prefix: cfg.prefix, fy, seq, padding: cfg.padding });
}

/** Consume and return the next number. */
export async function nextNumber(kind, dateKey = today()) {
  const value = await peekNumber(kind, dateKey);
  const s = getSettings();
  const c = await getCounters();
  if (kind === 'client' || kind === 'employee') {
    c[kind] = (c[kind] || 0) + 1;
  } else {
    const fy = fyOf(dateKey, s.financialYear.startMonth);
    const key = seqKey(s[kind], fy);
    c[kind] = { ...(c[kind] || {}) };
    c[kind][key] = (c[kind][key] || 0) + 1;
  }
  await db.save('settings', { ...c, id: 'counters' }, { silent: true });
  return value;
}

/** Set the last used sequence for a kind (used in Settings to continue an existing series). */
export async function setCounter(kind, lastUsed, dateKey = today()) {
  const s = getSettings();
  const c = await getCounters();
  const n = Math.max(0, Math.floor(Number(lastUsed) || 0));
  if (kind === 'client' || kind === 'employee') c[kind] = n;
  else {
    const fy = fyOf(dateKey, s.financialYear.startMonth);
    c[kind] = { ...(c[kind] || {}), [seqKey(s[kind], fy)]: n };
  }
  await db.save('settings', { ...c, id: 'counters' }, { silent: true });
}

export async function getCounter(kind, dateKey = today()) {
  const s = getSettings();
  const c = await getCounters();
  if (kind === 'client' || kind === 'employee') return c[kind] || 0;
  const fy = fyOf(dateKey, s.financialYear.startMonth);
  return (c[kind] || {})[seqKey(s[kind], fy)] || 0;
}
