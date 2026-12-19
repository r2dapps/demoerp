/** Communications: client-wise log, follow-ups, editable templates and optional sending through integrations. */

import { html } from '../core/dom.js';
import { db } from '../data/db.js';
import { COMMUNICATION_FIELDS, COMM_TYPES, TEMPLATE_FIELDS } from '../data/models.js';
import { loadLookups } from '../services/lookups.js';
import { getSettings } from '../services/settings.js';
import { logActivity } from '../services/activity.js';
import { isReady, callIntegration } from '../services/integrations.js';
import { exportCSV } from '../services/csv.js';
import { createListView } from '../ui/listview.js';
import { openFormModal } from '../ui/form.js';
import { openModal, confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, statusBadge, btn, iconBtn, tabs, badge, emptyState } from '../ui/components.js';
import { fmtDate, fmtDateTime, today, fillTemplate, nowISO } from '../core/utils.js';
import { options as renderOptions } from '../core/dom.js';
import { AppError } from '../core/errors.js';

let ctx = null;
let lv = null;

function localDateTime(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export async function openCommunicationForm(existing = null, prefill = {}) {
  const lk = await loadLookups();
  if (!lk.clients.length && !lk.leads.length) { toast('Add a client or lead first.', 'warning'); return null; }
  return openFormModal({
    title: existing ? 'Edit communication' : 'Log communication',
    fields: COMMUNICATION_FIELDS,
    values: existing || { type: 'Call', direction: 'Outgoing', date: localDateTime(), ...prefill },
    ctx: lk,
    onSubmit: async (data) => {
      if (existing) {
        await db.update('communications', existing.id, data);
      } else {
        const rec = await db.create('communications', data);
        const who = data.clientId ? lk.clientName(data.clientId) : lk.leads.find((l) => l.id === data.leadId)?.name;
        await logActivity('communication', `${data.type} (${data.direction.toLowerCase()}) with ${who}${data.subject ? `: ${data.subject}` : ''}`, {
          entityType: 'communication', entityId: rec.id, clientId: data.clientId, leadId: data.leadId,
        });
        if (data.leadId && data.followUpDate) {
          const lead = await db.get('leads', data.leadId);
          if (lead && lead.status !== 'Converted') await db.update('leads', lead.id, { followUpDate: data.followUpDate, status: lead.status === 'New' ? 'Contacted' : lead.status });
        }
      }
      toast('Communication saved', 'success');
    },
  });
}

/* ---------- Log ---------- */

async function renderLog() {
  ctx = await loadLookups();
  ctx.comms = await db.list('communications');
  const pending = ctx.comms.filter((m) => m.followUpDate && !m.followUpDone);
  return html`${pageHeader({
    title: 'Communications',
    subtitle: `${ctx.comms.length} entries | ${pending.length} follow-ups pending`,
    actions: html`${btn('Export CSV', 'comm-export', { iconName: 'download' })}${btn('Log communication', 'comm-new', { primary: true, iconName: 'plus' })}`,
  })}${tabs([{ key: 'log', label: 'History' }, { key: 'templates', label: 'Templates' }], 'log', { hrefBase: '#/communications/' })}
  <section class="card"><div id="comm-list"></div></section>`;
}

function mountLog(view, route) {
  const t = today();
  const party = (r) => (r.clientId ? ctx.clientName(r.clientId) : ctx.leads.find((l) => l.id === r.leadId)?.name || '');
  lv = createListView(view.querySelector('#comm-list'), {
    rows: ctx.comms,
    syncUrl: true,
    initial: route.query,
    searchFields: ['subject', 'summary', party],
    filters: [
      { key: 'q', type: 'search', placeholder: 'Search subject, summary, client' },
      { key: 'type', type: 'select', label: 'Types', options: COMM_TYPES },
      { key: 'clientId', type: 'select', label: 'Clients', options: ctx.clients.map((c) => ({ value: c.id, label: c.name })) },
      { key: 'employeeId', type: 'select', label: 'Staff', options: ctx.employees.map((e) => ({ value: e.id, label: e.name })) },
      { key: 'pending', type: 'checkbox', label: 'Follow-up pending' },
    ],
    filterFn: (r, f) => (!f.type || r.type === f.type) && (!f.clientId || r.clientId === f.clientId) && (!f.employeeId || r.employeeId === f.employeeId)
      && (!f.pending || (r.followUpDate && !r.followUpDone)),
    defaultSort: { key: 'date', dir: 'desc' },
    columns: [
      { key: 'date', label: 'Date', render: (r) => html`<span class="nowrap">${fmtDateTime(r.date)}</span>` },
      { key: 'party', label: 'Client / lead', sort: party, render: (r) => (r.clientId ? html`<a href="#/clients/${r.clientId}?tab=communications">${party(r)}</a>` : html`<a href="#/leads/view/${r.leadId}">${party(r)}</a> ${badge('Lead')}`) },
      { key: 'type', label: 'Type', render: (r) => html`${badge(r.type, 'accent')}<div class="cell-sub">${r.direction}</div>` },
      { key: 'subject', label: 'Summary', render: (r) => html`<div class="cell-title">${r.subject || ''}</div><div class="cell-sub" style="max-width:420px;white-space:normal">${String(r.summary || '').slice(0, 180)}</div>` },
      { key: 'employeeId', label: 'By', sort: (r) => ctx.empName(r.employeeId), render: (r) => ctx.empName(r.employeeId) },
      {
        key: 'followUpDate', label: 'Follow-up',
        render: (r) => (r.followUpDate ? (r.followUpDone ? html`<span class="text-muted">${fmtDate(r.followUpDate)}</span> ${statusBadge('Done')}`
          : html`<span class="${r.followUpDate < t ? 'text-danger' : ''}">${fmtDate(r.followUpDate)}</span>`) : ''),
      },
      {
        key: 'actions', label: '', sort: false, cls: 'actions',
        render: (r) => html`${r.followUpDate && !r.followUpDone ? iconBtn('check', 'comm-done', 'Mark follow-up done', `data-id="${r.id}"`) : ''}${iconBtn('edit', 'comm-edit', 'Edit', `data-id="${r.id}"`)}${iconBtn('trash', 'comm-delete', 'Delete', `data-id="${r.id}"`)}`,
      },
    ],
    emptyTitle: 'No communications logged',
    emptyText: 'Record calls, meetings, emails and WhatsApp conversations with clients and leads.',
    emptyAction: btn('Log communication', 'comm-new', { primary: true }),
  });
}

/* ---------- Templates ---------- */

async function renderTemplates() {
  ctx = await loadLookups();
  const list = await db.list('templates');
  ctx.templates = list.sort((a, b) => a.name.localeCompare(b.name));
  return html`${pageHeader({
    title: 'Communications',
    subtitle: `${list.length} templates`,
    actions: btn('New template', 'tpl-new', { primary: true, iconName: 'plus' }),
  })}${tabs([{ key: 'log', label: 'History' }, { key: 'templates', label: 'Templates' }], 'templates', { hrefBase: '#/communications/' })}
  <section class="card">${list.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Template</th><th>Channel</th><th>Preview</th><th></th></tr></thead><tbody>
    ${ctx.templates.map((t) => html`<tr><td class="cell-title">${t.name}<div class="cell-sub">${t.subject || ''}</div></td><td>${badge(t.channel, 'accent')}</td>
      <td class="cell-sub" style="max-width:420px;white-space:normal">${String(t.body).slice(0, 160)}</td>
      <td class="actions">${btn('Use', 'tpl-use', { sm: true, attrs: `data-id="${t.id}"` })}${iconBtn('edit', 'tpl-edit', 'Edit', `data-id="${t.id}"`)}${iconBtn('trash', 'tpl-delete', 'Delete', `data-id="${t.id}"`)}</td></tr>`)}
  </tbody></table></div>` : emptyState('No templates yet', 'Create reusable messages such as document requests, due date reminders and payment reminders. Use placeholders like {{client.name}}.', btn('New template', 'tpl-new', { primary: true }))}</section>`;
}

function openTemplateForm(existing) {
  return openFormModal({
    title: existing ? `Edit ${existing.name}` : 'New template',
    size: 'lg',
    fields: TEMPLATE_FIELDS,
    values: existing || { channel: 'Email' },
    ctx: { settings: getSettings() },
    onSubmit: async (data) => {
      if (existing) await db.update('templates', existing.id, data);
      else await db.create('templates', data);
      toast('Template saved', 'success');
    },
  });
}

function digitsForWhatsApp(mobile) {
  const d = String(mobile || '').replace(/\D/g, '');
  if (d.length === 10) return `91${d}`;
  return d;
}

async function useTemplate(id) {
  const tpl = await db.require('templates', id, 'Template');
  const lk = await loadLookups();
  const [emailReady, waReady, aiReady] = await Promise.all([isReady('email'), isReady('whatsapp'), isReady('ai')]);
  const firm = getSettings().firm;
  const build = (clientId) => {
    const client = lk.clientById.get(clientId) || {};
    const c = { client, firm, date: fmtDate(today()) };
    return { client, subject: fillTemplate(tpl.subject, c), body: fillTemplate(tpl.body, c) };
  };

  const m = openModal({
    title: `Use template: ${tpl.name}`,
    size: 'lg',
    body: html`<div class="form-grid">
      <div class="field field--full"><label for="tu-client">Client</label><select class="select" id="tu-client">${renderOptions(lk.clients.map((c) => ({ value: c.id, label: c.name })), '', { placeholder: 'Select client' })}</select></div>
      <div class="field field--full"><label for="tu-subject">Subject</label><input class="input" id="tu-subject" value="${tpl.subject || ''}"></div>
      <div class="field field--full"><label for="tu-body">Message</label><textarea class="textarea" id="tu-body" rows="10">${tpl.body}</textarea>
        <span class="field__hint">Edit the message before sending. Email and WhatsApp buttons open your own mail or WhatsApp application.</span></div>
      ${aiReady ? html`<div class="field field--full"><label for="tu-ai">AI instruction (optional)</label><div class="row"><input class="input" id="tu-ai" style="flex:1" placeholder="e.g. make it shorter and more formal"><button type="button" class="btn" data-action="tu-ai">Draft with AI</button></div></div>` : ''}
    </div>`,
    footer: html`<button type="button" class="btn" data-action="tu-copy">Copy</button>
      <button type="button" class="btn" data-action="tu-mailto">Open email</button>
      <button type="button" class="btn" data-action="tu-wa">Open WhatsApp</button>
      ${emailReady ? html`<button type="button" class="btn btn--primary" data-action="tu-send-email">Send email via API</button>` : ''}
      ${waReady ? html`<button type="button" class="btn btn--primary" data-action="tu-send-wa">Send WhatsApp via API</button>` : ''}`,
    actions: {
      'tu-copy': async () => { await navigator.clipboard.writeText(current().body); toast('Message copied', 'success'); await offerLog('Other'); },
      'tu-mailto': async () => {
        const { client, subject, body } = current();
        if (!client.email) throw new AppError('The selected client has no email address.');
        window.location.href = `mailto:${encodeURIComponent(client.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        await offerLog('Email');
      },
      'tu-wa': async () => {
        const { client, body } = current();
        if (!client.mobile) throw new AppError('The selected client has no mobile number.');
        window.open(`https://wa.me/${digitsForWhatsApp(client.mobile)}?text=${encodeURIComponent(body)}`, '_blank', 'noopener');
        await offerLog('WhatsApp');
      },
      'tu-send-email': async (e, el) => {
        const { client, subject, body } = current();
        if (!client.email) throw new AppError('The selected client has no email address.');
        el.disabled = true;
        try { await callIntegration('email', 'email/send', { to: client.email, subject, body, clientId: client.id }); } finally { el.disabled = false; }
        await logSent('Email', client, subject, body);
      },
      'tu-send-wa': async (e, el) => {
        const { client, body } = current();
        if (!client.mobile) throw new AppError('The selected client has no mobile number.');
        el.disabled = true;
        try { await callIntegration('whatsapp', 'whatsapp/send', { to: digitsForWhatsApp(client.mobile), message: body, clientId: client.id }); } finally { el.disabled = false; }
        await logSent('WhatsApp', client, tpl.name, body);
      },
      'tu-ai': async (e, el) => {
        const instruction = m.el.querySelector('#tu-ai').value.trim();
        if (!instruction) throw new AppError('Enter an instruction for the draft.');
        el.disabled = true;
        try {
          const res = await callIntegration('ai', 'ai/draft', { instruction, channel: tpl.channel, draft: m.el.querySelector('#tu-body').value, client: { name: current().client.name || '' } });
          if (typeof res.text !== 'string' || !res.text.trim()) throw new AppError('The AI service returned no text.');
          m.el.querySelector('#tu-body').value = res.text;
          toast('Draft updated. Review it before sending.', 'success');
        } finally { el.disabled = false; }
      },
    },
  });

  const clientSel = m.el.querySelector('#tu-client');
  clientSel.addEventListener('change', () => {
    const b = build(clientSel.value);
    m.el.querySelector('#tu-subject').value = b.subject;
    m.el.querySelector('#tu-body').value = b.body;
  });
  function current() {
    const client = lk.clientById.get(clientSel.value);
    if (!client) throw new AppError('Select a client first.');
    return { client, subject: m.el.querySelector('#tu-subject').value, body: m.el.querySelector('#tu-body').value };
  }
  async function logSent(type, client, subject, body) {
    const rec = await db.create('communications', { clientId: client.id, leadId: '', type, direction: 'Outgoing', date: localDateTime(), subject, summary: body, employeeId: '', followUpDate: '', followUpDone: false, sentVia: 'integration', sentAt: nowISO() });
    await logActivity('communication', `${type} sent to ${client.name} via integration${subject ? `: ${subject}` : ''}`, { entityType: 'communication', entityId: rec.id, clientId: client.id });
    toast(`${type} sent and logged`, 'success');
    m.close();
  }
  async function offerLog(type) {
    const { client, subject, body } = current();
    if (await confirmDialog({ title: 'Log communication', message: `Record this ${type === 'Other' ? 'message' : type} in ${client.name}'s communication history?`, confirmText: 'Log it' })) {
      m.close();
      openCommunicationForm(null, { clientId: client.id, type, direction: 'Outgoing', subject, summary: body });
    }
  }
}

