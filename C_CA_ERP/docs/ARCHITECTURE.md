# Architecture

## Principles

- Plain HTML, CSS and JavaScript ES modules. No framework, no bundler, no runtime dependencies.
- One storage gateway (`DataService`) in front of a swappable storage adapter. IndexedDB is the default.
- Every screen works without network access. Integrations are optional add-ons.
- All user-supplied text is escaped when rendered.
- One set of document-level event listeners; screens never attach listeners to `document`.

## Layers

```
modules/*            Screens. Render HTML, declare actions. No direct storage access other than through db.
ui/*                 Reusable widgets: modal, form renderer, list view, chart, toast, components.
services/*           Business rules: numbering, billing maths, payments, backup, files, alerts, integrations, print.
data/db.js           DataService: ids, timestamps, unique keys, change events.
data/adapters/*      Storage engines implementing the StorageAdapter contract.
core/*               Router, safe HTML, validation, errors, event bus, utilities, icons.
```

Dependencies point downward only. `core` imports nothing from other layers. `data` imports only `core`. `services` imports `data` and `core`. `ui` imports `core`, `data/models.js` and `ui`. `modules` may import anything, including other modules' exported form openers (for example `clients.js` imports `openComplianceForm` from `compliance.js`).

## Boot sequence (`src/main.js`)

`index.html` shows a splash screen (logo, spinner, status text) until boot finishes. Boot errors are written into the splash, so a failure is never a blank page.

1. Install global error handlers and the toast notifier.
2. Create the adapter (`data/adapters/index.js`), open it through `db.init()`.
3. Load settings (`services/settings.js`); defaults are written on first run.
4. Render navigation and branding, install event delegation, global search, n8n event forwarding.
5. First run only (no `welcomeDone`, no `setupCompleted`, no clients): show the startup page (`ui/welcome.js`). It saves the firm name and state, optionally opens PIN setup, or sends the user to Settings > Backup and data to restore.
6. If a PIN is set (and was not set during step 5), show the lock screen (`ui/lock.js`) and wait for the PIN or recovery code.
7. Start the hash router. Every route change renders the matching module. A page that takes more than 200 ms to render shows a spinner.
8. Start the inactivity timer for automatic lock; compute alerts now and every 60 seconds; show the storage/backup banner when needed.

### Lock state

`services/security.js` holds the in-memory `locked` flag. While locked, `#app` and `#modal-root` are made `inert` and covered by the opaque lock overlay in `#overlay-root`. Routes, re-renders and browser notifications are suspended. Open pages and unsaved form input are kept underneath and are available again after unlocking. The PIN is verified with PBKDF2-SHA-256 (150000 iterations, random salt) and compared in constant time; failed attempts and the lockout time are stored in settings so a reload does not reset them. Web Crypto requires a secure context, so the PIN is available only over https or http://localhost.

## Module contract

Each file in `src/modules/` default-exports:

```js
export default {
  key: 'clients',              // first URL segment: #/clients/...
  title: 'Clients',            // navigation label and document title
  icon: 'users',               // name from core/icons.js
  render: async (route) => SafeHTML,   // returns markup; route = { module, segments, query, path }
  mount: (viewEl, route) => {},        // optional; called after markup is in the DOM (list views, drag and drop)
  actions: { 'action-name': async (event, element, modal) => {} },  // [data-action] clicks in the view
  changes: { 'change-name': async (event, element) => {} },         // [data-change] change events in the view
};
```

Register a new module by importing it in `main.js`, adding it to `MODULES` and to a `NAV` group.

## Rendering and events

- `core/dom.js` provides the `html` tagged template. Interpolated values are escaped; nested `html` results and `raw()` are inserted as markup. Never build markup with string concatenation of user data.
- A screen re-renders completely after any data change: `db` emits `db:change`, `main.js` debounces and re-renders the current route, preserving scroll. List filters and sort live in the URL query, so they survive re-renders and reloads.
- If a modal is open, the re-render waits until it closes.
- Clicks on `[data-action]` are routed in this order: the modal containing the element, then the current module's `actions`, then global actions in `main.js`.
- `[data-change]` elements route `change` events to the module's `changes`.
- Form submit (Enter key) inside a modal calls that modal's `onSubmit`.
- `ui/listview.js` owns its own listeners on its container element. The container is recreated on each render, so listeners never accumulate.

## Forms and validation

Entity fields are declared once in `data/models.js`. The same definition drives:

- form rendering (`ui/form.js` `renderFields`, `openFormModal`)
- normalisation and validation (`core/validate.js`)
- CSV import validation (clients)

Field options can depend on other fields (`dependsOn`), be conditional (`showIf`), compute a default (`computeDefault`) or carry a custom `validate(value, data)`.

Throw `ValidationError({ field: 'message' })` from an `onSubmit` to show field errors; throw `AppError('message')` for a user-facing toast. Anything else is logged to the console and shown as a toast.

## Data flow for a write

```
module action -> openFormModal -> collect() validates -> onSubmit
  -> db.create/update (ids, timestamps, unique keys) -> adapter.put
  -> emit('db:change') -> re-render, nav counts, alerts, n8n forwarding
  -> logActivity() (silent write to activities)
```

## Numbering

`services/settings.js` keeps counters in the `settings` store under id `counters`. Invoice and receipt sequences reset per financial year when configured. Client and employee codes are global. Uniqueness is also enforced by `db` (`UNIQUE_KEYS` in `schema.js`). Draft invoices have no number; the number is assigned when the invoice is issued, so issued numbers have no gaps.

## Coding conventions

- ES2020+, two-space indentation, single quotes, semicolons.
- No globals. Module state lives in module-scoped `let` variables and is rebuilt on each render.
- Dates are stored as local `YYYY-MM-DD` strings; timestamps as ISO strings. Use `core/utils.js` helpers, never `toISOString().slice(0, 10)` for local dates.
- Money is stored as numbers rounded to 2 decimals (`round2`). Invoice totals are rounded to the rupee with a round-off line.
- User-visible text: plain, specific, no exclamation marks, no emojis.
- Every destructive action asks for confirmation. Records with history (issued invoices, converted leads) are cancelled or kept, not deleted.
- New stores or indexes: update `schema.js`, bump `SCHEMA_VERSION`, add a migration block in `adapters/indexeddb.js`, document the change in `DATA_MODEL.md`.
