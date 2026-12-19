/**
 * Entity definitions: status vocabularies and field definitions.
 * Field definitions drive form rendering (ui/form.js), validation (core/validate.js) and CSV import.
 * `options` may be an array or a function (ctx, values) => array, where ctx comes from services/lookups.js.
 */

import { fyList, ayFromFy } from '../core/utils.js';

export const CLIENT_STATUS = ['Active', 'Inactive'];
export const LEAD_STATUS = ['New', 'Contacted', 'Proposal Sent', 'Negotiation', 'Won', 'Lost', 'Converted'];
export const LEAD_OPEN = ['New', 'Contacted', 'Proposal Sent', 'Negotiation'];
export const EMPLOYEE_STATUS = ['Active', 'Inactive'];
export const COMPLIANCE_CATEGORIES = [
  { value: 'GST', label: 'GST' },
  { value: 'ITR', label: 'Income Tax' },
  { value: 'TDS', label: 'TDS' },
  { value: 'ROC', label: 'ROC / MCA' },
];
export const COMPLIANCE_STATUS = ['Not Started', 'Awaiting Documents', 'In Progress', 'Under Review', 'Filed', 'Completed', 'Not Applicable'];
export const COMPLIANCE_DONE = ['Filed', 'Completed', 'Not Applicable'];
export const DOCUMENT_STATUS = ['Pending', 'Verified', 'Rejected'];
export const TASK_STATUS = ['To Do', 'In Progress', 'Under Review', 'Blocked', 'Done'];
export const TASK_PRIORITY = ['Low', 'Medium', 'High', 'Urgent'];
export const INVOICE_STATUS = ['Draft', 'Unpaid', 'Partially Paid', 'Paid', 'Cancelled'];
export const PAYMENT_MODES = ['UPI', 'Cash', 'Bank Transfer', 'Cheque'];
export const COMM_TYPES = ['Call', 'Meeting', 'Email', 'WhatsApp', 'Follow-up', 'Letter', 'Other'];
export const COMM_DIRECTIONS = ['Outgoing', 'Incoming', 'Internal'];
export const TEMPLATE_CHANNELS = ['Email', 'WhatsApp', 'SMS', 'Letter'];
export const GST_RATES = [0, 5, 12, 18, 28];
export const TAX_MODES = [
  { value: 'intra', label: 'CGST + SGST (same state)' },
  { value: 'inter', label: 'IGST (other state)' },
  { value: 'none', label: 'No GST' },
];

