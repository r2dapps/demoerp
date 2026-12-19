import {
  APP_NAME,
  DEFAULT_DOCUMENT_CATEGORIES,
  DEFAULT_INTEGRATIONS,
  STORE_LIST,
  STORES,
} from '../core/constants.js';
import { AppError, ValidationError } from '../core/errors.js';
import { eventBus } from '../core/eventBus.js';
import {
  generateId,
  getIndianFinancialYear,
  nowIso,
  round2,
  todayIST,
} from '../core/utils.js';
import {
  normalizeGSTIN,
  normalizePAN,
  normalizeTAN,
  validateClient,
  validateCommunication,
  validateCompliance,
  validateEmployee,
  validateInvoice,
  validateLead,
  validatePayment,
  validateTask,
} from '../core/validators.js';
import { IndexedDbAdapter } from './indexedDbAdapter.js';

export class DataService {
  constructor(adapter = new IndexedDbAdapter()) {
    this.adapter = adapter;
    this.ready = false;
  }

  async init() {
    await this.adapter.init();
    await this._ensureConfigKeys();
    this.ready = true;
  }

  async _ensureConfigKeys() {
    // Only structural config keys & disabled integration descriptors — ZERO business/demo records.
    if (!(await this.adapter.get(STORES.SETTINGS, 'firm_profile'))) {
      await this.adapter.put(STORES.SETTINGS, {
        id: 'firm_profile',
        name: '',
        tradeName: '',
        pan: '',
        gstin: '',
        frn: '',
        membershipNo: '',
        address: '',
        city: '',
        state: '',
        pin: '',
        phone: '',
        email: '',
        website: '',
        logoDataUrl: '',
        bankDetails: '',
        upiId: '',
        updatedAt: nowIso(),
      });
    }
    if (!(await this.adapter.get(STORES.SETTINGS, 'financial_year'))) {
      await this.adapter.put(STORES.SETTINGS, {
        id: 'financial_year',
        currentFY: getIndianFinancialYear(),
        startMonth: 4,
        invoicePrefix: 'INV/',
        invoiceNextSeq: 1,
        invoicePadding: 4,
        receiptPrefix: 'RCP/',
        receiptNextSeq: 1,
        updatedAt: nowIso(),
      });
    }
    if (!(await this.adapter.get(STORES.SETTINGS, 'service_catalogue'))) {
      await this.adapter.put(STORES.SETTINGS, {
        id: 'service_catalogue',
        items: [],
        updatedAt: nowIso(),
      });
    }
    if (!(await this.adapter.get(STORES.SETTINGS, 'document_categories'))) {
      await this.adapter.put(STORES.SETTINGS, {
        id: 'document_categories',
        items: [...DEFAULT_DOCUMENT_CATEGORIES],
        updatedAt: nowIso(),
      });
    }
    if (!(await this.adapter.get(STORES.SETTINGS, 'message_templates'))) {
      await this.adapter.put(STORES.SETTINGS, {
        id: 'message_templates',
        items: [],
        updatedAt: nowIso(),
      });
    }
    if (!(await this.adapter.get(STORES.SETTINGS, 'notification_prefs'))) {
      await this.adapter.put(STORES.SETTINGS, {
        id: 'notification_prefs',
        browserEnabled: false,
        overdueAlerts: true,
        deadlineLeadDays: 7,
        paymentDueLeadDays: 5,
        updatedAt: nowIso(),
      });
    }
    if (!(await this.adapter.get(STORES.SETTINGS, 'storage_limits'))) {
      await this.adapter.put(STORES.SETTINGS, {
        id: 'storage_limits',
        maxFileSizeMB: 5,
        warnThresholdPercent: 75,
        updatedAt: nowIso(),
      });
    }
    if (!(await this.adapter.get(STORES.SETTINGS, 'app_security'))) {
      await this.adapter.put(STORES.SETTINGS, {
        id: 'app_security',
        onboardingCompleted: false,
        pinEnabled: false,
        pinSalt: '',
        pinHash: '',
        updatedAt: nowIso(),
      });
    }
    for (const def of DEFAULT_INTEGRATIONS) {
      if (!(await this.adapter.get(STORES.INTEGRATIONS, def.id))) {
        await this.adapter.put(STORES.INTEGRATIONS, { ...def, updatedAt: nowIso() });
      }
    }
  }

  _emit(store, action, record = null) {
    eventBus.emit('data:changed', { store, action, record });
  }

