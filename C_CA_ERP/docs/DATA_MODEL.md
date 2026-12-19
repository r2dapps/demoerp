# Data model

Source of truth: `src/data/schema.js` (stores, indexes, references, unique keys) and `src/data/models.js` (fields, vocabularies).

Every record has:

| Field | Type | Notes |
|---|---|---|
| `id` | string | UUID v4, assigned by `DataService` |
| `createdAt` | ISO timestamp | set on create |
| `updatedAt` | ISO timestamp | set on every update; used by merge-restore to pick the newer copy |

Dates without time are local `YYYY-MM-DD` strings. Money is a number with 2 decimals.

## Stores

### settings
Two records.
- `app`: firm profile, financial year start month, lists (client types, services, lead sources, document categories, employee roles, compliance types per category), service catalogue (`services[]`), invoice and receipt numbering, code prefixes, notification preferences, document limits, backup reminder.
- `counters`: `{ client, employee, invoice: { '<FY>': n }, receipt: { '<FY>': n } }`.

Fields on `app` used by startup and the PIN lock:
- `welcomeDone` (boolean): the startup page has been completed or skipped.
- `security`: `{ pinHash, salt, iterations, recoveryHash, recoverySalt, failedAttempts, lockedUntil, pinSetAt, autoLockMinutes }`. Hashes and salts are base64 PBKDF2-SHA-256 output. The PIN and recovery code themselves are never stored. `autoLockMinutes` 0 means never.

### clients
`code` (unique, e.g. CL-0001), `name`, `type`, `status` (Active, Inactive), `contactPerson`, `pan`, `gstin`, `tan`, `cin`, `mobile`, `email`, `address`, `city`, `state`, `pincode`, `assignedTo` -> employees, `services[]`, `notes`, `leadId` -> leads (set when converted from a lead).
Indexes: code, name, pan, gstin, status, assignedTo, leadId, updatedAt.
Validation: PAN `AAAAA9999A`, GSTIN 15 characters and must contain the PAN, TAN `AAAA99999A`, CIN 21 characters or LLPIN `AAA-9999`, Indian mobile, email, PIN code. GSTIN is unique across clients; duplicate PAN asks for confirmation.

### leads
`name`, `mobile`, `email`, `service`, `source`, `assignedTo`, `followUpDate`, `expectedFee`, `status` (New, Contacted, Proposal Sent, Negotiation, Won, Lost, Converted), `notes`, `convertedClientId` -> clients, `convertedAt`.
Converted leads are read-only and cannot be deleted.

### employees
`code` (unique, EMP-001), `name`, `role`, `email`, `mobile`, `joinDate`, `status`, `notes`.

### compliance
`clientId`, `category` (GST, ITR, TDS, ROC), `type` (return or form name from the configurable list, free text allowed), `period`, `financialYear` (e.g. 2025-26), `assessmentYear` (ITR), `dueDate` (entered by the user), `assignedTo`, `status` (Not Started, Awaiting Documents, In Progress, Under Review, Filed, Completed, Not Applicable), `filedOn`, `acknowledgement`, `requiredDocuments` (newline separated), `notes`.
Overdue: `dueDate < today` and status not in Filed, Completed, Not Applicable.

### documents
Metadata only. `clientId`, `complianceId`, `category`, `financialYear`, `description`, `fileId` -> files, `fileName`, `mimeType`, `size`, `status` (Pending, Verified, Rejected), `rejectionReason`, `verifiedAt`, `uploadedAt`, `ocrText`, `ocrAt`.

### files
Binary content. `{ id, blob, name, type, size, createdAt }`. Not exported to CSV. Included in JSON backups as base64 data URLs when "full backup" is chosen.

### tasks
`title`, `clientId`, `complianceId`, `assignedTo`, `reviewerId`, `priority` (Low, Medium, High, Urgent), `dueDate`, `status` (To Do, In Progress, Under Review, Blocked, Done), `description`, `completedAt`, `history[]` of `{ at, text }`.

