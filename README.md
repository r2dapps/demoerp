# demoerp — CA Firm Manager

Practice management applications for Indian Chartered Accountant firms. Both implementations run directly in the browser with HTML5, CSS3, Vanilla JavaScript ES Modules, and IndexedDB — no React, no build step, no mandatory backend, and no demo data loaded in production.

## Live Demo URLs (GitHub Pages)

Both applications live in permanent folders on `main` so GitHub Pages serves them simultaneously without switching branch settings:

| Folder | Live URL | Local Docs |
| --- | --- | --- |
| `G_CA_ERP/` | https://r2dapps.github.io/demoerp/G_CA_ERP/ | [G_CA_ERP/README.md](G_CA_ERP/README.md) |
| `C_CA_ERP/` | https://r2dapps.github.io/demoerp/C_CA_ERP/ | [C_CA_ERP/README.md](C_CA_ERP/README.md) |

## Repository Comparison

| Area | `G_CA_ERP/` | `C_CA_ERP/` |
| --- | --- | --- |
| Stack | HTML5, CSS3, Vanilla JS ES Modules, IndexedDB v1 | HTML5, CSS3, Vanilla JS ES Modules, IndexedDB |
| Indian Locale | INR (`en-IN` lakh/crore), IST (`Asia/Kolkata`), April–March FY/AY | INR, Indian identifiers (PAN, GSTIN, TAN, CIN/LLPIN, SAC) |
| Storage Layer | `StorageAdapter` contract (`IndexedDbAdapter` default) with adapter guide for SQLite, Supabase, Firebase, Google Sheets | `src/data/adapters/` with `indexeddb.js`, `sqlite-rest.js`, `supabase.js`, `firebase.js`, `google-sheets.js` |
| Security / Lock | Optional 4-digit PIN (salted SHA-256 via Web Crypto), startup setup screen, boot spinner, SVG logo | Optional 4-digit PIN with inactivity auto-lock, retry backoff, recovery code, startup setup screen, SVG logo |
| Demo Data | None in repository or production boot | Isolated `demo/demo-backup.json` (not loaded automatically; see `C_CA_ERP/docs/DEMO_DATA.md`) |
| Local Server | `G_CA_ERP/serve.py` | `C_CA_ERP/serve.py` |
| Tests | Node.js role-based integration checks | Playwright smoke test (`C_CA_ERP/tests/e2e_smoke.py`) |

## Core Modules (Both Applications)

1. **Dashboard** — Live metrics from IndexedDB (clients, leads, pending/overdue compliance, deadlines, pending documents, outstanding invoices, monthly collections, chart, recent activity).
2. **Clients** — CRUD, PAN/GSTIN/TAN/CIN-LLPIN fields, filters, detail history views, CSV import/export.
3. **Leads** — Manual inquiry tracking, follow-up dates, expected fee, lossless conversion to client.
4. **Compliance** — Separate GST, ITR, TDS, and ROC/MCA tracking with manual due dates, FY/AY fields, overdue flags, and filing acknowledgements.
5. **Documents** — File uploads stored in IndexedDB with size limits, storage usage warnings, preview/download, and verification/rejection reasons.
6. **Tasks & Employees** — Staff CRUD, task table, Kanban board, workload summary, overdue list.
7. **Calendar** — Monthly and weekly views aggregating compliance deadlines, tasks, reminders, lead follow-ups, and invoice due dates.
8. **Billing** — Service catalogue, GST invoices, partial and full payments (UPI, bank transfer, cheque, cash), automatic balance updates, printable invoices/receipts (PDF via print).
9. **Communications** — Client/lead log (calls, meetings, emails, WhatsApp, follow-ups) with message templates.
10. **Settings** — Firm profile, logo upload, financial year and numbering, document categories, templates, notification preferences, disabled-by-default integration config, storage management, JSON backup/restore, and CSV exports.

## Branch Strategy

- `main` — Root documentation and both permanent folders (`G_CA_ERP/` and `C_CA_ERP/`) for GitHub Pages hosting.
- `gemini` — Branch containing `G_CA_ERP/`.
- `claude` — Branch containing `C_CA_ERP/` alongside `main`.

## Running Locally

ES modules require an HTTP server with valid JavaScript MIME types (`text/javascript`). On Windows, use the included `serve.py` script in either folder instead of Python's default `http.server`:

```powershell
# Run G_CA_ERP
python G_CA_ERP/serve.py 8080

# Run C_CA_ERP
python C_CA_ERP/serve.py 8081
```

Then open `http://localhost:8080` or `http://localhost:8081`.

## GitHub Pages Configuration

1. Open **Settings → Pages** in this repository.
2. Under **Build and deployment → Source**, choose **Deploy from a branch**.
3. Select Branch **`main`** and Folder **`/ (root)`**, then click **Save**.

## Scope, Data & Security

- Both apps are compliance tracking and practice management tools. They do not calculate statutory taxes, file government returns, or hardcode unverified statutory due dates.
- All records and uploaded documents live strictly in the user's browser IndexedDB storage. Clearing site data or changing devices deletes local data; export JSON backups regularly.
- All external integrations (WhatsApp, Email, AI, OCR, Payment Gateway, n8n) are disabled by default. Never embed private API credentials in client-side JavaScript; route private-key integrations through a backend proxy.
- Client-side 4-digit PIN locks prevent casual screen access on shared computers and do not encrypt IndexedDB against developer tools inspection.

## License & Attribution

Internal/project repository (`r2dapps/demoerp`). See each subfolder's `docs/` directory for full architecture, schema, phase checklists, and handoff documentation.
