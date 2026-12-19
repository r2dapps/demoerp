# Delivery phases and handoff

This file is the working plan. Anyone continuing the project (a developer or an AI coding assistant) should read this file first, then `ARCHITECTURE.md`, then pick the first unchecked item in the lowest open phase.

## Handoff instructions

1. Read `README.md`, `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`.
2. Run the app: `python serve.py`, open `http://127.0.0.1:8080/`.
3. Run the smoke test: `python serve.py 8765` then `python tests/e2e_smoke.py` (see `docs/TESTING.md`). It must pass before and after your change.
4. Work one TODO at a time. Keep the conventions in `ARCHITECTURE.md` (safe `html` template, `db` for all storage, field definitions in `models.js`, no globals, no new dependencies without a reason written here).
5. When a TODO is done: tick it here, note the date, update any affected document, and add a test step if it is a user workflow.
6. Never add sample data to the application itself. Demo data lives only in `demo/` and is loaded through Restore.
7. Never put API keys or secrets in the source. See `docs/INTEGRATIONS.md`.

Status legend: `[x]` done, `[ ]` to do, `[~]` partly done (details in the item).

---

## Phase 0. Foundation - complete

- [x] Application shell: collapsible sidebar, top bar, global search, alert panel, profile menu, responsive layout (`index.html`, `assets/css/app.css`, `src/main.js`)
- [x] Hash router with query-string state (`src/core/router.js`)
- [x] Safe HTML rendering (`src/core/dom.js`)
- [x] Central validation with Indian identifiers: PAN, GSTIN, TAN, CIN/LLPIN, mobile, PIN, IFSC, UPI, SAC (`src/core/validate.js`)
- [x] Central error handling and toasts (`src/core/errors.js`, `src/ui/toast.js`)
- [x] Storage adapter contract and IndexedDB adapter with migrations (`src/data/adapters/`)
- [x] DataService with ids, timestamps, unique keys, change events (`src/data/db.js`)
- [x] Reusable modal, confirm, prompt, form renderer, list view with sort/filter/pagination, components, SVG bar chart (`src/ui/`)

## Phase 1. Core records - complete

- [x] Clients: CRUD, search, filters, detail page with compliance, documents, invoices, payments, communications, tasks and activity tabs
- [x] Clients: CSV import with validation, duplicate detection and preview; CSV export; import template
- [x] Leads: CRUD, filters, follow-up dates, pipeline value, conversion to client keeping lead history and communications
- [x] Employees: CRUD, workload overview, per-employee assignments, safe delete (inactivate or unassign)
- [x] Activity log on every create, update, status change and delete

## Phase 2. Work management - complete

- [x] Compliance: GST, Income Tax, TDS, ROC/MCA tabs; manual due dates; status changes inline; overdue detection; filters by return, status, FY, staff, due window
- [x] Compliance: bulk create for many clients with duplicate skip
- [x] Compliance: detail page with required documents checklist, linked documents, linked tasks, history
- [x] Documents: multi-file upload with drag and drop, size limit, storage quota check, categories, compliance link, preview (images, PDF, text), download, verify, reject with reason, ZIP export per client or filtered list
- [x] Tasks: table, Kanban with drag and drop and status select for touch devices, overdue view, per-task history and notes, reviewer
- [x] Calendar: month and week views of compliance, tasks, lead and client follow-ups, invoice due dates, reminders; type toggles; reminders CRUD

## Phase 3. Billing - complete

- [x] Service catalogue with SAC and GST rate
- [x] Invoice editor: catalogue lines, quantity, rate, line discount, invoice discount, CGST+SGST / IGST / no GST with automatic suggestion from GSTIN state codes, place of supply, round-off, amount in words
- [x] Draft and issue flow; numbering assigned on issue; configurable format and yearly reset
- [x] Payments: UPI, cash, bank transfer, cheque; partial payments; overpayment blocked; receipts with numbering; delete with balance recalculation
- [x] Printable invoice and receipt; PDF through the browser print dialog
- [x] Cancel issued invoices; delete drafts only
- [x] CSV exports for invoices and payments

## Phase 4. Communications and integrations framework - complete

- [x] Communication log for clients and leads, follow-ups, mark done, CSV export
- [x] Editable templates with placeholders; copy, mailto, WhatsApp link; offer to log after sending
- [x] Integration management screen: status, configured state, enable switch, test connection, last error
- [x] Proxy client for WhatsApp, email, AI draft, OCR, payment links (`src/services/integrations.js`)
- [x] n8n event forwarding for selected record events
- [x] Secret detection on integration configuration

## Phase 5. Settings, backup, notifications - complete

- [x] Firm profile, logo, bank and UPI details
- [x] Financial year start month; invoice, receipt, client and employee numbering with "last used" override
- [x] Editable lists: client types, services, lead sources, document categories, employee roles, compliance types per category
- [x] Notification preferences; in-app alerts; browser notifications when permitted (once per item per day)
- [x] Storage usage, persistent storage request, orphan file cleanup, limits
- [x] Full JSON backup (with or without documents), validation report, restore by replace or merge with duplicate detection, typed confirmation
- [x] Backup reminder banner and data-loss warnings
- [x] CSV export per store; delete all data with typed confirmation
- [x] Automated browser smoke test of the acceptance workflows (`tests/e2e_smoke.py`)
- [x] Application logo and favicon (`assets/img/logo.svg`)
- [x] Splash screen with spinner during startup; boot errors shown on the splash; spinner for slow page renders
- [x] First-run startup page: firm name, state, GSTIN, optional PIN, restore from backup
- [x] 4-digit PIN lock (`services/security.js`, `ui/lock.js`): PBKDF2 hash, persisted attempt delay, recovery code, lock now, automatic lock after inactivity, PIN required before delete all and replace restore, PIN hash excluded from backups