### invoices
`number` (unique once issued; empty for drafts), `clientId`, `date`, `dueDate`, `taxMode` (intra = CGST+SGST, inter = IGST, none), `placeOfSupply`, `reference`, `items[]` of `{ serviceId, description, sac, qty, rate, discountPct, gstRate }`, `discount` (flat, apportioned before tax), stored totals `subtotal, discountTotal, taxable, cgst, sgst, igst, tax, roundOff, total`, `paidAmount`, `balance`, `status` (Draft, Unpaid, Partially Paid, Paid, Cancelled), `notes`, `terms`, `paymentLinkUrl`, `paymentLinkId`.
Totals are recomputed by `services/billing.js calcInvoice()` whenever the invoice is saved. `paidAmount`, `balance` and `status` are recomputed from payments by `refreshInvoiceBalance()`.

### payments
`invoiceId`, `clientId`, `invoiceNumber`, `receiptNumber` (unique), `date`, `amount`, `mode` (UPI, Cash, Bank Transfer, Cheque), `reference`, `chequeNo`, `chequeDate`, `bankName`, `notes`.
Payments cannot exceed the invoice balance. Draft and cancelled invoices cannot receive payments.

### communications
`clientId` or `leadId`, `type` (Call, Meeting, Email, WhatsApp, Follow-up, Letter, Other), `direction`, `date` (local datetime), `employeeId`, `subject`, `summary`, `followUpDate`, `followUpDone`, `sentVia`, `sentAt`.
When a lead is converted, its communications receive the new `clientId` and keep `leadId`.

### templates
`name`, `channel` (Email, WhatsApp, SMS, Letter), `subject`, `body`. Placeholders: `{{client.<field>}}`, `{{firm.<field>}}`, `{{date}}`.

### reminders
`title`, `date`, `time`, `clientId`, `notify`, `notes`, `done`.

### activities
Append-only audit trail. `action`, `message`, `entityType`, `entityId`, `clientId`, `leadId`, `at`.

### integrations
One record per integration id (whatsapp, email, ai, ocr, payments, n8n): `enabled`, `config` (non-secret settings only), `lastTestAt`, `lastSuccessAt`, `lastError`.

## Relationships

Declared in `REFERENCES` in `schema.js` and used for delete protection and restore validation.

| From | Field | To |
|---|---|---|
| clients | assignedTo | employees |
| clients | leadId | leads |
| leads | assignedTo | employees |
| leads | convertedClientId | clients |
| compliance | clientId, assignedTo | clients, employees |
| documents | clientId, complianceId, fileId | clients, compliance, files |
| tasks | clientId, complianceId, assignedTo, reviewerId | clients, compliance, employees, employees |
| invoices | clientId | clients |
| payments | invoiceId, clientId | invoices, clients |
| communications | clientId, leadId, employeeId | clients, leads, employees |
| reminders | clientId | clients |

Delete rules:
- Client with linked records: blocked; user may mark it Inactive instead.
- Employee with linked records: mark Inactive, or delete and clear the assignments.
- Compliance record: linked documents and tasks are kept and unlinked.
- Issued invoice: cancel instead of delete; cancel is blocked while payments exist.
- Payment: delete recalculates the invoice balance and status.

## Backup format

```json
{
  "app": "ca-firm-manager",
  "format": 1,
  "schemaVersion": 1,
  "exportedAt": "2026-12-19T10:00:00.000Z",
  "includesFiles": true,
  "counts": { "clients": 120, "...": 0 },
  "data": {
    "settings": [], "clients": [], "leads": [], "employees": [], "compliance": [],
    "documents": [], "tasks": [], "invoices": [], "payments": [], "communications": [],
    "templates": [], "reminders": [], "activities": [], "integrations": [],
    "files": [{ "id": "", "name": "", "type": "", "size": 0, "createdAt": "", "dataURL": "data:...;base64,..." }]
  }
}
```

`settings[].security` is removed on export. On restore with Replace, the restoring device keeps its own `security` values and `welcomeDone` is set to true.

Restore validates: application id, format, schema version, record ids, duplicate ids, duplicate unique keys, and reports broken references as warnings. Merge mode skips records whose code, PAN, GSTIN, invoice number, receipt number or employee email matches a different local record.