  async logActivity({ entityType, entityId = null, clientId = null, action, description }) {
    const entry = {
      id: generateId(),
      entityType,
      entityId,
      clientId,
      action,
      description,
      createdAt: nowIso(),
    };
    await this.adapter.put(STORES.ACTIVITIES, entry);
    return entry;
  }

  // Generic read helpers
  get(store, id) { return this.adapter.get(store, id); }
  getAll(store) { return this.adapter.getAll(store); }
  queryByIndex(store, indexName, value) { return this.adapter.queryByIndex(store, indexName, value); }
  getStats() { return this.adapter.getStats(); }

  // Settings
  async getSetting(key) {
    return this.adapter.get(STORES.SETTINGS, key);
  }

  async saveSetting(key, data) {
    const existing = (await this.adapter.get(STORES.SETTINGS, key)) || { id: key };
    const updated = { ...existing, ...data, id: key, updatedAt: nowIso() };
    await this.adapter.put(STORES.SETTINGS, updated);
    await this.logActivity({
      entityType: 'settings',
      entityId: key,
      action: 'updated',
      description: `Updated setting: ${key.replace(/_/g, ' ')}`,
    });
    this._emit(STORES.SETTINGS, 'updated', updated);
    return updated;
  }

  // Integrations (no secrets allowed)
  async saveIntegration(id, patch) {
    const existing = await this.adapter.get(STORES.INTEGRATIONS, id);
    if (!existing) throw new AppError(`Integration not found: ${id}`);
    const proxyEndpoint = patch.proxyEndpoint !== undefined
      ? String(patch.proxyEndpoint).trim()
      : existing.proxyEndpoint;
    const updated = {
      ...existing,
      enabled: Boolean(patch.enabled ?? existing.enabled),
      proxyEndpoint,
      configStatus: proxyEndpoint ? 'configured' : 'unconfigured',
      connectionStatus: patch.connectionStatus ?? (proxyEndpoint ? existing.connectionStatus : 'disconnected'),
      lastCheckedAt: patch.lastCheckedAt ?? existing.lastCheckedAt,
      lastError: patch.lastError !== undefined ? patch.lastError : existing.lastError,
      updatedAt: nowIso(),
    };
    await this.adapter.put(STORES.INTEGRATIONS, updated);
    await this.logActivity({
      entityType: 'integration',
      entityId: id,
      action: 'updated',
      description: `Updated integration: ${updated.name} (${updated.enabled ? 'enabled' : 'disabled'})`,
    });
    this._emit(STORES.INTEGRATIONS, 'updated', updated);
    return updated;
  }

