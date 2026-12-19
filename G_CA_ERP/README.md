# G_CA_ERP — CA Firm Manager

Local-first, zero-build CA firm management application built with HTML5, CSS3, Vanilla JavaScript (ES Modules), and IndexedDB. Runs directly over `localhost` or GitHub Pages without a mandatory backend, API key, or build step.

## Key Constraints

- Production starts completely empty. Zero demo or seed records are loaded.
- Primary database is IndexedDB behind a repository adapter interface.
- Optional future database adapters: SQLite, Supabase, Firebase, and Google Sheets (least-case).
- All external integrations (WhatsApp, Email, AI, OCR, Payment Gateway, n8n) are disabled by default. No private API keys are stored in client source code.
- Manual mode supports all core workflows offline.

## Quick Start

Serve `G_CA_ERP/` over a local HTTP server (required for ES Modules and IndexedDB origin consistency):

```powershell
# Using Python (explicit MIME types for ES modules on Windows)
python G_CA_ERP/serve.py 8080

# Or using Node
npx serve G_CA_ERP -l 8080
```

Open `http://localhost:8080` in a Chromium, Firefox, or Safari browser.

## Documentation Index

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Folder layout, layers, adapter contract, and security boundaries.
- [docs/SCHEMA.md](docs/SCHEMA.md) — Authoritative IndexedDB schema (all 12 stores, fields, indexes, relations).
- [docs/PHASES.md](docs/PHASES.md) — Sequential implementation phases with TODO checklists and acceptance criteria.
- [docs/HANDOFF.md](docs/HANDOFF.md) — Instructions for any developer or agent resuming work.

## Data Safety Notice

Browser-stored IndexedDB data is tied to the browser origin and device. Clearing site data or changing devices removes local data. Use the Settings module to export full JSON backups regularly.