export const INDIAN_STATES = [
  ['01', 'Jammu and Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'],
  ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'],
  ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'],
  ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'],
  ['24', 'Gujarat'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['27', 'Maharashtra'], ['29', 'Karnataka'],
  ['30', 'Goa'], ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'],
  ['35', 'Andaman and Nicobar Islands'], ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'], ['97', 'Other Territory'],
];
export const STATE_OPTIONS = INDIAN_STATES.map(([code, name]) => ({ value: name, label: `${name} (${code})` }));
export const stateCodeOf = (name) => (INDIAN_STATES.find(([, n]) => n === name) || [''])[0];

const employeeOptions = (ctx) => ctx.employees.filter((e) => e.status !== 'Inactive').map((e) => ({ value: e.id, label: e.name }));
const clientOptions = (ctx) => ctx.clients.map((c) => ({ value: c.id, label: `${c.name}${c.code ? ` (${c.code})` : ''}` }));
const fyOptions = (ctx) => fyList(ctx.settings.financialYear.startMonth);

export const CLIENT_FIELDS = [
  { type: 'section', label: 'Identity' },
  { name: 'code', label: 'Client ID', type: 'text', readonly: true, hint: 'Assigned automatically', showIf: (v) => !!v.code },
  { name: 'name', label: 'Client name', type: 'text', required: true, maxLength: 200 },
  { name: 'type', label: 'Client type', type: 'select', required: true, options: (ctx) => ctx.settings.lists.clientTypes },
  { name: 'status', label: 'Status', type: 'select', options: CLIENT_STATUS, default: 'Active' },
  { name: 'contactPerson', label: 'Contact person', type: 'text' },
  { type: 'section', label: 'Registrations' },
  { name: 'pan', label: 'PAN', type: 'text', pattern: 'pan', upper: true, maxLength: 10 },
  {
    name: 'gstin', label: 'GSTIN', type: 'text', pattern: 'gstin', upper: true, maxLength: 15,
    validate: (v, d) => (d.pan && v && v.slice(2, 12) !== d.pan ? 'GSTIN does not contain the PAN entered above' : ''),
  },
  { name: 'tan', label: 'TAN', type: 'text', pattern: 'tan', upper: true, maxLength: 10 },
  { name: 'cin', label: 'CIN / LLPIN', type: 'text', pattern: 'cin', upper: true, maxLength: 21 },
  { type: 'section', label: 'Contact' },
  { name: 'mobile', label: 'Mobile', type: 'mobile' },
  { name: 'email', label: 'Email', type: 'email', lower: true },
  { name: 'address', label: 'Address', type: 'textarea', full: true, rows: 2 },
  { name: 'city', label: 'City', type: 'text' },
  { name: 'state', label: 'State', type: 'select', options: STATE_OPTIONS, placeholder: 'Select state' },
  { name: 'pincode', label: 'PIN code', type: 'text', pattern: 'pincode' },
  { type: 'section', label: 'Engagement' },
  { name: 'assignedTo', label: 'Assigned staff', type: 'select', options: employeeOptions, placeholder: 'Unassigned' },
  { name: 'services', label: 'Services', type: 'multiselect', full: true, options: (ctx) => ctx.settings.lists.clientServices },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
];

export const LEAD_FIELDS = [
  { name: 'name', label: 'Name', type: 'text', required: true, maxLength: 200 },
  { name: 'mobile', label: 'Mobile', type: 'mobile', required: true },
  { name: 'email', label: 'Email', type: 'email', lower: true },
  { name: 'service', label: 'Service required', type: 'select', options: (ctx) => ctx.settings.lists.clientServices, placeholder: 'Select service' },
  { name: 'source', label: 'Source', type: 'select', options: (ctx) => ctx.settings.lists.leadSources, placeholder: 'Select source' },
  { name: 'assignedTo', label: 'Assigned staff', type: 'select', options: employeeOptions, placeholder: 'Unassigned' },
  { name: 'followUpDate', label: 'Follow-up date', type: 'date' },
  { name: 'expectedFee', label: 'Expected fee', type: 'money', min: 0 },
  { name: 'status', label: 'Status', type: 'select', options: LEAD_STATUS.filter((s) => s !== 'Converted'), default: 'New' },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
];

export const EMPLOYEE_FIELDS = [
  { name: 'code', label: 'Employee ID', type: 'text', readonly: true, showIf: (v) => !!v.code },
  { name: 'name', label: 'Name', type: 'text', required: true },
  { name: 'role', label: 'Role', type: 'select', options: (ctx) => ctx.settings.lists.employeeRoles, placeholder: 'Select role' },
  { name: 'email', label: 'Email', type: 'email', lower: true },
  { name: 'mobile', label: 'Mobile', type: 'mobile' },
  { name: 'joinDate', label: 'Joining date', type: 'date' },
  { name: 'status', label: 'Status', type: 'select', options: EMPLOYEE_STATUS, default: 'Active' },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
];

export const COMPLIANCE_FIELDS = [
  { name: 'clientId', label: 'Client', type: 'select', required: true, options: clientOptions, placeholder: 'Select client' },
  { name: 'category', label: 'Category', type: 'select', required: true, options: COMPLIANCE_CATEGORIES, strict: true },
  {
    name: 'type', label: 'Return / form', type: 'combo', required: true, dependsOn: 'category',
    options: (ctx, v) => ctx.settings.lists.complianceTypes[v.category] || [],
  },
  { name: 'period', label: 'Period', type: 'text', placeholder: 'e.g. Apr 2025, Q1, Annual' },
  { name: 'financialYear', label: 'Financial year', type: 'select', required: true, options: fyOptions },
  {
    name: 'assessmentYear', label: 'Assessment year', type: 'text', dependsOn: 'financialYear', hint: 'Income tax records only',
    showIf: (v) => v.category === 'ITR', computeDefault: (v) => ayFromFy(v.financialYear),
  },
  { name: 'dueDate', label: 'Due date', type: 'date', required: true, hint: 'Enter the due date applicable to this filing' },
  { name: 'assignedTo', label: 'Assigned employee', type: 'select', options: employeeOptions, placeholder: 'Unassigned' },
  { name: 'status', label: 'Status', type: 'select', options: COMPLIANCE_STATUS, default: 'Not Started' },
  { name: 'filedOn', label: 'Filed on', type: 'date' },
  { name: 'acknowledgement', label: 'Filing acknowledgement / ARN', type: 'text' },
  { name: 'requiredDocuments', label: 'Required documents (one per line)', type: 'textarea', full: true, rows: 3 },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
];

export const DOCUMENT_FIELDS = [
  { name: 'clientId', label: 'Client', type: 'select', required: true, options: clientOptions, placeholder: 'Select client' },
  { name: 'category', label: 'Category', type: 'select', required: true, options: (ctx) => ctx.settings.lists.documentCategories, placeholder: 'Select category' },
  {
    name: 'complianceId', label: 'Compliance record', type: 'select', dependsOn: 'clientId', placeholder: 'Not linked',
    options: (ctx, v) => ctx.compliance.filter((c) => c.clientId === v.clientId).map((c) => ({ value: c.id, label: `${c.type} ${c.period || ''} (${c.financialYear})` })),
  },
  { name: 'financialYear', label: 'Financial year', type: 'select', options: fyOptions, placeholder: 'Not specified' },
  { name: 'description', label: 'Description', type: 'textarea', full: true, rows: 2 },
];

export const TASK_FIELDS = [
  { name: 'title', label: 'Title', type: 'text', required: true, full: true, maxLength: 200 },
  { name: 'clientId', label: 'Client', type: 'select', options: clientOptions, placeholder: 'No client' },
  {
    name: 'complianceId', label: 'Compliance record', type: 'select', dependsOn: 'clientId', placeholder: 'Not linked',
    options: (ctx, v) => ctx.compliance.filter((c) => c.clientId === v.clientId).map((c) => ({ value: c.id, label: `${c.type} ${c.period || ''} (${c.financialYear})` })),
  },
  { name: 'assignedTo', label: 'Assigned employee', type: 'select', options: employeeOptions, placeholder: 'Unassigned' },
  { name: 'reviewerId', label: 'Reviewer', type: 'select', options: employeeOptions, placeholder: 'No reviewer' },
  { name: 'priority', label: 'Priority', type: 'select', options: TASK_PRIORITY, default: 'Medium' },
  { name: 'dueDate', label: 'Due date', type: 'date' },
  { name: 'status', label: 'Status', type: 'select', options: TASK_STATUS, default: 'To Do' },
  { name: 'description', label: 'Description', type: 'textarea', full: true },
];

export const COMMUNICATION_FIELDS = [
  { name: 'clientId', label: 'Client', type: 'select', options: clientOptions, placeholder: 'Select client', required: (d) => !d.leadId },
  {
    name: 'leadId', label: 'Or lead', type: 'select', placeholder: 'Not a lead',
    options: (ctx) => ctx.leads.filter((l) => l.status !== 'Converted').map((l) => ({ value: l.id, label: l.name })),
  },
  { name: 'type', label: 'Type', type: 'select', required: true, options: COMM_TYPES, default: 'Call' },
  { name: 'direction', label: 'Direction', type: 'select', options: COMM_DIRECTIONS, default: 'Outgoing' },
  { name: 'date', label: 'Date and time', type: 'datetime-local', required: true },
  { name: 'employeeId', label: 'Handled by', type: 'select', options: employeeOptions, placeholder: 'Not specified' },
  { name: 'subject', label: 'Subject', type: 'text', full: true },
  { name: 'summary', label: 'Summary', type: 'textarea', required: true, full: true, rows: 4 },
  { name: 'followUpDate', label: 'Follow-up date', type: 'date' },
  { name: 'followUpDone', label: 'Follow-up completed', type: 'checkbox' },
];

export const TEMPLATE_FIELDS = [
  { name: 'name', label: 'Template name', type: 'text', required: true },
  { name: 'channel', label: 'Channel', type: 'select', options: TEMPLATE_CHANNELS, default: 'Email' },
  { name: 'subject', label: 'Subject', type: 'text', full: true },
  {
    name: 'body', label: 'Message', type: 'textarea', required: true, full: true, rows: 8,
    hint: 'Placeholders: {{client.name}}, {{client.code}}, {{client.pan}}, {{client.gstin}}, {{firm.name}}, {{firm.phone}}, {{date}}',
  },
];

export const REMINDER_FIELDS = [
  { name: 'title', label: 'Title', type: 'text', required: true, full: true },
  { name: 'date', label: 'Date', type: 'date', required: true },
  { name: 'time', label: 'Time', type: 'time' },
  { name: 'clientId', label: 'Client', type: 'select', options: clientOptions, placeholder: 'No client' },
  { name: 'notify', label: 'Browser notification', type: 'checkbox', default: true },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
  { name: 'done', label: 'Completed', type: 'checkbox' },
];

export const PAYMENT_FIELDS = [
  { name: 'date', label: 'Payment date', type: 'date', required: true },
  { name: 'amount', label: 'Amount', type: 'money', required: true, min: 0.01 },
  { name: 'mode', label: 'Mode', type: 'select', required: true, options: PAYMENT_MODES, strict: true, default: 'UPI' },
  { name: 'reference', label: 'Reference / UTR', type: 'text' },
  { name: 'chequeNo', label: 'Cheque number', type: 'text', showIf: (v) => v.mode === 'Cheque', dependsOn: 'mode', required: (d) => d.mode === 'Cheque' },
  { name: 'chequeDate', label: 'Cheque date', type: 'date', showIf: (v) => v.mode === 'Cheque', dependsOn: 'mode' },
  { name: 'bankName', label: 'Bank', type: 'text', showIf: (v) => v.mode === 'Cheque' || v.mode === 'Bank Transfer', dependsOn: 'mode' },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true, rows: 2 },
];