  // Clients
  async _nextClientCode() {
    const clients = await this.getAll(STORES.CLIENTS);
    let maxNum = 0;
    for (const c of clients) {
      const m = /^CL-(\d+)$/.exec(c.clientCode || '');
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    return `CL-${String(maxNum + 1).padStart(4, '0')}`;
  }

  async saveClient(input, existingId = null) {
    const isNew = !existingId;
    const existing = existingId ? await this.get(STORES.CLIENTS, existingId) : null;
    if (existingId && !existing) throw new AppError('Client record not found.');

    const normalized = {
      ...(existing || {}),
      id: existing ? existing.id : generateId(),
      clientCode: (input.clientCode || existing?.clientCode || await this._nextClientCode()).trim(),
      name: String(input.name || '').trim(),
      type: input.type || 'individual',
      status: input.status || 'active',
      pan: normalizePAN(input.pan),
      gstin: normalizeGSTIN(input.gstin),
      tan: normalizeTAN(input.tan),
      cinLlpin: String(input.cinLlpin || '').trim().toUpperCase(),
      mobile: String(input.mobile || '').trim(),
      email: String(input.email || '').trim(),
      address: String(input.address || '').trim(),
      assignedStaffId: input.assignedStaffId || null,
      services: Array.isArray(input.services) ? input.services : [],
      notes: String(input.notes || '').trim(),
      sourceLeadId: input.sourceLeadId !== undefined ? input.sourceLeadId : (existing?.sourceLeadId || null),
      createdAt: existing ? existing.createdAt : nowIso(),
      updatedAt: nowIso(),
    };
    validateClient(normalized);

    await this.adapter.put(STORES.CLIENTS, normalized);
    await this.logActivity({
      entityType: 'client',
      entityId: normalized.id,
      clientId: normalized.id,
      action: isNew ? 'created' : 'updated',
      description: `${isNew ? 'Created' : 'Updated'} client ${normalized.name} (${normalized.clientCode})`,
    });
    this._emit(STORES.CLIENTS, isNew ? 'created' : 'updated', normalized);
    return normalized;
  }

  async deleteClient(id) {
    const client = await this.get(STORES.CLIENTS, id);
    if (!client) return;
    await this.adapter.delete(STORES.CLIENTS, id);
    await this.logActivity({
      entityType: 'client',
      entityId: id,
      clientId: id,
      action: 'deleted',
      description: `Deleted client ${client.name} (${client.clientCode})`,
    });
    this._emit(STORES.CLIENTS, 'deleted', client);
  }

  // Leads
  async saveLead(input, existingId = null) {
    const isNew = !existingId;
    const existing = existingId ? await this.get(STORES.LEADS, existingId) : null;
    if (existingId && !existing) throw new AppError('Lead record not found.');

    const record = {
      ...(existing || {}),
      id: existing ? existing.id : generateId(),
      name: String(input.name || '').trim(),
      mobile: String(input.mobile || '').trim(),
      email: String(input.email || '').trim(),
      service: String(input.service || '').trim(),
      source: input.source || 'referral',
      assignedStaffId: input.assignedStaffId || null,
      followUpDate: input.followUpDate || null,
      expectedFee: Number(input.expectedFee) || 0,
      status: input.status || 'new',
      notes: String(input.notes || '').trim(),
      convertedClientId: existing?.convertedClientId || null,
      convertedAt: existing?.convertedAt || null,
      createdAt: existing ? existing.createdAt : nowIso(),
      updatedAt: nowIso(),
    };
    validateLead(record);

    await this.adapter.put(STORES.LEADS, record);
    await this.logActivity({
      entityType: 'lead',
      entityId: record.id,
      clientId: record.convertedClientId,
      action: isNew ? 'created' : 'updated',
      description: `${isNew ? 'Created' : 'Updated'} lead ${record.name}`,
    });
    this._emit(STORES.LEADS, isNew ? 'created' : 'updated', record);
    return record;
  }

  async convertLeadToClient(leadId, extraClientData = {}) {
    const lead = await this.get(STORES.LEADS, leadId);
    if (!lead) throw new AppError('Lead not found.');
    if (lead.convertedClientId) {
      throw new AppError('This lead has already been converted to a client.');
    }

    const client = await this.saveClient({
      name: extraClientData.name || lead.name,
      type: extraClientData.type || 'individual',
      status: 'active',
      pan: extraClientData.pan || '',
      gstin: extraClientData.gstin || '',
      tan: extraClientData.tan || '',
      cinLlpin: extraClientData.cinLlpin || '',
      mobile: extraClientData.mobile || lead.mobile,
      email: extraClientData.email || lead.email,
      address: extraClientData.address || '',
      assignedStaffId: extraClientData.assignedStaffId || lead.assignedStaffId || null,
      services: lead.service ? [lead.service] : [],
      notes: [lead.notes, extraClientData.notes].filter(Boolean).join('\n'),
      sourceLeadId: lead.id,
    });

    const updatedLead = {
      ...lead,
      status: 'converted',
      convertedClientId: client.id,
      convertedAt: nowIso(),
      updatedAt: nowIso(),
    };
    await this.adapter.put(STORES.LEADS, updatedLead);
    await this.logActivity({
      entityType: 'lead',
      entityId: lead.id,
      clientId: client.id,
      action: 'converted',
      description: `Converted lead ${lead.name} into client ${client.clientCode}`,
    });
    this._emit(STORES.LEADS, 'converted', updatedLead);
    return { lead: updatedLead, client };
  }

  async deleteLead(id) {
    const lead = await this.get(STORES.LEADS, id);
    if (!lead) return;
    await this.adapter.delete(STORES.LEADS, id);
    await this.logActivity({
      entityType: 'lead',
      entityId: id,
      action: 'deleted',
      description: `Deleted lead ${lead.name}`,
    });
    this._emit(STORES.LEADS, 'deleted', lead);
  }

  // Employees
  async _nextEmployeeCode() {
    const list = await this.getAll(STORES.EMPLOYEES);
    let maxNum = 0;
    for (const e of list) {
      const m = /^EMP-(\d+)$/.exec(e.employeeCode || '');
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    return `EMP-${String(maxNum + 1).padStart(3, '0')}`;
  }

  async saveEmployee(input, existingId = null) {
    const isNew = !existingId;
    const existing = existingId ? await this.get(STORES.EMPLOYEES, existingId) : null;
    if (existingId && !existing) throw new AppError('Employee not found.');

    const record = {
      ...(existing || {}),
      id: existing ? existing.id : generateId(),
      employeeCode: (input.employeeCode || existing?.employeeCode || await this._nextEmployeeCode()).trim(),
      name: String(input.name || '').trim(),
      role: String(input.role || 'Staff').trim(),
      department: String(input.department || '').trim(),
      mobile: String(input.mobile || '').trim(),
      email: String(input.email || '').trim(),
      status: input.status || 'active',
      notes: String(input.notes || '').trim(),
      createdAt: existing ? existing.createdAt : nowIso(),
      updatedAt: nowIso(),
    };
    validateEmployee(record);

    await this.adapter.put(STORES.EMPLOYEES, record);
    await this.logActivity({
      entityType: 'employee',
      entityId: record.id,
      action: isNew ? 'created' : 'updated',
      description: `${isNew ? 'Added' : 'Updated'} employee ${record.name} (${record.role})`,
    });
    this._emit(STORES.EMPLOYEES, isNew ? 'created' : 'updated', record);
    return record;
  }

  async deleteEmployee(id) {
    const emp = await this.get(STORES.EMPLOYEES, id);
    if (!emp) return;
    await this.adapter.delete(STORES.EMPLOYEES, id);
    await this.logActivity({
      entityType: 'employee',
      entityId: id,
      action: 'deleted',
      description: `Removed employee ${emp.name}`,
    });
    this._emit(STORES.EMPLOYEES, 'deleted', emp);
  }

  // Compliance
  async saveCompliance(input, existingId = null) {
    const isNew = !existingId;
    const existing = existingId ? await this.get(STORES.COMPLIANCE, existingId) : null;
    if (existingId && !existing) throw new AppError('Compliance record not found.');

    const record = {
      ...(existing || {}),
      id: existing ? existing.id : generateId(),
      clientId: input.clientId || '',
      category: input.category || 'GST',
      formOrTitle: String(input.formOrTitle || '').trim(),
      period: String(input.period || '').trim(),
      financialYear: String(input.financialYear || getIndianFinancialYear()).trim(),
      assessmentYear: String(input.assessmentYear || '').trim(),
      dueDate: input.dueDate || null,
      assignedEmployeeId: input.assignedEmployeeId || null,
      requiredDocuments: Array.isArray(input.requiredDocuments)
        ? input.requiredDocuments.filter(Boolean)
        : String(input.requiredDocuments || '').split(',').map((s) => s.trim()).filter(Boolean),
      status: input.status || 'pending',
      filingAcknowledgement: String(input.filingAcknowledgement || '').trim(),
      filedDate: input.filedDate || null,
      notes: String(input.notes || '').trim(),
      createdAt: existing ? existing.createdAt : nowIso(),
      updatedAt: nowIso(),
    };
    validateCompliance(record);

    await this.adapter.put(STORES.COMPLIANCE, record);
    const statusChanged = existing && existing.status !== record.status;
    await this.logActivity({
      entityType: 'compliance',
      entityId: record.id,
      clientId: record.clientId,
      action: isNew ? 'created' : (statusChanged ? 'status_changed' : 'updated'),
      description: `${isNew ? 'Created' : (statusChanged ? `Status changed to ${record.status} for` : 'Updated')} ${record.category} — ${record.formOrTitle}`,
    });
    this._emit(STORES.COMPLIANCE, isNew ? 'created' : 'updated', record);
    return record;
  }

  async deleteCompliance(id) {
    const rec = await this.get(STORES.COMPLIANCE, id);
    if (!rec) return;
    await this.adapter.delete(STORES.COMPLIANCE, id);
    await this.logActivity({
      entityType: 'compliance',
      entityId: id,
      clientId: rec.clientId,
      action: 'deleted',
      description: `Deleted ${rec.category} — ${rec.formOrTitle}`,
    });
    this._emit(STORES.COMPLIANCE, 'deleted', rec);
  }

  // Documents
  async saveDocument(input, existingId = null) {
    const isNew = !existingId;
    const existing = existingId ? await this.get(STORES.DOCUMENTS, existingId) : null;
    if (existingId && !existing) throw new AppError('Document not found.');

    const limits = await this.getSetting('storage_limits');
    const maxBytes = ((limits?.maxFileSizeMB || 5) * 1024 * 1024);

    if (input.blob && input.sizeBytes > maxBytes) {
      throw new ValidationError(
        `File exceeds maximum allowed size (${limits?.maxFileSizeMB || 5} MB).`,
        { file: `Max file size is ${limits?.maxFileSizeMB || 5} MB.` }
      );
    }

    if (!input.clientId && !existing?.clientId) {
      throw new ValidationError('Select a client.', { clientId: 'Select a client.' });
    }
    const fileName = String(input.fileName || existing?.fileName || '').trim();
    if (!fileName) {
      throw new ValidationError('File name is required.', { file: 'Attach a file.' });
    }
    const verificationStatus = input.verificationStatus || existing?.verificationStatus || 'pending';
    const rejectionReason = String(input.rejectionReason ?? existing?.rejectionReason ?? '').trim();
    if (verificationStatus === 'rejected' && !rejectionReason) {
      throw new ValidationError('Rejection reason is required.', { rejectionReason: 'Provide a reason for rejection.' });
    }

    const record = {
      ...(existing || {}),
      id: existing ? existing.id : generateId(),
      clientId: input.clientId || existing.clientId,
      complianceId: input.complianceId !== undefined ? (input.complianceId || null) : (existing?.complianceId || null),
      category: String(input.category || existing?.category || 'Other'),
      fileName,
      mimeType: input.mimeType ?? existing?.mimeType ?? 'application/octet-stream',
      sizeBytes: Number(input.sizeBytes ?? existing?.sizeBytes ?? 0),
      blob: input.blob !== undefined ? input.blob : (existing?.blob ?? null),
      verificationStatus,
      rejectionReason: verificationStatus === 'rejected' ? rejectionReason : '',
      notes: String(input.notes ?? existing?.notes ?? '').trim(),
      uploadedBy: String(input.uploadedBy ?? existing?.uploadedBy ?? '').trim(),
      createdAt: existing ? existing.createdAt : nowIso(),
      updatedAt: nowIso(),
    };

    await this.adapter.put(STORES.DOCUMENTS, record);
    const action = isNew
      ? 'created'
      : (existing.verificationStatus !== record.verificationStatus
        ? (record.verificationStatus === 'verified' ? 'verified' : record.verificationStatus === 'rejected' ? 'rejected' : 'status_changed')
        : 'updated');
    await this.logActivity({
      entityType: 'document',
      entityId: record.id,
      clientId: record.clientId,
      action,
      description: `${action === 'verified' ? 'Verified' : action === 'rejected' ? 'Rejected' : isNew ? 'Uploaded' : 'Updated'} document ${record.fileName}`,
    });
    this._emit(STORES.DOCUMENTS, action, record);
    return record;
  }

  async deleteDocument(id) {
    const doc = await this.get(STORES.DOCUMENTS, id);
    if (!doc) return;
    await this.adapter.delete(STORES.DOCUMENTS, id);
    await this.logActivity({
      entityType: 'document',
      entityId: id,
      clientId: doc.clientId,
      action: 'deleted',
      description: `Deleted document ${doc.fileName}`,
    });
    this._emit(STORES.DOCUMENTS, 'deleted', doc);
  }

  // Tasks & Reminders
  async saveTask(input, existingId = null) {
    const isNew = !existingId;
    const existing = existingId ? await this.get(STORES.TASKS, existingId) : null;
    if (existingId && !existing) throw new AppError('Task not found.');

    const status = input.status || existing?.status || 'todo';
    const record = {
      ...(existing || {}),
      id: existing ? existing.id : generateId(),
      kind: input.kind || existing?.kind || 'task',
      title: input.title !== undefined ? String(input.title).trim() : (existing?.title || ''),
      clientId: input.clientId !== undefined ? (input.clientId || null) : (existing?.clientId || null),
      complianceId: input.complianceId !== undefined ? (input.complianceId || null) : (existing?.complianceId || null),
      assignedEmployeeId: input.assignedEmployeeId !== undefined ? (input.assignedEmployeeId || null) : (existing?.assignedEmployeeId || null),
      reviewerId: input.reviewerId !== undefined ? (input.reviewerId || null) : (existing?.reviewerId || null),
      priority: input.priority || existing?.priority || 'medium',
      dueDate: input.dueDate !== undefined ? (input.dueDate || null) : (existing?.dueDate || null),
      description: String(input.description ?? existing?.description ?? '').trim(),
      status,
      completedAt: status === 'completed' ? (existing?.completedAt || nowIso()) : null,
      createdAt: existing ? existing.createdAt : nowIso(),
      updatedAt: nowIso(),
    };
    validateTask(record);

    await this.adapter.put(STORES.TASKS, record);
    const statusChanged = existing && existing.status !== record.status;
    await this.logActivity({
      entityType: 'task',
      entityId: record.id,
      clientId: record.clientId,
      action: isNew ? 'created' : (statusChanged ? 'status_changed' : 'updated'),
      description: `${isNew ? 'Created' : (statusChanged ? `Moved to ${record.status}:` : 'Updated')} ${record.kind === 'reminder' ? 'reminder' : 'task'} "${record.title}"`,
    });
    this._emit(STORES.TASKS, isNew ? 'created' : 'updated', record);
    return record;
  }

  async deleteTask(id) {
    const task = await this.get(STORES.TASKS, id);
    if (!task) return;
    await this.adapter.delete(STORES.TASKS, id);
    await this.logActivity({
      entityType: 'task',
      entityId: id,
      clientId: task.clientId,
      action: 'deleted',
      description: `Deleted task "${task.title}"`,
    });
    this._emit(STORES.TASKS, 'deleted', task);
  }

  // Invoices & Payments
  async peekNextInvoiceNumber() {
    const fy = await this.getSetting('financial_year');
    const prefix = fy?.invoicePrefix ?? 'INV/';
    const seq = fy?.invoiceNextSeq ?? 1;
    const pad = fy?.invoicePadding ?? 4;
    return `${prefix}${String(seq).padStart(pad, '0')}`;
  }

  async _bumpInvoiceSeq() {
    const fy = await this.getSetting('financial_year');
    await this.adapter.put(STORES.SETTINGS, {
      ...fy,
      invoiceNextSeq: (fy?.invoiceNextSeq || 1) + 1,
      updatedAt: nowIso(),
    });
  }

  async peekNextReceiptNumber() {
    const fy = await this.getSetting('financial_year');
    const prefix = fy?.receiptPrefix ?? 'RCP/';
    const seq = fy?.receiptNextSeq ?? 1;
    return `${prefix}${String(seq).padStart(4, '0')}`;
  }

  async _bumpReceiptSeq() {
    const fy = await this.getSetting('financial_year');
    await this.adapter.put(STORES.SETTINGS, {
      ...fy,
      receiptNextSeq: (fy?.receiptNextSeq || 1) + 1,
      updatedAt: nowIso(),
    });
  }

  async saveInvoice(input, existingId = null) {
    const isNew = !existingId;
    const existing = existingId ? await this.get(STORES.INVOICES, existingId) : null;
    if (existingId && !existing) throw new AppError('Invoice not found.');

    const lineItems = (input.lineItems || []).map((li) => {
      const qty = Number(li.quantity) || 0;
      const rate = Number(li.rate) || 0;
      return {
        description: String(li.description || '').trim(),
        sacCode: String(li.sacCode || '').trim(),
        quantity: qty,
        rate,
        amount: round2(qty * rate),
      };
    });

    const subtotal = round2(lineItems.reduce((s, li) => s + li.amount, 0));
    const discountAmount = round2(Number(input.discountAmount) || 0);
    const taxable = Math.max(0, round2(subtotal - discountAmount));
    const taxRate = Number(input.taxRate) || 0;
    const taxAmount = round2((taxable * taxRate) / 100);
    const totalAmount = round2(taxable + taxAmount);

    const invoicePayments = existing ? await this.queryByIndex(STORES.PAYMENTS, 'by_invoiceId', existing.id) : [];
    const paidAmount = round2(invoicePayments.reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const balanceAmount = round2(Math.max(0, totalAmount - paidAmount));

    let status = input.status || existing?.status || 'draft';
    if (status !== 'cancelled') {
      if (paidAmount >= totalAmount && totalAmount > 0) status = 'paid';
      else if (paidAmount > 0) status = 'partial';
    }

    const record = {
      ...(existing || {}),
      id: existing ? existing.id : generateId(),
      invoiceNumber: String(input.invoiceNumber || existing?.invoiceNumber || await this.peekNextInvoiceNumber()).trim(),
      clientId: input.clientId || '',
      issueDate: input.issueDate || todayIST(),
      dueDate: input.dueDate || null,
      lineItems,
      subtotal,
      discountAmount,
      taxRate,
      taxAmount,
      totalAmount,
      paidAmount,
      balanceAmount,
      status,
      notes: String(input.notes || '').trim(),
      createdAt: existing ? existing.createdAt : nowIso(),
      updatedAt: nowIso(),
    };
    validateInvoice(record);

    await this.adapter.put(STORES.INVOICES, record);
    if (isNew && !input.customNumber) {
      await this._bumpInvoiceSeq();
    }
    await this.logActivity({
      entityType: 'invoice',
      entityId: record.id,
      clientId: record.clientId,
      action: isNew ? 'created' : 'updated',
      description: `${isNew ? 'Created' : 'Updated'} invoice ${record.invoiceNumber}`,
    });
    this._emit(STORES.INVOICES, isNew ? 'created' : 'updated', record);
    return record;
  }

  async recalculateInvoice(invoiceId) {
    const invoice = await this.get(STORES.INVOICES, invoiceId);
    if (!invoice) return null;
    const payments = await this.queryByIndex(STORES.PAYMENTS, 'by_invoiceId', invoiceId);
    const paidAmount = round2(payments.reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const balanceAmount = round2(Math.max(0, invoice.totalAmount - paidAmount));
    let status = invoice.status;
    if (status !== 'cancelled') {
      if (paidAmount >= invoice.totalAmount && invoice.totalAmount > 0) status = 'paid';
      else if (paidAmount > 0) status = 'partial';
      else if (status === 'paid' || status === 'partial') status = 'sent';
    }
    const updated = { ...invoice, paidAmount, balanceAmount, status, updatedAt: nowIso() };
    await this.adapter.put(STORES.INVOICES, updated);
    this._emit(STORES.INVOICES, 'updated', updated);
    return updated;
  }

  async deleteInvoice(id) {
    const inv = await this.get(STORES.INVOICES, id);
    if (!inv) return;
    const payments = await this.queryByIndex(STORES.PAYMENTS, 'by_invoiceId', id);
    for (const p of payments) {
      await this.adapter.delete(STORES.PAYMENTS, p.id);
    }
    await this.adapter.delete(STORES.INVOICES, id);
    await this.logActivity({
      entityType: 'invoice',
      entityId: id,
      clientId: inv.clientId,
      action: 'deleted',
      description: `Deleted invoice ${inv.invoiceNumber}`,
    });
    this._emit(STORES.INVOICES, 'deleted', inv);
  }

  async recordPayment(input) {
    const invoice = await this.get(STORES.INVOICES, input.invoiceId);
    if (!invoice) throw new AppError('Invoice not found.');
    if (invoice.status === 'cancelled') throw new AppError('Cannot record payment against a cancelled invoice.');

    validatePayment(input, invoice.balanceAmount);

    const record = {
      id: generateId(),
      receiptNumber: String(input.receiptNumber || await this.peekNextReceiptNumber()).trim(),
      invoiceId: invoice.id,
      clientId: invoice.clientId,
      amount: round2(Number(input.amount)),
      paymentDate: input.paymentDate || todayIST(),
      mode: input.mode || 'upi',
      referenceNo: String(input.referenceNo || '').trim(),
      notes: String(input.notes || '').trim(),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };

    await this.adapter.put(STORES.PAYMENTS, record);
    await this._bumpReceiptSeq();
    const updatedInvoice = await this.recalculateInvoice(invoice.id);

    await this.logActivity({
      entityType: 'payment',
      entityId: record.id,
      clientId: record.clientId,
      action: 'payment_recorded',
      description: `Recorded payment ${record.receiptNumber} (${record.mode}) for ${invoice.invoiceNumber}`,
    });
    this._emit(STORES.PAYMENTS, 'created', record);
    return { payment: record, invoice: updatedInvoice };
  }

  async deletePayment(id) {
    const p = await this.get(STORES.PAYMENTS, id);
    if (!p) return;
    await this.adapter.delete(STORES.PAYMENTS, id);
    await this.recalculateInvoice(p.invoiceId);
    await this.logActivity({
      entityType: 'payment',
      entityId: id,
      clientId: p.clientId,
      action: 'deleted',
      description: `Deleted payment receipt ${p.receiptNumber}`,
    });
    this._emit(STORES.PAYMENTS, 'deleted', p);
  }

  // Communications
  async saveCommunication(input, existingId = null) {
    const isNew = !existingId;
    const existing = existingId ? await this.get(STORES.COMMUNICATIONS, existingId) : null;
    const record = {
      ...(existing || {}),
      id: existing ? existing.id : generateId(),
      clientId: input.clientId || null,
      leadId: input.leadId || null,
      channel: input.channel || 'call',
      direction: input.direction || 'outbound',
      date: input.date || nowIso(),
      subject: String(input.subject || '').trim(),
      summary: String(input.summary || '').trim(),
      followUpDate: input.followUpDate || null,
      staffId: input.staffId || null,
      createdAt: existing ? existing.createdAt : nowIso(),
      updatedAt: nowIso(),
    };
    validateCommunication(record);

    await this.adapter.put(STORES.COMMUNICATIONS, record);
    await this.logActivity({
      entityType: 'communication',
      entityId: record.id,
      clientId: record.clientId,
      action: isNew ? 'created' : 'updated',
      description: `Logged ${record.channel} entry${record.subject ? `: ${record.subject}` : ''}`,
    });
    this._emit(STORES.COMMUNICATIONS, isNew ? 'created' : 'updated', record);
    return record;
  }

  async deleteCommunication(id) {
    const rec = await this.get(STORES.COMMUNICATIONS, id);
    if (!rec) return;
    await this.adapter.delete(STORES.COMMUNICATIONS, id);
    this._emit(STORES.COMMUNICATIONS, 'deleted', rec);
  }

  // Backup & Restore
  async buildBackupPayload({ includeDocumentBlobs = false } = {}) {
    const raw = await this.adapter.exportAll();
    const stores = {};
    for (const storeName of STORE_LIST) {
      if (storeName === STORES.DOCUMENTS) {
        stores[storeName] = [];
        for (const doc of raw[storeName]) {
          if (includeDocumentBlobs && doc.blob instanceof Blob) {
            const base64 = await blobToDataUrl(doc.blob);
            stores[storeName].push({ ...doc, blob: null, blobDataUrl: base64 });
          } else {
            stores[storeName].push({ ...doc, blob: null, blobDataUrl: null });
          }
        }
      } else {
        stores[storeName] = raw[storeName];
      }
    }
    return {
      schemaVersion: 1,
      app: APP_NAME,
      exportedAt: nowIso(),
      includesDocumentBlobs: includeDocumentBlobs,
      stores,
    };
  }

  validateBackupPayload(payload) {
    if (!payload || typeof payload !== 'object') {
      throw new ValidationError('Invalid backup file format.');
    }
    if (payload.app !== APP_NAME) {
      throw new ValidationError('Backup file does not belong to G_CA_ERP.');
    }
    if (payload.schemaVersion !== 1) {
      throw new ValidationError(`Unsupported backup schema version: ${payload.schemaVersion}.`);
    }
    if (!payload.stores || typeof payload.stores !== 'object') {
      throw new ValidationError('Backup file is missing store data.');
    }
    for (const storeName of STORE_LIST) {
      if (payload.stores[storeName] !== undefined && !Array.isArray(payload.stores[storeName])) {
        throw new ValidationError(`Store "${storeName}" in backup must be an array.`);
      }
    }
    return true;
  }

  async restoreBackup(payload, mode = 'replace') {
    this.validateBackupPayload(payload);
    const prepared = {};
    let duplicatesSkipped = 0;

    for (const storeName of STORE_LIST) {
      const incoming = payload.stores[storeName] || [];
      let existingIds = new Set();
      if (mode === 'merge') {
        const existing = await this.getAll(storeName);
        existingIds = new Set(existing.map((r) => r.id));
      }
      prepared[storeName] = [];
      for (const item of incoming) {
        if (!item || !item.id) continue;
        if (mode === 'merge' && existingIds.has(item.id)) {
          duplicatesSkipped++;
          continue;
        }
        if (storeName === STORES.DOCUMENTS && item.blobDataUrl) {
          const blob = dataUrlToBlob(item.blobDataUrl);
          const { blobDataUrl, ...rest } = item;
          prepared[storeName].push({ ...rest, blob });
        } else {
          const { blobDataUrl, ...rest } = item;
          prepared[storeName].push(rest);
        }
      }
    }

    await this.adapter.importAll(prepared, mode);
    await this._ensureConfigKeys();
    await this.logActivity({
      entityType: 'backup',
      action: 'restored',
      description: `Restored backup (${mode} mode${duplicatesSkipped ? `, ${duplicatesSkipped} duplicates skipped` : ''})`,
    });
    this._emit('all', 'restored', null);
    return { mode, duplicatesSkipped };
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl) {
  const [header, base64] = String(dataUrl).split(',');
  const mimeMatch = /data:(.*?);base64/.exec(header || '');
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(base64 || '');
  const arr = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) arr[i] = binary.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export const dataService = new DataService();
