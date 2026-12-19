# Integrations

All integrations are optional and disabled by default. Every feature works without them. Configuration is under Integrations in the sidebar.

## Security model

A static web page cannot keep a secret: anything it stores or sends is readable by anyone who can open the browser profile or view the source. Therefore:

- The application never asks for, stores or transmits provider API keys.
- Integrations that need a secret (WhatsApp Business Platform, email provider, AI model, OCR service, payment gateway) call a **backend proxy you host**. The proxy holds the secrets and talks to the provider.
- The configuration form rejects values that look like secrets.
- The proxy must authenticate the caller. Recommended: serve the proxy on the same site as the application and use a session cookie (requests are sent with `credentials: 'include'`), or restrict it to the office network / VPN.
- n8n webhooks are called directly from the browser. The webhook URL is visible to anyone with access to the browser profile; protect the webhook with header authentication or IP restrictions in n8n.
- Requests run only while the application is open. Nothing runs in the background after the tab is closed.

| Integration | Needs backend | Used from |
|---|---|---|
| WhatsApp Business API | Yes | Communications > Templates > Use > Send WhatsApp via API |
| Email API | Yes | Communications > Templates > Use > Send email via API |
| AI assistant | Yes | Communications > Templates > Use > Draft with AI |
| OCR | Yes | Documents > row action Extract text |
| Payment gateway | Yes | Billing > invoice > Payment link |
| n8n webhooks | No | Automatic: record change events |

Without the integrations, users can still copy messages, open their own mail client (`mailto:`) or WhatsApp (`wa.me` link), and record payments manually.

## Proxy contract

Base URL is configured per integration (it may be the same proxy for all). All endpoints accept and return JSON unless noted. Success: HTTP 2xx and a JSON body. Failure: non-2xx or `{ "ok": false, "error": "message" }`; the message is shown to the user.

CORS: if the proxy is on another origin, allow the application origin, `POST, GET`, header `Content-Type`, and `Access-Control-Allow-Credentials: true` when using cookies. Also add the proxy origin to `connect-src` in the Content-Security-Policy in `index.html` if it is not `https:` (all `https:` origins and localhost are already allowed).

### GET /health
Used by "Test connection". Return `200 { "ok": true }`.

### POST /whatsapp/send
```json
{ "to": "919876543210", "message": "text", "clientId": "uuid" }
```
Response `{ "ok": true, "id": "provider-message-id" }`. The proxy decides whether to send a session message or an approved template.

### POST /email/send
```json
{ "to": "client@example.com", "subject": "text", "body": "plain text", "clientId": "uuid" }
```
Response `{ "ok": true, "id": "provider-message-id" }`. Use the configured From name and Reply-to on the proxy side.

### POST /ai/draft
```json
{ "instruction": "make it shorter", "channel": "Email", "draft": "current text", "client": { "name": "..." } }
```
Response `{ "text": "new draft" }`. The draft replaces the editor content for the user to review; nothing is sent automatically. Do not forward more client data than needed.

### POST /ocr
`multipart/form-data` with fields `file` (binary) and `documentId`.
Response `{ "text": "extracted text" }`. Stored on the document as `ocrText` and included in search.

### POST /payments/link
```json
{ "invoiceId": "uuid", "invoiceNumber": "INV/2025-26/0001", "amount": 1360, "currency": "INR",
  "client": { "name": "...", "email": "...", "mobile": "..." } }
```
Response `{ "url": "https://...", "id": "gateway-link-id" }`. The URL must be https. Payment confirmation webhooks from the gateway reach your server, not the browser; record the payment in Billing when confirmed (automatic reconciliation requires a server adapter, see PHASES.md Phase 9).

## n8n events

When enabled, the application POSTs to the webhook URL for each selected event:

```json
{ "event": "invoices.create", "at": "2026-12-19T10:00:00.000Z", "source": "ca-firm-manager", "data": { "...record..." } }
```

Available events: `clients.create`, `clients.update`, `leads.create`, `leads.update`, `compliance.create`, `compliance.update`, `documents.create`, `documents.update`, `tasks.create`, `tasks.update`, `invoices.create`, `invoices.update`, `payments.create`, `communications.create`. Binary file content is never sent. "Test connection" sends `{ "event": "connection.test" }`.

Failures are recorded on the integration card as the last error; they never block the user's action.

## Adding an integration

1. Add a definition to `INTEGRATIONS` in `src/services/integrations.js` (id, name, description, `requiresBackend`, non-secret `fields`).
2. Call it with `callIntegration(id, 'path', body)` from the relevant module, and show the button only when `isReady(id)` is true.
3. Document the endpoint here.