export const SERVICE_FIELDS = [
  { name: 'name', label: 'Service name', type: 'text', required: true, full: true },
  { name: 'sac', label: 'SAC code', type: 'text', pattern: 'sac' },
  { name: 'fee', label: 'Default fee', type: 'money', min: 0, default: 0 },
  { name: 'gstRate', label: 'GST rate (%)', type: 'select', options: GST_RATES.map((r) => ({ value: r, label: `${r}%` })), default: 18 },
  { name: 'active', label: 'Active', type: 'checkbox', default: true },
  { name: 'description', label: 'Description', type: 'textarea', full: true, rows: 2 },
];

/* ---------- Status helpers ---------- */

const BADGE_TONE = {
  Active: 'success', Inactive: '',
  New: 'accent', Contacted: 'info', 'Proposal Sent': 'info', Negotiation: 'warning', Won: 'success', Lost: '', Converted: 'success',
  'Not Started': '', 'Awaiting Documents': 'warning', 'In Progress': 'info', 'Under Review': 'accent', Filed: 'success', Completed: 'success', 'Not Applicable': '',
  Pending: 'warning', Verified: 'success', Rejected: 'danger',
  'To Do': '', Blocked: 'danger', Done: 'success',
  Low: '', Medium: 'info', High: 'warning', Urgent: 'danger',
  Draft: '', Unpaid: 'warning', 'Partially Paid': 'info', Paid: 'success', Cancelled: '',
  Overdue: 'danger',
};
export const toneOf = (status) => BADGE_TONE[status] ?? '';
