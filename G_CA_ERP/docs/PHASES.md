# Implementation Phases & TODO Checklist

Status key: `[x]` Done, `[ ]` Pending.

---

## Phase 0 — Architecture, Schema & Handoff Docs

- [x] Create `G_CA_ERP` folder structure docs
- [x] Author `README.md`
- [x] Author `docs/ARCHITECTURE.md`
- [x] Author `docs/SCHEMA.md`
- [x] Author `docs/PHASES.md`
- [x] Author `docs/HANDOFF.md`

---

## Phase 1 — Core Foundation & Database Layer

- [x] `js/core/constants.js` (store names, Indian enums, empty default settings, 6 disabled integrations)
- [x] `js/core/errors.js` (typed errors, global formatter)
- [x] `js/core/utils.js` (UUID, escapeHtml, Indian INR/IST/FY/AY helpers, CSV builder/parser)
- [x] `js/core/validators.js` (PAN, GSTIN, TAN, Indian mobile, email, required-field validators)
- [x] `js/core/eventBus.js` (pub/sub for reactive chrome/view updates)
- [x] `js/core/storage.js` (`navigator.storage.estimate` wrapper & persist request)
- [x] `js/db/repository.js` (abstract `StorageAdapter` contract for IndexedDB/SQLite/Supabase/Firebase/Sheets)
- [x] `js/db/indexedDbAdapter.js` (IndexedDB v1 schema + all 12 stores & indexes)
- [x] `js/db/dataService.js` (CRUD facade, invoice recalculation invariant, activity logging, backup/restore)
- [x] `js/integrations/integrationManager.js` (6 disabled-by-default integration descriptors, proxy-only)

---

## Phase 2 — Design System, App Shell & Reusable Components

- [x] `css/tokens.css` (Enterprise Neutral: dark slate sidebar, light neutral workspace, restrained blue accent)
- [x] `css/layout.css` (fixed collapsible sidebar, compact topbar, responsive mobile drawer, print styles)
- [x] `css/components.css` (compact tables, forms, modals, drawers, status pills, tabs, kanban, calendar grid, print invoice)
- [x] `index.html` (zero emojis, zero taglines, zero external dependencies)
- [x] `js/ui/components.js` (modal, drawer, confirm dialog, toast, empty state, field errors)
- [x] `js/ui/charts.js` (SVG revenue bar chart and horizontal compliance breakdown)
- [x] `js/ui/shell.js` (sidebar navigation, global search, overdue alert badge & drawer)
- [x] `js/main.js` (boot sequence, hash router, global error boundary)

---

## Phase 3 — Settings & Master Data

- [x] `js/modules/settings.js` (Firm profile, logo upload, Indian FY & numbering, service catalogue with SAC, document categories, message templates, notification prefs, integrations screen, storage usage, JSON backup/restore with validation & duplicate detection, CSV exports)

---

## Phase 4 — Clients & Leads Modules

- [x] `js/modules/clients.js` (CRUD, PAN/GSTIN/TAN/CIN validation, search/filters, detail modal with 5 tabs, CSV import/export)
- [x] `js/modules/leads.js` (CRUD, status filter, follow-ups, lossless Convert to Client)

---

## Phase 5 — Compliance Module

- [x] `js/modules/compliance.js` (GST, ITR, TDS, ROC/MCA tabs, manual due dates, FY/AY tracking, overdue highlighting, acknowledgement no.)

---

## Phase 6 — Documents Module

- [x] `js/modules/documents.js` (IndexedDB Blob upload, size limit enforcement, storage warnings, preview for image/PDF/text, download, verify/reject with required reason)

---

## Phase 7 — Tasks & Employees Module

- [x] `js/modules/tasks.js` (Employee CRUD, Task CRUD, Table view, Kanban board, Overdue list, Employee workload summary)

---

## Phase 8 — Billing & Payments Module

- [x] `js/modules/billing.js` (Invoices with line items/SAC/discount/GST, partial & full payments via UPI/bank transfer/cheque/cash, automatic balance/status recalculation, printable invoice & receipt views, PDF via print, CSV export)

---

## Phase 9 — Calendar, Communications & Dashboard

- [x] `js/modules/calendar.js` (Month & week views aggregating compliance deadlines, tasks, reminders, lead follow-ups, invoice due dates; manual reminder creation)
- [x] `js/modules/communications.js` (Client/lead log for calls/meetings/emails/WhatsApp/follow-ups, IST timestamps, template picker)
- [x] `js/modules/dashboard.js` (Live KPIs in INR/IST, 6-month collections chart, compliance overview, upcoming deadlines, task summary, recent activity)

---

## Phase 10 — Verification & Optional Future Adapters

- [x] Static syntax check (`node --check`) passed on all 22 JS modules
- [x] Role-based Node integration test suite passed (11/11 suites; caught & fixed partial-update title bug in `saveTask`)
- [ ] Interactive Chrome DevTools click-through (blocked in test environment: Chrome remote debugging port not active; run locally at `http://localhost:8080`)
- [ ] Optional (future): `sqliteAdapter.js`, `supabaseAdapter.js`, `firebaseAdapter.js`, `sheetsAdapter.js`
