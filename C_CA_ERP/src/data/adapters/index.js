/**
 * Adapter registry. Only adapters listed in AVAILABLE are selectable at runtime.
 * Planned adapters are documented in docs/STORAGE_ADAPTERS.md with their implementation phase.
 */

import { IndexedDBAdapter } from './indexeddb.js';

export const AVAILABLE = {
  indexeddb: { label: 'IndexedDB (this browser)', create: () => new IndexedDBAdapter() },
};

export const PLANNED = [
  { key: 'sqlite', label: 'SQLite via local REST service', file: 'src/data/adapters/sqlite-rest.js', phase: 'Phase 7' },
  { key: 'supabase', label: 'Supabase (PostgreSQL)', file: 'src/data/adapters/supabase.js', phase: 'Phase 7' },
  { key: 'firebase', label: 'Firebase Cloud Firestore', file: 'src/data/adapters/firebase.js', phase: 'Phase 7' },
  { key: 'gsheets', label: 'Google Sheets via Apps Script', file: 'src/data/adapters/google-sheets.js', phase: 'Phase 8' },
];

export const DEFAULT_ADAPTER = 'indexeddb';

/** The adapter key is stored in localStorage only because it must be known before the database opens. */
export function createAdapter() {
  let key = DEFAULT_ADAPTER;
  try { key = localStorage.getItem('cafm.adapter') || DEFAULT_ADAPTER; } catch { /* storage disabled */ }
  const entry = AVAILABLE[key] || AVAILABLE[DEFAULT_ADAPTER];
  return entry.create();
}
