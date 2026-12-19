/** Calendar: month and week views of deadlines, tasks, follow-ups, payment due dates and reminders. */

import { html, raw } from '../core/dom.js';
import { db } from '../data/db.js';
import { navigate, setQuery } from '../core/router.js';
import { REMINDER_FIELDS, COMPLIANCE_DONE, LEAD_OPEN } from '../data/models.js';
import { loadLookups } from '../services/lookups.js';
import { getSettings, saveSettings } from '../services/settings.js';
import { logActivity } from '../services/activity.js';
import { requestBrowserPermission, browserNotificationsSupported } from '../services/notifications.js';
import { openFormModal } from '../ui/form.js';
import { openModal, confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { pageHeader, btn } from '../ui/components.js';
import { today, toDateKey, parseDateKey, addDays, MONTH_NAMES, fmtDate } from '../core/utils.js';
import { icon } from '../core/icons.js';

const KINDS = [
  { key: 'compliance', label: 'Compliance', color: '#2563eb' },
  { key: 'task', label: 'Tasks', color: '#7c3aed' },
  { key: 'followup', label: 'Follow-ups', color: '#0d9488' },
  { key: 'invoice', label: 'Payment due', color: '#d97706' },
  { key: 'reminder', label: 'Reminders', color: '#475569' },
];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_PER_DAY = 4;

let events = [];
let hidden = new Set();

async function collectEvents() {
  const lk = await loadLookups();
  const [tasks, invoices, reminders, comms] = await Promise.all([db.list('tasks'), db.list('invoices'), db.list('reminders'), db.list('communications')]);
  const t = today();
  const out = [];
  for (const c of lk.compliance) {
    if (!c.dueDate) continue;
    const done = COMPLIANCE_DONE.includes(c.status);
    out.push({ kind: 'compliance', date: c.dueDate, title: `${c.type} ${c.period || ''} - ${lk.clientName(c.clientId)}`, href: `#/compliance/view/${c.id}`, done, overdue: !done && c.dueDate < t });
  }
  for (const k of tasks) {
    if (!k.dueDate) continue;
    const done = k.status === 'Done';
    out.push({ kind: 'task', date: k.dueDate, title: k.title, href: `#/tasks/view/${k.id}`, done, overdue: !done && k.dueDate < t });
  }
  for (const l of lk.leads) {
    if (!l.followUpDate || !LEAD_OPEN.includes(l.status)) continue;
    out.push({ kind: 'followup', date: l.followUpDate, title: `Lead: ${l.name}`, href: `#/leads/view/${l.id}`, overdue: l.followUpDate < t });
  }
  for (const m of comms) {
    if (!m.followUpDate) continue;
    out.push({ kind: 'followup', date: m.followUpDate, title: `${m.subject || m.type} - ${lk.clientName(m.clientId)}`, href: m.clientId ? `#/clients/${m.clientId}?tab=communications` : '#/communications', done: !!m.followUpDone, overdue: !m.followUpDone && m.followUpDate < t });
  }
  for (const i of invoices) {
    if (!i.dueDate || !['Unpaid', 'Partially Paid'].includes(i.status)) continue;
    out.push({ kind: 'invoice', date: i.dueDate, title: `${i.number} - ${lk.clientName(i.clientId)}`, href: `#/billing/invoice/${i.id}`, overdue: i.dueDate < t });
  }
  for (const r of reminders) {
    out.push({ kind: 'reminder', date: r.date, time: r.time, title: `${r.time ? `${r.time} ` : ''}${r.title}`, reminderId: r.id, done: !!r.done, overdue: !r.done && r.date < t });
  }
  return out;
}

function eventChip(e) {
  const cls = `cal-ev cal-ev--${e.kind}${e.overdue ? ' is-overdue' : ''}${e.done ? ' is-done' : ''}`;
  return e.reminderId
    ? html`<button type="button" class="${cls}" style="width:100%;text-align:left;border-top:0;border-right:0;border-bottom:0" data-action="cal-reminder" data-id="${e.reminderId}" title="${e.title}">${e.title}</button>`
    : html`<a class="${cls}" href="${e.href}" title="${e.title}">${e.title}</a>`;
}

function dayCell(dateKey, { other = false, week = false } = {}) {
  const t = today();
  const list = events.filter((e) => e.date === dateKey && !hidden.has(e.kind));
  const shown = week ? list : list.slice(0, MAX_PER_DAY);
  const d = parseDateKey(dateKey);
  return html`<div class="cal__day${other ? ' is-other' : ''}${dateKey === t ? ' is-today' : ''}">
    <div class="row" style="gap:4px"><button type="button" class="cal__num" data-action="cal-add" data-date="${dateKey}" title="Add reminder on ${fmtDate(dateKey)}">${d.getDate()}</button>
      ${week ? html`<span class="text-sm text-muted">${DOW[(d.getDay() + 6) % 7]}</span>` : ''}</div>
    <div class="cal__events">${shown.map(eventChip)}
      ${list.length > shown.length ? html`<button type="button" class="cal-more" data-action="cal-day" data-date="${dateKey}">+${list.length - shown.length} more</button>` : ''}</div>
  </div>`;
}

function startOfWeek(dateKey) {
  const d = parseDateKey(dateKey);
  const dow = (d.getDay() + 6) % 7;
  return addDays(dateKey, -dow);
}

async function render(route) {
  events = await collectEvents();
  hidden = new Set((route.query.hide || '').split(',').filter(Boolean));
  const mode = route.query.view === 'week' ? 'week' : 'month';
  const anchor = route.query.date && parseDateKey(route.query.date) ? route.query.date : today();
  const a = parseDateKey(anchor);
  const n = getSettings().notifications;
  const permission = browserNotificationsSupported() ? Notification.permission : 'unsupported';

  let grid;
  let title;
  if (mode === 'month') {
    const first = toDateKey(new Date(a.getFullYear(), a.getMonth(), 1));
    const start = startOfWeek(first);
    title = `${MONTH_NAMES[a.getMonth()]} ${a.getFullYear()}`;
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const key = addDays(start, i);
      if (i >= 35 && parseDateKey(key).getMonth() !== a.getMonth()) break;
      cells.push(dayCell(key, { other: parseDateKey(key).getMonth() !== a.getMonth() }));
    }
    grid = html`<div class="cal">${DOW.map((d) => html`<div class="cal__dow">${d}</div>`)}${cells}</div>`;
  } else {
    const start = startOfWeek(anchor);
    const end = addDays(start, 6);
    title = `${fmtDate(start)} to ${fmtDate(end)}`;
    grid = html`<div class="cal cal__week">${DOW.map((d) => html`<div class="cal__dow">${d}</div>`)}${[0, 1, 2, 3, 4, 5, 6].map((i) => dayCell(addDays(start, i), { week: true }))}</div>`;
  }

  return html`${pageHeader({
    title: 'Calendar',
    subtitle: title,
    actions: html`
      <div class="btn-group"><a class="btn${mode === 'month' ? ' is-active' : ''}" href="#/calendar?view=month&date=${anchor}">Month</a><a class="btn${mode === 'week' ? ' is-active' : ''}" href="#/calendar?view=week&date=${anchor}">Week</a></div>
      <div class="btn-group">
        <button type="button" class="btn" data-action="cal-move" data-dir="-1" aria-label="Previous">${icon('chevron-left')}</button>
        <button type="button" class="btn" data-action="cal-today">Today</button>
        <button type="button" class="btn" data-action="cal-move" data-dir="1" aria-label="Next">${icon('chevron-right')}</button>
      </div>
      ${btn('Reminder', 'cal-add', { primary: true, iconName: 'plus', attrs: `data-date="${today()}"` })}`,
  })}
  <section class="card">
    <div class="toolbar">
      <div class="legend">${KINDS.map((k) => html`<label class="checkbox"><input type="checkbox" data-change="cal-toggle" value="${k.key}"${hidden.has(k.key) ? '' : raw(' checked')}><span class="legend__sw" style="background:${k.color}"></span>${k.label}</label>`)}</div>
      <span class="toolbar__spacer"></span>
      <span class="text-sm text-muted">Browser notifications: ${n.browser ? (permission === 'granted' ? 'on' : permission === 'denied' ? 'blocked by browser' : permission === 'unsupported' ? 'not supported' : 'waiting for permission') : 'off'}</span>
      ${permission === 'default' ? btn('Allow notifications', 'cal-permission', { sm: true }) : ''}
      <a class="btn btn--sm" href="#/settings/notifications">Preferences</a>
    </div>
    <div class="card__body">${grid}</div>
  </section>`;
}

