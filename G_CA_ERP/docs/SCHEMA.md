# Data Schema Authority (IndexedDB v1)

Database name: `g_ca_erp_db`
Version: `1`
Primary key for all stores: `id` (string, UUID v4 or deterministic key for `settings` / `integrations`).

All record stores (except `settings` and `integrations` where key is explicit) include:
- `id`: string (required, unique)
- `createdAt`: ISO-8601 UTC string
- `updatedAt`: ISO-8601 UTC string

---

## 1. `settings`

Key-value configuration store. `id` is the config key.

Reserved keys:
- `firm_profile`: `{ id, name, tradeName, pan, gstin, address, city, state, pin, phone, email, website, logoDataUrl, membershipNo, frn, updatedAt }`
- `financial_year`: `{ id, currentFY, startMonth, invoicePrefix, invoiceNextSeq, invoicePadding, receiptPrefix, receiptNextSeq, updatedAt }`
- `service_catalogue`: `{ id, items: [{ id, code, name, category, defaultFee, taxRate, sacCode, active }], updatedAt }`
- `document_categories`: `{ id, items: string[], updatedAt }`
- `message_templates`: `{ id, items: [{ id, channel, name, subject, body, active }], updatedAt }`
- `notification_prefs`: `{ id, browserEnabled, overdueAlerts, deadlineLeadDays, paymentDueLeadDays, updatedAt }`
- `storage_limits`: `{ id, maxFileSizeMB, warnThresholdPercent, updatedAt }`

Default values on first boot: empty firm profile, empty service catalogue, basic empty-safe category list or user-editable defaults without fake business records.

---

## 2. `clients`

Indexes: `by_clientCode` (unique), `by_status`, `by_type`, `by_pan`, `by_gstin`, `by_assignedStaffId`

Fields:
- `id`: string
- `clientCode`: string (e.g., `CL-0001`, auto-generated if omitted)
- `name`: string (required)
- `type`: `'individual' | 'proprietorship' | 'partnership' | 'llp' | 'pvt_ltd' | 'pub_ltd' | 'trust' | 'huf' | 'other'`
- `status`: `'active' | 'inactive' | 'archived'`
- `pan`: string (optional, validated if present: `^[A-Z]{5}[0-9]{4}[A-Z]$`)
- `gstin`: string (optional, validated if present: 15-char format)
- `tan`: string (optional, validated if present: `^[A-Z]{4}[0-9]{5}[A-Z]$`)
- `cinLlpin`: string (optional)
- `mobile`: string
- `email`: string
- `address`: string
- `assignedStaffId`: string | null (FK -> `employees.id`)
- `services`: string[] (names or IDs from `settings.service_catalogue`)
- `notes`: string
- `sourceLeadId`: string | null (FK -> `leads.id`, preserved on conversion)
- `createdAt`, `updatedAt`

---

## 3. `leads`

Indexes: `by_status`, `by_followUpDate`, `by_assignedStaffId`, `by_convertedClientId`

Fields:
- `id`: string
- `name`: string (required)
- `mobile`: string
- `email`: string
- `service`: string
- `source`: string (e.g., `'referral' | 'walk_in' | 'website' | 'call' | 'other'`)
- `assignedStaffId`: string | null (FK -> `employees.id`)
- `followUpDate`: string | null (`YYYY-MM-DD`)
- `expectedFee`: number (default `0`)
- `status`: `'new' | 'contacted' | 'qualified' | 'proposal' | 'converted' | 'lost'`
- `notes`: string
- `convertedClientId`: string | null (FK -> `clients.id`)
- `convertedAt`: string | null
- `createdAt`, `updatedAt`

Lead conversion creates a `clients` record, links `client.sourceLeadId = lead.id`, sets `lead.status = 'converted'`, `lead.convertedClientId = client.id`, and logs an activity. Original lead record is preserved.

---

## 4. `employees`

Indexes: `by_status`, `by_role`, `by_email`

