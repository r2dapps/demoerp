# Developer & Agent Handoff Instructions

All core modules (Phases 0–9) are implemented and verified with static syntax checks and an automated 11-suite Node.js integration test.

## Read Order for Continuing Work

1. `docs/PHASES.md` — Check unchecked items.
2. `docs/SCHEMA.md` — Authoritative IndexedDB v1 schema (12 stores).
3. `docs/ARCHITECTURE.md` — Layer boundaries and `StorageAdapter` contract.

## Non-Negotiable Rules

1. **Zero demo data in production.** Do not seed sample clients, invoices, tasks, or hardcoded KPIs.
2. **No emojis, sparkle icons, stars, AI attributions, extra paragraphs, or marketing taglines.**
3. **Zero build step.** Keep pure HTML5, CSS3, and Vanilla JS ES Modules (`localhost` / GitHub Pages).
4. **IndexedDB first via `dataService`.** Keep storage backend swappable behind `StorageAdapter`.
5. **No private API keys in frontend source.** All integrations stay disabled by default.
6. **Indian locale:** INR (`₹`, `en-IN` lakh/crore grouping), IST (`Asia/Kolkata`), `DD MMM YYYY`, April–March Financial Year (`FY`) and Assessment Year (`AY`).

## Local Run Command

```powershell
python -m http.server 8080 --directory G_CA_ERP
```

Open `http://localhost:8080`.

## Remaining Item

- Complete a manual visual click-through in a browser (Desktop + Mobile 390x844) including Blob document preview and `window.print()` invoice/receipt PDF output.
- Optional future adapters: implement `SqliteAdapter`, `SupabaseAdapter`, `FirebaseAdapter`, or `SheetsAdapter` extending `js/db/repository.js`.