export async function openReminderForm(existing = null, prefill = {}) {
  const lk = await loadLookups();
  return openFormModal({
    title: existing ? 'Edit reminder' : 'New reminder',
    fields: REMINDER_FIELDS,
    values: existing || { notify: true, ...prefill },
    ctx: lk,
    footerLeft: existing ? html`<button type="button" class="btn btn--danger" data-action="rem-delete">Delete</button>` : '',
    extraActions: existing ? {
      'rem-delete': async (e, el, modal) => {
        if (!(await confirmDialog({ title: 'Delete reminder', message: `Delete "${existing.title}"?`, confirmText: 'Delete', danger: true }))) return;
        await db.remove('reminders', existing.id);
        modal.close();
        toast('Reminder deleted', 'success');
      },
    } : {},
    onSubmit: async (data) => {
      if (existing) await db.update('reminders', existing.id, data);
      else {
        const r = await db.create('reminders', data);
        await logActivity('reminder', `Reminder "${r.title}" set for ${fmtDate(r.date)}`, { entityType: 'reminder', entityId: r.id, clientId: r.clientId });
      }
      toast('Reminder saved', 'success');
    },
  });
}

function currentQuery() {
  const q = Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
  return { view: q.view === 'week' ? 'week' : 'month', date: q.date || today(), hide: q.hide || '' };
}