Fields:
- `id`: string
- `employeeCode`: string
- `name`: string (required)
- `role`: string (e.g., `'Partner' | 'Manager' | 'Senior Associate' | 'Article Assistant' | 'Staff'`)
- `mobile`: string
- `email`: string
- `department`: string
- `status`: `'active' | 'inactive'`
- `notes`: string
- `createdAt`, `updatedAt`

---

## 5. `compliance`

Indexes: `by_clientId`, `by_category`, `by_status`, `by_dueDate`, `by_financialYear`, `by_assignedEmployeeId`

Fields:
- `id`: string
- `clientId`: string (required, FK -> `clients.id`)
- `category`: `'GST' | 'ITR' | 'TDS' | 'ROC_MCA'` (required)
- `formOrTitle`: string (required, user-defined, e.g., `GSTR-3B`, `ITR-3`)
- `period`: string (e.g., `Apr-2026`, `Q1`, `Annual`)
- `financialYear`: string (e.g., `2026-27`)
- `assessmentYear`: string (optional, used mainly for ITR)
- `dueDate`: string | null (`YYYY-MM-DD`, manually configured — never hardcoded unverified dates)
- `assignedEmployeeId`: string | null (FK -> `employees.id`)
- `requiredDocuments`: string[]
- `status`: `'pending' | 'in_progress' | 'waiting_client' | 'filed' | 'completed' | 'not_applicable'`
- `filingAcknowledgement`: string
- `filedDate`: string | null (`YYYY-MM-DD`)
- `notes`: string
- `createdAt`, `updatedAt`

Overdue rule (computed, not stored): `dueDate` is before today AND `status` not in `['filed', 'completed', 'not_applicable']`.

---

## 6. `documents`

Indexes: `by_clientId`, `by_complianceId`, `by_category`, `by_verificationStatus`

Fields:
- `id`: string
- `clientId`: string (required, FK -> `clients.id`)
- `complianceId`: string | null (FK -> `compliance.id`)
- `category`: string
- `fileName`: string (required)
- `mimeType`: string
- `sizeBytes`: number
- `blob`: Blob | ArrayBuffer | null (stored inside IndexedDB; excluded or base64-encoded optionally during JSON backup)
- `verificationStatus`: `'pending' | 'verified' | 'rejected'`
- `rejectionReason`: string
- `notes`: string
- `uploadedBy`: string
- `createdAt`, `updatedAt`

Note: Files are never stored in `localStorage`. Size limit enforced from `settings.storage_limits.maxFileSizeMB` (default `5` MB per file).

---

## 7. `tasks`

Indexes: `by_clientId`, `by_complianceId`, `by_assignedEmployeeId`, `by_status`, `by_priority`, `by_dueDate`, `by_kind`

Fields:
- `id`: string
- `kind`: `'task' | 'reminder'` (default `'task'`)
- `title`: string (required)
- `clientId`: string | null (FK -> `clients.id`)
- `complianceId`: string | null (FK -> `compliance.id`)
- `assignedEmployeeId`: string | null (FK -> `employees.id`)
- `reviewerId`: string | null (FK -> `employees.id`)
- `priority`: `'low' | 'medium' | 'high' | 'urgent'`
- `dueDate`: string | null (`YYYY-MM-DD`)
- `description`: string
- `status`: `'todo' | 'in_progress' | 'review' | 'completed'`
- `completedAt`: string | null
- `createdAt`, `updatedAt`

---

## 8. `invoices`

Indexes: `by_invoiceNumber` (unique), `by_clientId`, `by_status`, `by_dueDate`, `by_issueDate`

