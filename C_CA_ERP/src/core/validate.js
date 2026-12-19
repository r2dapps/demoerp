/**
 * Centralized validation.
 * Field definitions are shared between form rendering (ui/form.js) and validation here,
 * so the same rules apply to manual entry, CSV import and backup restore.
 */

export const PATTERNS = {
  pan: { re: /^[A-Z]{5}[0-9]{4}[A-Z]$/, message: 'PAN must be 10 characters, format AAAAA9999A' },
  gstin: { re: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, message: 'GSTIN must be 15 characters, format 99AAAAA9999A9Z9' },
  tan: { re: /^[A-Z]{4}[0-9]{5}[A-Z]$/, message: 'TAN must be 10 characters, format AAAA99999A' },
  cin: { re: /^([LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}|[A-Z]{3}-[0-9]{4})$/, message: 'Enter a 21 character CIN or an LLPIN in format AAA-9999' },
  mobile: { re: /^(\+?91[-\s]?)?[6-9][0-9]{9}$/, message: 'Enter a valid 10 digit Indian mobile number' },
  phone: { re: /^[+0-9][0-9\s-]{5,19}$/, message: 'Enter a valid phone number' },
  email: { re: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, message: 'Enter a valid email address' },
  pincode: { re: /^[1-9][0-9]{5}$/, message: 'PIN code must be 6 digits' },
  ifsc: { re: /^[A-Z]{4}0[A-Z0-9]{6}$/, message: 'IFSC must be 11 characters, format AAAA0XXXXXX' },
  url: { re: /^https?:\/\/[^\s]+$/i, message: 'Enter a valid URL starting with http:// or https://' },
  httpsUrl: { re: /^(https:\/\/[^\s]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^\s]*)?)$/i, message: 'Use an https:// URL (http is allowed only for localhost)' },
  sac: { re: /^[0-9]{4,8}$/, message: 'SAC/HSN must be 4 to 8 digits' },
  upi: { re: /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/, message: 'Enter a valid UPI ID' },
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Coerce raw form/CSV values to stored types. */
export function normalize(fields, data) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'section') continue;
    let v = data[f.name];
    switch (f.type) {
      case 'number':
      case 'money': {
        if (v === '' || v === null || v === undefined) { v = f.default ?? null; break; }
        const n = parseFloat(String(v).replace(/,/g, ''));
        v = Number.isFinite(n) ? n : v;
        break;
      }
      case 'checkbox':
        v = v === true || v === 'true' || v === 'on' || v === '1' || v === 1 || v === 'yes' || v === 'Yes';
        break;
      case 'multiselect':
        if (typeof v === 'string') v = v.split(/[;|,]/).map((s) => s.trim()).filter(Boolean);
        v = Array.isArray(v) ? v : [];
        break;
      default:
        v = v === undefined || v === null ? '' : String(v).trim();
        if (f.upper) v = v.toUpperCase();
        if (f.lower) v = v.toLowerCase();
        if (f.type === 'mobile') v = v.replace(/[\s-]/g, '');
    }
    out[f.name] = v;
  }
  return out;
}

/** Returns an object of { fieldName: message }. Empty object means valid. */
export function validate(fields, data) {
  const errors = {};
  for (const f of fields) {
    if (f.type === 'section') continue;
    const v = data[f.name];
    const empty = v === '' || v === null || v === undefined || (Array.isArray(v) && v.length === 0);
    const required = typeof f.required === 'function' ? f.required(data) : f.required;
    if (empty) {
      if (required) errors[f.name] = `${f.label} is required`;
      continue;
    }
    if (f.pattern) {
      const p = PATTERNS[f.pattern];
      if (p && !p.re.test(String(v))) { errors[f.name] = p.message; continue; }
    }
    if (f.type === 'email' && !PATTERNS.email.re.test(String(v))) { errors[f.name] = PATTERNS.email.message; continue; }
    if (f.type === 'mobile' && !PATTERNS.mobile.re.test(String(v))) { errors[f.name] = PATTERNS.mobile.message; continue; }
    if (f.type === 'date' && !DATE_RE.test(String(v))) { errors[f.name] = `${f.label} must be a valid date (YYYY-MM-DD)`; continue; }
    if (f.type === 'number' || f.type === 'money') {
      if (typeof v !== 'number' || !Number.isFinite(v)) { errors[f.name] = `${f.label} must be a number`; continue; }
      if (f.min !== undefined && v < f.min) { errors[f.name] = `${f.label} must be at least ${f.min}`; continue; }
      if (f.max !== undefined && v > f.max) { errors[f.name] = `${f.label} must be at most ${f.max}`; continue; }
    }
    if (f.maxLength && String(v).length > f.maxLength) { errors[f.name] = `${f.label} must be at most ${f.maxLength} characters`; continue; }
    if (f.type === 'select' && f.strict && Array.isArray(f.options)) {
      const allowed = f.options.map((o) => (typeof o === 'object' ? String(o.value) : String(o)));
      if (!allowed.includes(String(v))) { errors[f.name] = `${f.label} has an invalid value`; continue; }
    }
    if (typeof f.validate === 'function') {
      const msg = f.validate(v, data);
      if (msg) errors[f.name] = msg;
    }
  }
  return errors;
}

export function hasErrors(errors) {
  return Object.keys(errors).length > 0;
}
