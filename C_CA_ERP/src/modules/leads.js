/** Leads: enquiry tracking, follow-ups and conversion into clients with history preserved. */

import { html } from '../core/dom.js';
import { db } from '../data/db.js';
import { navigate } from '../core/router.js';
import { LEAD_FIELDS, LEAD_STATUS, LEAD_OPEN } from '../data/models.js';
import { loadLookups } from '../services/lookups.js';
import { logActivity, activitiesFor } from '../services/activity.js';
import { exportCSV } from '../services/csv.js';
import { createListView } from '../ui/listview.js';
import { openFormModal } from '../ui/form.js';
import { confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, statusBadge, btn, iconBtn, dl, dueCell, card, emptyState, badge } from '../ui/components.js';
import { fmtDateTime, money, today, nowISO } from '../core/utils.js';
import { openClientForm } from './clients.js';
import { openCommunicationForm } from './communications.js';
import { AppError } from '../core/errors.js';

let ctx = null;

export async function openLeadForm(existing = null) {
  const lk = await loadLookups();
  if (existing?.status === 'Converted') throw new AppError('Converted leads are kept as history and cannot be edited.');
  return openFormModal({
    title: existing ? `Edit lead ${existing.name}` : 'New lead',
    fields: LEAD_FIELDS,
    values: existing || { status: 'New' },
    ctx: lk,
    onSubmit: async (data) => {
      let saved;
      if (existing) {
        saved = await db.update('leads', existing.id, data);
        const changed = existing.status !== data.status ? ` (status ${existing.status} to ${data.status})` : '';
        await logActivity('updated', `Lead ${saved.name} updated${changed}`, { entityType: 'lead', entityId: saved.id, leadId: saved.id });
      } else {
        saved = await db.create('leads', data);
        await logActivity('created', `Lead ${saved.name} created${data.source ? ` from ${data.source}` : ''}`, { entityType: 'lead', entityId: saved.id, leadId: saved.id });
      }
      toast('Lead saved', 'success');
    },
  });
}

async function convertLead(id) {
  const lead = await db.require('leads', id, 'Lead');
  if (lead.status === 'Converted') throw new AppError('This lead has already been converted.');
  const lk = await loadLookups();
  const services = lk.settings.lists.clientServices.includes(lead.service) ? [lead.service] : [];
  await openClientForm(null, {
    prefill: {
      name: lead.name, mobile: lead.mobile, email: lead.email, assignedTo: lead.assignedTo, services,
      notes: lead.notes, status: 'Active', leadId: lead.id,
    },
    onSaved: async (client) => {
      await db.update('leads', lead.id, { status: 'Converted', convertedClientId: client.id, convertedAt: nowISO() });
      const comms = await db.byIndex('communications', 'leadId', lead.id);
      for (const c of comms) await db.update('communications', c.id, { clientId: client.id }, { silent: true });
      await logActivity('converted', `Lead ${lead.name} converted to client ${client.name} (${client.code})`, {
        entityType: 'lead', entityId: lead.id, leadId: lead.id, clientId: client.id,
      });
      navigate(`clients/${client.id}`);
    },
  });
}

async function deleteLead(id) {
  const lead = await db.require('leads', id, 'Lead');
  if (lead.status === 'Converted') throw new AppError('Converted leads are part of the client history and cannot be deleted.');
  if (!(await confirmDialog({ title: 'Delete lead', message: `Delete lead ${lead.name}? Communications logged for this lead will stay but lose the link.`, confirmText: 'Delete', danger: true }))) return;
  for (const c of await db.byIndex('communications', 'leadId', id)) await db.update('communications', c.id, { leadId: '' }, { silent: true });
  await db.remove('leads', id);
  await logActivity('deleted', `Lead ${lead.name} deleted`, { entityType: 'lead', entityId: id });
  toast('Lead deleted', 'success');
  if (location.hash.includes(id)) navigate('leads');
}