---

## Phase 6. Hardening - open

Goal: production polish without changing the architecture.

- [ ] Unit tests for pure functions with `node --test` (`calcInvoice`, `amountInWords`, `fyOf`, `ayFromFy`, `validateBackup`, `parseCSVRows`, validation patterns). Place in `tests/unit/`. Acceptance: `node --test tests/unit` passes.
- [ ] Modal focus trap (Tab cycles inside the open modal) and `inert` on the background. File: `src/ui/modal.js`.
- [ ] Accessibility audit with axe or Lighthouse; fix contrast, labels, landmarks. Target Lighthouse accessibility 95+.
- [ ] Performance with large data: generate 5,000 clients / 50,000 compliance records in a test profile; measure list render. If slow, add an in-memory cache in `DataService` invalidated on `db:change`, and render only the visible page in `listview.js` (already paginated at 50).
- [ ] Encrypted backups: optional password; AES-GCM via WebCrypto with PBKDF2 key derivation; backup format 2 with `encrypted: true`. Files: `src/services/backup.js`, Settings > Backup.
- [ ] Automatic backup prompt on a schedule (for example every Friday) using the File System Access API where supported, to save to a chosen folder without a download dialog.
- [ ] Offline install as a Progressive Web App: `manifest.webmanifest`, service worker caching the static files (network-first for `index.html`). Must not cache integration requests.
- [ ] Recurring compliance generator: define a schedule per client (monthly GSTR-3B, quarterly TDS) and generate next-period records with user-entered due dates. Files: new `src/services/recurring.js`, Compliance screen.
- [ ] Client import for other stores (leads, employees) reusing the client CSV import pattern.
- [ ] Audit log screen with filters by entity, client, date (activities already recorded).
- [ ] Invoice email via Email integration with PDF attachment generated on the proxy (send invoice id; proxy renders).
- [ ] Credit notes for cancelled or reduced invoices (GST requirement for adjustments after issue).

## Phase 7. Server databases - open

Goal: shared data for multi-user firms. Read `docs/STORAGE_ADAPTERS.md` first.

- [ ] Storage engine selector in Settings > Storage (writes `localStorage['cafm.adapter']` and adapter configuration, reloads). Only list adapters registered in `AVAILABLE`.
- [ ] SQLite local service (`server/sqlite/`): REST endpoints per `sqlite-rest.js` header, single transaction restore, file storage on disk, bind to 127.0.0.1. Then complete and register `SqliteRestAdapter`.
- [ ] Supabase: SQL migration file (`server/supabase/schema.sql`) with tables, indexes, RLS, storage bucket policy; complete `SupabaseAdapter` (auth, pagination, file upload, `replace_all` RPC); register.
- [ ] Firebase: security rules file, complete `FirebaseAdapter` with offline persistence and batched writes; register.
- [ ] Server-side number sequences for invoices and receipts (needed once more than one user writes).
- [ ] Optimistic concurrency using `updatedAt` (reject stale writes with a clear message).
- [ ] Live refresh from change feeds (Supabase Realtime / Firestore listeners) emitting `db:change`.
- [ ] Sign-in screen and user identity on activities (`by` field).

## Phase 8. Google Sheets adapter - open, lowest priority

- [ ] Apps Script project (`server/apps-script/Code.gs`) implementing the operations in `google-sheets.js`, LockService around writes, Drive storage for files.
- [ ] Complete and register `GoogleSheetsAdapter`; document quotas and expected limits (records, users) in `STORAGE_ADAPTERS.md`.

## Phase 9. Integration proxy reference implementation - open

Goal: a ready-to-deploy proxy matching `docs/INTEGRATIONS.md`.

- [ ] `server/proxy/` Node 20 service: `/health`, `/whatsapp/send` (Meta WhatsApp Cloud API), `/email/send` (SMTP via nodemailer or a transactional provider), `/ai/draft` (an LLM provider of your choice), `/ocr` (provider of choice), `/payments/link` (Razorpay or another gateway).
- [ ] Secrets from environment variables only; `.env.example` without values; never committed.
- [ ] Authentication: session cookie or reverse-proxy auth; rate limiting; request logging without message bodies.
- [ ] Payment gateway webhook endpoint that records payments; requires Phase 7 server database to write payments automatically.
- [ ] Scheduled server-side reminders (email or WhatsApp) for due compliance; requires Phase 7.

## Phase 10. Roles and permissions - open, requires Phase 7

- [ ] Roles: Partner, Manager, Staff, Read-only. Enforced on the server (RLS or rules), mirrored in the UI by hiding actions.
- [ ] Per-client access restriction for staff.
- [ ] Approval step for invoice issue and compliance "Filed" status (reviewer sign-off).

---

## Known limitations of the current release

- Single user per browser profile. The optional 4-digit PIN stops casual access to the screens but does not encrypt the data; anyone with access to the browser profile and developer tools can read it. Real user accounts arrive with Phase 7 and Phase 10.
- Data exists only on the device; backups are manual downloads.
- Browser notifications work only while the application is open.
- Full backups embed documents as base64, which is about one third larger than the original files. Use "Backup without documents" for frequent backups and full backups less often.
- Editing an issued invoice is allowed (the total cannot drop below the amount received). Firms that need strict GST immutability should cancel and reissue instead; credit notes are planned in Phase 6.
- The application does not compute statutory due dates or tax. Users enter due dates.
