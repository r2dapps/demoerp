/** RFC 4180 CSV export and import. Exports include a BOM so spreadsheet tools detect UTF-8. */

import { downloadText } from '../core/utils.js';

function cell(v) {
  if (v === null || v === undefined) return '';
  let s = Array.isArray(v) ? v.join('; ') : String(v);
  // Neutralise spreadsheet formula injection for text values.
  if (typeof v === 'string' && /^[=+@\t\r]/.test(s)) s = `'${s}`;
  if (typeof v === 'string' && /^-[^0-9.]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * @param {object[]} rows
 * @param {{key:string,label:string,get?:(row)=>any}[]} columns
 */
export function toCSV(rows, columns) {
  const head = columns.map((c) => cell(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => cell(c.get ? c.get(r) : r[c.key])).join(','));
  return [head, ...body].join('\r\n');
}

export function exportCSV(rows, columns, filename) {
  downloadText(`\uFEFF${toCSV(rows, columns)}`, filename, 'text/csv');
}

/** Parse CSV text into an array of string arrays. */
export function parseCSVRows(text) {
  const src = String(text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); if (row.some((x) => x !== '')) rows.push(row); }
  return rows;
}

/**
 * Parse CSV into objects keyed by field name. Headers are matched against column labels or keys, case-insensitive.
 * @returns {{records: object[], unknownHeaders: string[]}}
 */
export function parseCSV(text, columns) {
  const rows = parseCSVRows(text);
  if (!rows.length) return { records: [], unknownHeaders: [] };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const map = header.map((h) => columns.find((c) => c.label.toLowerCase() === h || c.key.toLowerCase() === h) || null);
  const unknownHeaders = rows[0].filter((_, i) => !map[i]);
  const records = rows.slice(1).map((r) => {
    const o = {};
    map.forEach((c, i) => { if (c) o[c.key] = (r[i] ?? '').replace(/^'(?=[=+@\-\t\r])/, '').trim(); });
    return o;
  });
  return { records, unknownHeaders };
}
