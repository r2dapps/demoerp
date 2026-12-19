export const APP_NAME = 'G_CA_ERP';
export const DB_NAME = 'g_ca_erp_db';
export const DB_VERSION = 1;
export const LOCALE = 'en-IN';
export const TIMEZONE = 'Asia/Kolkata';
export const CURRENCY = 'INR';

export const STORES = Object.freeze({
  SETTINGS: 'settings',
  CLIENTS: 'clients',
  LEADS: 'leads',
  EMPLOYEES: 'employees',
  COMPLIANCE: 'compliance',
  DOCUMENTS: 'documents',
  TASKS: 'tasks',
  INVOICES: 'invoices',
  PAYMENTS: 'payments',
  COMMUNICATIONS: 'communications',
  ACTIVITIES: 'activities',
  INTEGRATIONS: 'integrations',
});

export const STORE_LIST = Object.freeze(Object.values(STORES));

export const CLIENT_TYPES = Object.freeze([
  { value: 'individual', label: 'Individual' },
  { value: 'proprietorship', label: 'Proprietorship' },
  { value: 'partnership', label: 'Partnership' },
  { value: 'llp', label: 'LLP' },
  { value: 'pvt_ltd', label: 'Pvt Ltd' },
  { value: 'pub_ltd', label: 'Public Ltd' },
  { value: 'trust', label: 'Trust / NGO' },
  { value: 'huf', label: 'HUF' },
  { value: 'other', label: 'Other' },
]);

export const CLIENT_STATUSES = Object.freeze([
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'archived', label: 'Archived' },
]);

export const LEAD_STATUSES = Object.freeze([
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'proposal', label: 'Proposal' },
  { value: 'converted', label: 'Converted' },
  { value: 'lost', label: 'Lost' },
]);

export const LEAD_SOURCES = Object.freeze([
  { value: 'referral', label: 'Referral' },
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'website', label: 'Website' },
  { value: 'call', label: 'Phone Call' },
  { value: 'other', label: 'Other' },
]);

export const COMPLIANCE_CATEGORIES = Object.freeze([
  { value: 'GST', label: 'GST' },
  { value: 'ITR', label: 'ITR' },
  { value: 'TDS', label: 'TDS' },
  { value: 'ROC_MCA', label: 'ROC / MCA' },
]);

export const COMPLIANCE_STATUSES = Object.freeze([
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'waiting_client', label: 'Waiting Client' },
  { value: 'filed', label: 'Filed' },
  { value: 'completed', label: 'Completed' },
  { value: 'not_applicable', label: 'N/A' },
]);

export const CLOSED_COMPLIANCE_STATUSES = Object.freeze(['filed', 'completed', 'not_applicable']);

export const DOC_VERIFICATION_STATUSES = Object.freeze([
  { value: 'pending', label: 'Pending' },
  { value: 'verified', label: 'Verified' },
  { value: 'rejected', label: 'Rejected' },
]);

export const TASK_PRIORITIES = Object.freeze([
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
]);

export const TASK_STATUSES = Object.freeze([
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'review', label: 'In Review' },
  { value: 'completed', label: 'Completed' },
]);

export const EMPLOYEE_ROLES = Object.freeze([
  'Partner',
  'Manager',
  'Senior Associate',
  'Article Assistant',
  'Accounts Staff',
  'Admin Staff',
]);

export const INVOICE_STATUSES = Object.freeze([
  { value: 'draft', label: 'Draft' },
  { value: 'sent', label: 'Sent' },
  { value: 'partial', label: 'Partial' },
  { value: 'paid', label: 'Paid' },
  { value: 'cancelled', label: 'Cancelled' },
]);

export const PAYMENT_MODES = Object.freeze([
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer (NEFT/RTGS/IMPS)' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'cash', label: 'Cash' },
]);

export const COMM_CHANNELS = Object.freeze([
  { value: 'call', label: 'Call' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'email', label: 'Email' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'follow_up', label: 'Follow-up' },
]);

export const INDIAN_STATES = Object.freeze([
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
  'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
  'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
]);

export const DEFAULT_DOCUMENT_CATEGORIES = Object.freeze([
  'KYC & Identity',
  'GST Returns & Invoices',
  'Income Tax & Form 16',
  'TDS & Challans',
  'ROC / MCA Filings',
  'Financial Statements',
  'Bank Statements',
  'Agreements & Deeds',
  'Other',
]);

export const DEFAULT_INTEGRATIONS = Object.freeze([
  {
    id: 'whatsapp',
    name: 'WhatsApp Business API',
    description: 'Outbound alerts and client follow-up messaging via secure backend proxy.',
    requiresBackend: true,
    enabled: false,
    configStatus: 'unconfigured',
    connectionStatus: 'disconnected',
    proxyEndpoint: '',
    lastCheckedAt: null,
    lastError: '',
  },
  {
    id: 'email',
    name: 'Email API (SMTP / Provider)',
    description: 'Invoice delivery and deadline reminders via backend mail service.',
    requiresBackend: true,
    enabled: false,
    configStatus: 'unconfigured',
    connectionStatus: 'disconnected',
    proxyEndpoint: '',
    lastCheckedAt: null,
    lastError: '',
  },
  {
    id: 'ai',
    name: 'AI Assistant API',
    description: 'Document summarization and drafting via backend proxy.',
    requiresBackend: true,
    enabled: false,
    configStatus: 'unconfigured',
    connectionStatus: 'disconnected',
    proxyEndpoint: '',
    lastCheckedAt: null,
    lastError: '',
  },
  {
    id: 'ocr',
    name: 'OCR Extraction API',
    description: 'Structured text extraction from uploaded bills and notices via backend proxy.',
    requiresBackend: true,
    enabled: false,
    configStatus: 'unconfigured',
    connectionStatus: 'disconnected',
    proxyEndpoint: '',
    lastCheckedAt: null,
    lastError: '',
  },
  {
    id: 'payments',
    name: 'Payment Gateway',
    description: 'Online invoice payment links and reconciliation webhooks via backend proxy.',
    requiresBackend: true,
    enabled: false,
    configStatus: 'unconfigured',
    connectionStatus: 'disconnected',
    proxyEndpoint: '',
    lastCheckedAt: null,
    lastError: '',
  },
  {
    id: 'n8n',
    name: 'n8n Webhooks',
    description: 'Workflow automation triggers forwarded to a user-hosted n8n instance.',
    requiresBackend: true,
    enabled: false,
    configStatus: 'unconfigured',
    connectionStatus: 'disconnected',
    proxyEndpoint: '',
    lastCheckedAt: null,
    lastError: '',
  },
]);