Fields:
- `id`: string
- `invoiceNumber`: string (required, unique)
- `clientId`: string (required, FK -> `clients.id`)
- `issueDate`: string (`YYYY-MM-DD`)
- `dueDate`: string | null (`YYYY-MM-DD`)
- `lineItems`: Array<{ description: string, sacCode?: string, quantity: number, rate: number, amount: number }>
- `subtotal`: number
- `discountAmount`: number
- `taxRate`: number (percent, e.g., `18` or `0`)
- `taxAmount`: number
- `totalAmount`: number
- `paidAmount`: number (derived/recalculated on every payment write)
- `balanceAmount`: number (derived: `max(0, totalAmount - paidAmount)`)
- `status`: `'draft' | 'sent' | 'partial' | 'paid' | 'cancelled'` (recalculated on payment write)
- `notes`: string
- `createdAt`, `updatedAt`

---

## 9. `payments`

Indexes: `by_invoiceId`, `by_clientId`, `by_paymentDate`, `by_mode`

Fields:
- `id`: string
- `receiptNumber`: string
- `invoiceId`: string (required, FK -> `invoices.id`)
- `clientId`: string (required, FK -> `clients.id`)
- `amount`: number (required, `> 0`)
- `paymentDate`: string (`YYYY-MM-DD`)
- `mode`: `'upi' | 'cash' | 'bank_transfer' | 'cheque'`
- `referenceNo`: string (UTR, cheque no., transaction ref)
- `notes`: string
- `createdAt`, `updatedAt`

Invariant: Any create/update/delete on `payments` must recalculate the parent invoice's `paidAmount`, `balanceAmount`, and `status`.

---

## 10. `communications`

Indexes: `by_clientId`, `by_channel`, `by_date`, `by_leadId`

Fields:
- `id`: string
- `clientId`: string | null (FK -> `clients.id`)
- `leadId`: string | null (FK -> `leads.id`)
- `channel`: `'call' | 'meeting' | 'email' | 'whatsapp' | 'follow_up'`
- `direction`: `'inbound' | 'outbound' | 'internal'`
- `date`: string (ISO-8601 or `YYYY-MM-DDTHH:mm`)
- `subject`: string
- `summary`: string (required)
- `followUpDate`: string | null (`YYYY-MM-DD`)
- `staffId`: string | null (FK -> `employees.id`)
- `createdAt`, `updatedAt`

---

## 11. `activities`

Indexes: `by_entityType`, `by_entityId`, `by_clientId`, `by_createdAt`

Fields:
- `id`: string
- `entityType`: `'client' | 'lead' | 'employee' | 'compliance' | 'document' | 'task' | 'invoice' | 'payment' | 'communication' | 'settings' | 'backup' | 'integration'`
- `entityId`: string | null
- `clientId`: string | null
- `action`: `'created' | 'updated' | 'deleted' | 'status_changed' | 'converted' | 'verified' | 'rejected' | 'payment_recorded' | 'exported' | 'restored'`
- `description`: string
- `createdAt`: ISO-8601 UTC string

---

## 12. `integrations`

`id` is the integration key: `'whatsapp' | 'email' | 'ai' | 'ocr' | 'payments' | 'n8n'`.

Fields:
- `id`: string
- `name`: string
- `description`: string
- `requiresBackend`: boolean (true for all private-credential integrations)
- `enabled`: boolean (default `false`)
- `configStatus`: `'unconfigured' | 'configured' | 'error'`
- `connectionStatus`: `'disconnected' | 'connected' | 'error'`
- `proxyEndpoint`: string (URL to user-owned backend proxy; never store private API keys here)
- `lastCheckedAt`: string | null
- `lastError`: string
- `updatedAt`: string

---

## Backup JSON Format

```json
{
  "schemaVersion": 1,
  "app": "G_CA_ERP",
  "exportedAt": "2026-12-19T00:00:00.000Z",
  "includesDocumentBlobs": false,
  "stores": {
    "settings": [],
    "clients": [],
    "leads": [],
    "employees": [],
    "compliance": [],
    "documents": [],
    "tasks": [],
    "invoices": [],
    "payments": [],
    "communications": [],
    "activities": [],
    "integrations": []
  }
}
```

Restore validates `schemaVersion`, `app`, and array types for every store before mutating IndexedDB, requires explicit confirmation, and supports duplicate detection on merge.