async function renderList() {
  ctx = await loadLookups();
  const open = ctx.leads.filter((l) => LEAD_OPEN.includes(l.status));
  const pipeline = open.reduce((s, l) => s + (Number(l.expectedFee) || 0), 0);
  return html`${pageHeader({
    title: 'Leads',
    subtitle: `${open.length} open leads | Pipeline ${money(pipeline)}`,
    actions: html`${btn('Export CSV', 'export-leads', { iconName: 'download' })}${btn('New lead', 'new-lead', { primary: true, iconName: 'plus' })}`,
  })}<section class="card"><div id="leads-list"></div></section>`;
}

function mountList(view, route) {
  const t = today();
  createListView(view.querySelector('#leads-list'), {
    rows: ctx.leads,
    syncUrl: true,
    initial: route.query,
    searchFields: ['name', 'mobile', 'email', 'service', 'notes'],
    filters: [
      { key: 'q', type: 'search', placeholder: 'Search name, mobile, email' },
      { key: 'status', type: 'select', label: 'Status', options: LEAD_STATUS },
      { key: 'source', type: 'select', label: 'Sources', options: ctx.settings.lists.leadSources },
      { key: 'assignedTo', type: 'select', label: 'Staff', options: ctx.employees.map((e) => ({ value: e.id, label: e.name })) },
      { key: 'followup', type: 'checkbox', label: 'Follow-up due' },
    ],
    filterFn: (r, f) => (!f.status || r.status === f.status)
      && (!f.source || r.source === f.source)
      && (!f.assignedTo || r.assignedTo === f.assignedTo)
      && (!f.followup || (r.followUpDate && r.followUpDate <= t && LEAD_OPEN.includes(r.status))),
    defaultSort: { key: 'followUpDate', dir: 'asc' },
    columns: [
      { key: 'name', label: 'Lead', render: (r) => html`<a class="cell-title" href="#/leads/view/${r.id}">${r.name}</a><div class="cell-sub">${r.email || ''}</div>` },
      { key: 'mobile', label: 'Mobile' },
      { key: 'service', label: 'Service' },
      { key: 'source', label: 'Source' },
      { key: 'assignedTo', label: 'Staff', sort: (r) => ctx.empName(r.assignedTo), render: (r) => ctx.empName(r.assignedTo) },
      { key: 'followUpDate', label: 'Follow-up', render: (r) => (LEAD_OPEN.includes(r.status) ? dueCell(r.followUpDate) : '') },
      { key: 'expectedFee', label: 'Expected fee', num: true, render: (r) => (r.expectedFee ? money(r.expectedFee) : '') },
      { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) },
      {
        key: 'actions', label: '', sort: false, cls: 'actions',
        render: (r) => (r.status === 'Converted'
          ? html`<a class="btn btn--sm btn--ghost" href="#/clients/${r.convertedClientId}">View client</a>`
          : html`${iconBtn('convert', 'convert-lead', 'Convert to client', `data-id="${r.id}"`)}${iconBtn('edit', 'edit-lead', 'Edit', `data-id="${r.id}"`)}${iconBtn('trash', 'delete-lead', 'Delete', `data-id="${r.id}"`)}`),
      },
    ],
    onRowClick: (r) => navigate(`leads/view/${r.id}`),
    emptyTitle: 'No leads yet',
    emptyText: 'Record enquiries here and convert them into clients when engaged.',
    emptyAction: btn('New lead', 'new-lead', { primary: true }),
  });
  if (route.query.new === '1') openLeadForm();
}

