# Architecture

## Runtime & Stack

- HTML5, CSS3 (custom properties, grid, flexbox)
- Vanilla JavaScript ES2022 Modules (`type="module"`)
- IndexedDB v1 (default local persistence)
- Native Browser APIs: File API, Blob, URL.createObjectURL, Notification API (permission-gated), StorageManager API (`navigator.storage.estimate`), Print API (`window.print`).
- Zero build tools, zero npm runtime dependencies, zero CDN dependencies.

## Separation of Concerns

```
UI Modules (js/modules/*)
    |
UI Shell & Reusable Components (js/ui/*)
    |
DataService Facade (js/db/dataService.js)
    |  - Validation (js/core/validators.js)
    |  - Timestamps & ID generation (js/core/utils.js)
    |  - Automatic activity logging
    |  - Event emission (js/core/eventBus.js)
    |  - Backup / restore / CSV import-export
    |
StorageAdapter Contract (js/db/repository.js)
    |
Active Adapter: IndexedDbAdapter (js/db/indexedDbAdapter.js)
    |
Future Swappable Adapters (implement same contract):
    - SqliteAdapter   (local WASM or desktop wrapper)
    - SupabaseAdapter (Postgres + Auth + Storage)
    - FirebaseAdapter (Firestore + Storage)
    - SheetsAdapter   (Google Sheets API, least-case tabular fallback)
```

Modules never access `window.indexedDB` directly. All reads and writes go through `dataService`.

## Folder Structure (Target)

```
G_CA_ERP/
├── index.html
├── css/
│   ├── tokens.css
│   ├── layout.css
│   └── components.css
├── js/
│   ├── main.js
│   ├── core/
│   │   ├── constants.js
│   │   ├── errors.js
│   │   ├── eventBus.js
│   │   ├── storage.js
│   │   ├── utils.js
│   │   └── validators.js
│   ├── db/
│   │   ├── repository.js
│   │   ├── indexedDbAdapter.js
│   │   └── dataService.js
│   ├── integrations/
│   │   └── integrationManager.js
│   ├── ui/
│   │   ├── charts.js
│   │   ├── components.js
│   │   └── shell.js
│   └── modules/
│       ├── dashboard.js
│       ├── clients.js
│       ├── leads.js
│       ├── compliance.js
│       ├── documents.js
│       ├── tasks.js
│       ├── calendar.js
│       ├── billing.js
│       ├── communications.js
│       └── settings.js
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SCHEMA.md
│   ├── PHASES.md
│   └── HANDOFF.md
└── README.md
```

## StorageAdapter Interface Contract

Every database backend must implement the same async method surface:

- `init() -> Promise<void>`
- `get(store, id) -> Promise<object | null>`
- `getAll(store) -> Promise<object[]>`
- `queryByIndex(store, indexName, value) -> Promise<object[]>`
- `put(store, record) -> Promise<object>`
- `bulkPut(store, records) -> Promise<void>`
- `delete(store, id) -> Promise<void>`
- `clear(store) -> Promise<void>`
- `exportAll() -> Promise<Record<string, object[]>>`
- `importAll(payload, mode) -> Promise<void>` (`mode`: `'replace'` | `'merge'`)
- `getStats() -> Promise<Record<string, number>>`

### Backend Compatibility Notes

1. **IndexedDB (Default)**: Stores structured JSON records and document `Blob` payloads natively inside the `documents` store.
2. **SQLite**: Map each object store to a table with `id TEXT PRIMARY KEY`, indexed columns matching `SCHEMA.md`, and `payload_json TEXT` for flexible fields. Document binaries go to a `document_blobs` table or filesystem path.
3. **Supabase**: Map each object store to a Postgres table with RLS scoped by `firm_id`. Upload document files to Supabase Storage and save `storage_path` in the `documents` table.
4. **Firebase**: Map each object store to a Firestore collection. Upload document files to Firebase Storage and save `storage_path`.
5. **Google Sheets (Least-Case)**: Tab per object store with JSON-serialized nested fields. Does not support binary file storage directly; requires external Drive links and has strict cell/quota limits. Not recommended for documents or concurrent multi-user writes.

## Security & Integration Boundaries

- Standalone browser code cannot hide private API keys or execute background jobs while the browser is closed.
- Integrations requiring private credentials (WhatsApp Business API, Email API, AI API, OCR API, Payment Gateway, n8n authenticated webhooks) must route through a user-hosted backend proxy.
- The UI records only non-secret configuration metadata (proxy endpoint URL, enabled flag, status, last error). Secrets are never persisted in JavaScript source or IndexedDB.

## Demo Data Policy

- Production builds contain zero demo, mock, or placeholder records.
- Empty states must guide the user to create real records (e.g., "No clients added yet" + "Add Client" button).
- If sample data is ever needed for QA or demonstration, place it in a separate, unlinked file outside the production boot path (e.g., `tools/demo-seed.js`) and document explicitly how to run and clear it manually.

## Rendering & DOM Safety

- Escape all user-supplied text before inserting into HTML (`escapeHtml`).
- Use delegated event listeners on module root containers; avoid stacking listeners on re-render.
- Clean up transient listeners, object URLs (`URL.revokeObjectURL`), and timers when switching views.