export default {
  key: 'communications',
  title: 'Communications',
  icon: 'message',
  render: (route) => (route.segments[0] === 'templates' ? renderTemplates() : renderLog()),
  mount: (view, route) => { lv = null; if (route.segments[0] !== 'templates') mountLog(view, route); },
  actions: {
    'comm-new': () => openCommunicationForm(),
    'comm-edit': async (e, el) => openCommunicationForm(await db.require('communications', el.dataset.id, 'Communication')),
    'comm-delete': async (e, el) => {
      if (!(await confirmDialog({ title: 'Delete entry', message: 'Delete this communication entry?', confirmText: 'Delete', danger: true }))) return;
      await db.remove('communications', el.dataset.id);
      toast('Entry deleted', 'success');
    },
    'comm-done': async (e, el) => {
      await db.update('communications', el.dataset.id, { followUpDone: true });
      toast('Follow-up marked done', 'success');
    },
    'comm-export': () => {
      const rows = lv ? lv.getFiltered() : ctx.comms;
      exportCSV(rows, [
        { key: 'date', label: 'Date' }, { key: 'client', label: 'Client', get: (r) => ctx.clientName(r.clientId) },
        { key: 'lead', label: 'Lead', get: (r) => ctx.leads.find((l) => l.id === r.leadId)?.name || '' },
        { key: 'type', label: 'Type' }, { key: 'direction', label: 'Direction' }, { key: 'subject', label: 'Subject' }, { key: 'summary', label: 'Summary' },
        { key: 'employeeId', label: 'By', get: (r) => ctx.empName(r.employeeId) }, { key: 'followUpDate', label: 'Follow-up' }, { key: 'followUpDone', label: 'Follow-up done' },
      ], `communications-${today()}.csv`);
    },
    'tpl-new': () => openTemplateForm(null),
    'tpl-edit': async (e, el) => openTemplateForm(await db.require('templates', el.dataset.id, 'Template')),
    'tpl-use': (e, el) => useTemplate(el.dataset.id),
    'tpl-delete': async (e, el) => {
      if (!(await confirmDialog({ title: 'Delete template', message: 'Delete this template?', confirmText: 'Delete', danger: true }))) return;
      await db.remove('templates', el.dataset.id);
      toast('Template deleted', 'success');
    },
  },
};
