# Storage adapters

The application reads and writes only through `db` (`src/data/db.js`). `db` delegates to one adapter implementing `StorageAdapter` (`src/data/adapters/base.js`). Changing the database means writing an adapter; no screen code changes.

| Adapter | File | Status |
|---|---|---|
| IndexedDB (browser) | `src/data/adapters/indexeddb.js` | Complete, default |
| SQLite via local REST service | `src/data/adapters/sqlite-rest.js` | Skeleton, Phase 7 |
| Supabase (PostgreSQL) | `src/data/adapters/supabase.js` | Skeleton, Phase 7 |
| Firebase Cloud Firestore | `src/data/adapters/firebase.js` | Skeleton, Phase 7 |
| Google Sheets via Apps Script | `src/data/adapters/google-sheets.js` | Skeleton, Phase 8 |

Only adapters registered in `AVAILABLE` in `src/data/adapters/index.js` can be used. Skeletons are not registered.

## Contract

| Method | Behaviour |
|---|---|
| `init()` | Connect, create tables or stores if missing, verify schema version. Throw a clear error if unavailable. |
| `get(store, id)` | Record or `null`. |
| `getAll(store)` | Array of all records. |
| `getByIndex(store, field, value)` | Records whose top-level `field` equals `value`. Must work for any field, indexed or not. |
| `put(store, record)` | Upsert by `id`. Returns the record. |
| `bulkPut(store, records)` | Upsert many, atomic where possible. Returns count. |
| `delete(store, id)` | Remove one. No error if missing. |
| `clear(store)` | Remove all records of a store. |
| `count(store)` | Number of records. |
| `replaceAll({ store: records[] })` | Clear and load the given stores in one transaction (used by restore and "delete all data"). |
| `name`, `isLocal` | Display name; whether data stays on the device. |

Rules:
- Records are JSON objects except `files.blob`, which is a `Blob`. Adapters without blob support store the binary in object storage and return a `Blob` from `get`.
- Never mutate the caller's object; never return internal references.
- Throw on failure. `DataService` and `core/errors.js` turn errors into user messages.
- `id` is always a string supplied by the caller.

## Generic table layout for SQL backends

Every store maps to one table with the same shape. This keeps the adapter generic and lets new fields appear without migrations.

```sql
-- repeat for: settings, clients, leads, employees, compliance, documents, tasks, invoices,
-- payments, communications, templates, reminders, activities, integrations
create table clients (
  id          text primary key,
  firm_id     uuid not null,                -- Supabase only, for row level security
  data        jsonb not null,               -- SQLite: TEXT containing JSON
  created_at  timestamptz not null,
  updated_at  timestamptz not null
);
create index clients_code  on clients ((data->>'code'));
create index clients_pan   on clients ((data->>'pan'));
create index clients_gstin on clients ((data->>'gstin'));
-- add one expression index per entry in STORES[store].indexes (schema.js)

create table files (
  id text primary key, firm_id uuid not null,
  name text, type text, size bigint, storage_path text not null,
  created_at timestamptz not null
);
```

SQLite equivalent: `data TEXT`, expression indexes on `json_extract(data, '$.code')`.

Unique business keys (`UNIQUE_KEYS` in `schema.js`) are checked by `DataService`. A SQL backend should also add partial unique indexes, for example `create unique index on invoices ((data->>'number')) where data->>'number' <> ''`.

## SQLite (local service)

A browser cannot open a `.db` file. Run a small local service that owns the file and exposes the REST endpoints listed at the top of `sqlite-rest.js`. Suggested stack: Node 20 with `better-sqlite3`, or Python with the standard `sqlite3` module and a minimal HTTP framework. Bind to `127.0.0.1` only. Wrap `/api/restore` in one SQL transaction. Serve the application from the same service to avoid CORS.

## Supabase

1. Create the tables above plus `firms` and `firm_members (firm_id, user_id, role)`.
2. Enable Row Level Security on every table: `using (firm_id in (select firm_id from firm_members where user_id = auth.uid()))`.
3. Create a Storage bucket `documents` with the same membership policy.
4. Complete `supabase.js`: sign-in, firm resolution, pagination, file upload, and `rpc/replace_all` for atomic restore.
5. The anon key may be in the browser. The service role key must never be.
6. Add the project URL to `connect-src` in the Content-Security-Policy in `index.html`.

## Firebase

1. Firestore path `firms/{firmId}/{store}/{id}`; Storage path `firms/{firmId}/files/{id}`.
2. Security rules: allow read and write only to authenticated members listed in `firms/{firmId}/members/{uid}`.
3. Load the modular SDK from `https://www.gstatic.com/firebasejs/<version>/` and allow that origin plus `*.googleapis.com` in the CSP.
4. Enable offline persistence so the app keeps working without network.
5. Batch writes in chunks of 500 operations.

## Google Sheets

Suitable only for very small firms. One Apps Script web app bound to a spreadsheet, one sheet per store with columns `id | json | created_at | updated_at`. Binary documents go to Google Drive. See the limitations listed in `google-sheets.js` before choosing this option.

## Selecting an adapter

The adapter key is read from `localStorage['cafm.adapter']` before the database opens (default `indexeddb`). When a server adapter is complete:

1. Register it in `AVAILABLE` with a factory that reads its configuration.
2. Add a "Storage engine" section to Settings > Storage that writes the key and configuration, then reloads.
3. Configuration for server adapters (URLs, public keys) may be stored in localStorage. Secrets may not.

## Migrating data between adapters

1. On the old adapter: Settings > Backup and data > Download full backup.
2. Switch adapter and reload.
3. Settings > Backup and data > Choose backup file > Replace all data.
4. Verify record counts in Settings > Storage against the backup summary.

## Multi-user considerations (server adapters)

IndexedDB is single-user per browser. With a shared backend:
- Use `updatedAt` for optimistic concurrency: send the previous value and reject the write if it changed (HTTP 409), then reload and ask the user to retry.
- Number sequences must be generated server-side (Postgres sequence or a transaction) to avoid duplicate invoice numbers.
- Subscribe to change feeds (Supabase Realtime, Firestore listeners) and emit `db:change` so screens refresh.