export default {
  key: 'calendar',
  title: 'Calendar',
  icon: 'calendar',
  render,
  actions: {
    'cal-move': (e, el) => {
      const q = currentQuery();
      const d = parseDateKey(q.date);
      const dir = Number(el.dataset.dir);
      const next = q.view === 'week' ? addDays(q.date, 7 * dir) : toDateKey(new Date(d.getFullYear(), d.getMonth() + dir, 1));
      navigate(`calendar?view=${q.view}&date=${next}${q.hide ? `&hide=${q.hide}` : ''}`);
    },
    'cal-today': () => {
      const q = currentQuery();
      navigate(`calendar?view=${q.view}&date=${today()}${q.hide ? `&hide=${q.hide}` : ''}`);
    },
    'cal-add': (e, el) => openReminderForm(null, { date: el.dataset.date || today() }),
    'cal-reminder': async (e, el) => openReminderForm(await db.require('reminders', el.dataset.id, 'Reminder')),
    'cal-day': (e, el) => {
      const key = el.dataset.date;
      const list = events.filter((x) => x.date === key && !hidden.has(x.kind));
      const m = openModal({
        title: fmtDate(key),
        size: 'sm',
        body: html`<div class="cal__events">${list.map(eventChip)}</div>`,
        actions: { 'cal-reminder': async (ev, target) => { m.close(); openReminderForm(await db.require('reminders', target.dataset.id, 'Reminder')); } },
      });
    },
    'cal-permission': async () => {
      const p = await requestBrowserPermission();
      if (p === 'granted') { await saveSettings({ notifications: { browser: true } }); toast('Browser notifications enabled', 'success'); }
      else toast('Permission was not granted. In-app alerts remain available.', 'warning');
    },
  },
  changes: {
    'cal-toggle': (e, el) => {
      if (el.checked) hidden.delete(el.value); else hidden.add(el.value);
      const q = currentQuery();
      setQuery({ view: q.view, date: q.date, hide: [...hidden].join(',') });
      navigate(location.hash, { replace: true });
    },
  },
};