async function renderDetail(id) {
  const lead = await db.get('leads', id);
  if (!lead) return emptyState('Lead not found', '', html`<a class="btn" href="#/leads">Back to leads</a>`);
  ctx = await loadLookups();
  const [comms, acts] = await Promise.all([db.byIndex('communications', 'leadId', id), activitiesFor({ leadId: id })]);
  const converted = lead.status === 'Converted';
  return html`${pageHeader({
    breadcrumb: html`<a href="#/leads">Leads</a>`,
    title: lead.name,
    subtitle: html`${statusBadge(lead.status)} ${lead.service || ''}`,
    actions: converted
      ? html`<a class="btn btn--primary" href="#/clients/${lead.convertedClientId}">Open client</a>`
      : html`${btn('Log communication', 'lead-log-comm', { attrs: `data-id="${id}"` })}${btn('Edit', 'edit-lead', { iconName: 'edit', attrs: `data-id="${id}"` })}${btn('Convert to client', 'convert-lead', { primary: true, iconName: 'convert', attrs: `data-id="${id}"` })}`,
  })}
  <div class="grid grid--main-side">
    <div class="stack">
      ${card({ title: 'Lead details', body: dl([
        ['Mobile', lead.mobile], ['Email', lead.email || ''], ['Service', lead.service || ''], ['Source', lead.source || ''],
        ['Assigned staff', ctx.empName(lead.assignedTo)], ['Follow-up', converted ? '' : dueCell(lead.followUpDate)],
        ['Expected fee', lead.expectedFee ? money(lead.expectedFee) : ''], ['Notes', lead.notes ? html`<span style="white-space:pre-wrap">${lead.notes}</span>` : ''],
        ['Created', fmtDateTime(lead.createdAt)], ...(converted ? [['Converted', fmtDateTime(lead.convertedAt)]] : []),
      ]) })}
      ${card({ title: 'Communications', flush: true, body: comms.length ? html`<ul class="list">${[...comms].sort((a, b) => (a.date < b.date ? 1 : -1)).map((m) => html`<li class="list__item">
        <div>${badge(m.type, 'accent')}</div><div class="list__main"><div class="list__title">${m.subject || m.type}</div><div style="white-space:pre-wrap">${m.summary}</div></div><div class="list__aside">${fmtDateTime(m.date)}</div></li>`)}</ul>` : emptyState('No communications logged') })}
    </div>
    ${card({ title: 'History', flush: true, body: acts.length ? html`<ul class="list">${acts.map((a) => html`<li class="list__item"><div class="list__main">${a.message}</div><div class="list__aside">${fmtDateTime(a.at)}</div></li>`)}</ul>` : emptyState('No history') })}
  </div>`;
}

async function exportLeads() {
  const lk = await loadLookups();
  exportCSV(lk.leads, [
    { key: 'name', label: 'Name' }, { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email' }, { key: 'service', label: 'Service' },
    { key: 'source', label: 'Source' }, { key: 'assignedTo', label: 'Assigned staff', get: (r) => lk.empName(r.assignedTo) },
    { key: 'followUpDate', label: 'Follow-up date' }, { key: 'expectedFee', label: 'Expected fee' }, { key: 'status', label: 'Status' },
    { key: 'convertedClientId', label: 'Converted client', get: (r) => lk.clientName(r.convertedClientId) }, { key: 'notes', label: 'Notes' },
    { key: 'createdAt', label: 'Created' },
  ], `leads-${today()}.csv`);
}

export default {
  key: 'leads',
  title: 'Leads',
  icon: 'funnel',
  render: (route) => (route.segments[0] === 'view' ? renderDetail(route.segments[1]) : renderList(route)),
  mount: (view, route) => { if (route.segments[0] !== 'view') mountList(view, route); },
  actions: {
    'new-lead': () => openLeadForm(),
    'edit-lead': async (e, el) => openLeadForm(await db.require('leads', el.dataset.id, 'Lead')),
    'delete-lead': (e, el) => deleteLead(el.dataset.id),
    'convert-lead': (e, el) => convertLead(el.dataset.id),
    'export-leads': exportLeads,
    'lead-log-comm': (e, el) => openCommunicationForm(null, { leadId: el.dataset.id }),
  },
};
