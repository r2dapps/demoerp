# CA Firm Manager

Practice management for Chartered Accountant firms: clients, leads, GST / Income Tax / TDS / ROC compliance tracking, documents, tasks, employees, calendar, billing with GST invoices and receipts, communications, backup and restore.

Runs entirely in the browser. Data is stored in IndexedDB on the user's device. No build step, no framework, no server required for normal use. Optional integrations (WhatsApp, email, AI, OCR, payment gateway, n8n) are disabled by default.

## Quick start

Requirements: a current Chrome, Edge, Firefox or Safari, and any static file server. ES modules do not load from `file://`, so the app must be served over `http://localhost` or `https://`.

```
python serve.py            # http://127.0.0.1:8080/
```

`serve.py` is included because Python's built-in `http.server` serves `.js` as `text/plain` on many Windows machines, which browsers refuse to execute. Any other static server that sends correct MIME types also works (for example `npx serve .`).

First run:

1. The startup page asks for the firm name and state, and offers a 4-digit PIN. It can also restore an existing backup instead.
2. Settings > Firm: complete GSTIN, PAN, address and bank details.
3. Employees: add the people in the firm.
4. Billing > Service catalogue: add billable services.
5. Clients: add clients or import a CSV.
6. Settings > Backup and data: download a first backup.

The application starts empty. It contains no sample records. A separate demo dataset for evaluation is described in [docs/DEMO_DATA.md](docs/DEMO_DATA.md).

## Important: where data lives

All records and uploaded documents are stored in the browser profile on the device where they were entered. Clearing site data, resetting the browser or changing device loses them. There is no cloud backup. Download backups from Settings > Backup and data and keep them somewhere safe. The application reminds users when a backup is overdue and can request persistent storage from the browser.

## PIN lock

Settings > Security sets a 4-digit PIN. When set, the PIN is asked each time the application opens, after the chosen period of inactivity (default 15 minutes), and before deleting all data or replacing data from a backup. Five wrong attempts start a delay that doubles with each further failure, up to 30 minutes. A one-time recovery code is shown when the PIN is set; it removes the PIN if the PIN is forgotten.

The PIN prevents casual access on a shared computer. It does not encrypt the stored data: anyone with access to the browser profile and developer tools can read IndexedDB. The PIN hash is not included in backups, and restoring a backup keeps the PIN of the device it is restored on.

## Project layout

```
index.html                 Application shell
assets/css/app.css         All styles
assets/img/logo.svg       Application logo (favicon.svg is the same image)
src/main.js                Bootstrap, navigation, global event delegation, search, alerts
src/core/                  Framework-free utilities: safe HTML, router, validation, errors, events, icons
src/data/                  Schema, DataService, entity definitions, storage adapters
src/services/              Business logic: settings and numbering, billing, backup, files, notifications, integrations, print, CSV
src/ui/                    Reusable UI: modal, form renderer, list view, chart, toast, components
src/modules/               One file per screen (dashboard, clients, leads, compliance, ...)
docs/                      Architecture, data model, adapters, integrations, phases, testing, deployment
demo/                      Optional demo backup file (not loaded automatically)
tests/e2e_smoke.py         Browser test of the main workflows (Playwright)
serve.py                   Local static server with correct MIME types
```

## Documentation

| Document | Contents |
|---|---|
| [docs/PHASES.md](docs/PHASES.md) | Delivery phases, status, TODO lists and handoff instructions for the next developer |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layers, module contract, rendering and event model, coding conventions |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Every store, field, index and relationship |
| [docs/STORAGE_ADAPTERS.md](docs/STORAGE_ADAPTERS.md) | Adapter contract, IndexedDB, SQLite, Supabase, Firebase, Google Sheets, migration |
| [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) | Backend proxy contract for WhatsApp, email, AI, OCR, payments; n8n events |
| [docs/TESTING.md](docs/TESTING.md) | Manual acceptance checklist and automated smoke test |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Localhost, GitHub Pages, intranet hosting, security headers |
| [docs/DEMO_DATA.md](docs/DEMO_DATA.md) | Optional demo dataset and how to remove it |

## Scope

This is a tracking and practice management tool. It does not calculate tax, file returns or fetch statutory due dates. Due dates are entered by the user for each compliance record.
