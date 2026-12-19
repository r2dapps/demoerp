/**
 * Alerts derived from live data (overdue and upcoming items) plus manual reminders.
 * In-app alerts are always computed; browser notifications are sent only when enabled in
 * Settings, supported by the browser and permission is granted. Nothing runs while the app is closed.
 */

import { db } from '../data/db.js';
import { getSettings } from './settings.js';
import { today, addDays, fmtDate, num } from '../core/utils.js';
import { COMPLIANCE_DONE, LEAD_OPEN } from '../data/models.js';

const NOTIFIED_KEY = 'cafm.notified';

export async function computeAlerts() {
  const s = getSettings().notifications;
  const t = today();
  const horizon = addDays(t, Number(s.daysBefore) || 7);
  const [clients, compliance, tasks, leads, invoices, reminders, comms] = await Promise.all([
    db.list('clients'), db.list('compliance'), db.list('tasks'), db.list('leads'), db.list('invoices'), db.list('reminders'), db.list('communications'),
  ]);
  const cname = new Map(clients.map((c) => [c.id, c.name]));
  const alerts = [];
  const sev = (date) => (date < t ? 'overdue' : date === t ? 'today' : 'upcoming');

  if (s.compliance) {
    for (const c of compliance) {
      if (!c.dueDate || COMPLIANCE_DONE.includes(c.status) || c.dueDate > horizon) continue;
      alerts.push({ key: `cmp:${c.id}:${c.dueDate}`, kind: 'Compliance', date: c.dueDate, severity: sev(c.dueDate), title: `${c.type} ${c.period || ''} - ${cname.get(c.clientId) || 'Unknown client'}`, href: `#/compliance/view/${c.id}` });
    }
  }
  if (s.tasks) {
    for (const k of tasks) {
      if (!k.dueDate || k.status === 'Done' || k.dueDate > horizon) continue;
      alerts.push({ key: `tsk:${k.id}:${k.dueDate}`, kind: 'Task', date: k.dueDate, severity: sev(k.dueDate), title: k.title, href: `#/tasks/view/${k.id}` });
    }
  }
  if (s.followUps) {
    for (const l of leads) {
      if (!l.followUpDate || !LEAD_OPEN.includes(l.status) || l.followUpDate > horizon) continue;
      alerts.push({ key: `led:${l.id}:${l.followUpDate}`, kind: 'Lead follow-up', date: l.followUpDate, severity: sev(l.followUpDate), title: l.name, href: `#/leads/view/${l.id}` });
    }
    for (const m of comms) {
      if (!m.followUpDate || m.followUpDone || m.followUpDate > horizon) continue;
      alerts.push({ key: `com:${m.id}:${m.followUpDate}`, kind: 'Client follow-up', date: m.followUpDate, severity: sev(m.followUpDate), title: `${m.subject || m.type} - ${cname.get(m.clientId) || ''}`, href: `#/communications?q=${encodeURIComponent(m.subject || '')}` });
    }
  }
  if (s.invoices) {
    for (const i of invoices) {
      if (!i.dueDate || !['Unpaid', 'Partially Paid'].includes(i.status) || i.dueDate > horizon) continue;
      alerts.push({ key: `inv:${i.id}:${i.dueDate}`, kind: 'Payment due', date: i.dueDate, severity: sev(i.dueDate), title: `${i.number} - ${cname.get(i.clientId) || ''} (balance ${num(i.balance).toFixed(2)})`, href: `#/billing/invoice/${i.id}` });
    }
  }
  if (s.reminders) {
    for (const r of reminders) {
      if (r.done || !r.date || r.date > horizon) continue;
      alerts.push({ key: `rem:${r.id}:${r.date}`, kind: 'Reminder', date: r.date, time: r.time, severity: sev(r.date), title: r.title, href: '#/calendar', notify: r.notify !== false });
    }
  }
  const order = { overdue: 0, today: 1, upcoming: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity] || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function browserNotificationsSupported() {
  return 'Notification' in window;
}

export async function requestBrowserPermission() {
  if (!browserNotificationsSupported()) return 'unsupported';
  if (Notification.permission === 'granted' || Notification.permission === 'denied') return Notification.permission;
  return Notification.requestPermission();
}

function readNotified() {
  try {
    const v = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '{}');
    return v.date === today() ? v : { date: today(), keys: [] };
  } catch { return { date: today(), keys: [] }; }
}

/** Send browser notifications for overdue and due-today items not yet notified today. */
export function dispatchBrowserNotifications(alerts) {
  const s = getSettings().notifications;
  if (!s.browser || !browserNotificationsSupported() || Notification.permission !== 'granted') return 0;
  const state = readNotified();
  const sent = new Set(state.keys);
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  let count = 0;
  for (const a of alerts) {
    if (a.severity === 'upcoming' || sent.has(a.key) || a.notify === false) continue;
    if (a.kind === 'Reminder' && a.severity === 'today' && a.time && a.time > hhmm) continue;
    try {
      const n = new Notification(`${a.kind}${a.severity === 'overdue' ? ' overdue' : ' due today'}`, { body: `${a.title} (${fmtDate(a.date)})`, tag: a.key });
      n.onclick = () => { window.focus(); location.hash = a.href; n.close(); };
      sent.add(a.key);
      count++;
    } catch (err) {
      console.warn('Notification failed', err);
      break;
    }
  }
  try { localStorage.setItem(NOTIFIED_KEY, JSON.stringify({ date: state.date, keys: [...sent] })); } catch { /* ignore */ }
  return count;
}
