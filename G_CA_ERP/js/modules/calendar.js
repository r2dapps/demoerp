import { CLOSED_COMPLIANCE_STATUSES, STORES } from '../core/constants.js';
import { escapeHtml, formatDateIN, todayIST } from '../core/utils.js';
import { dataService } from '../db/dataService.js';
import { openModal, showToast } from '../ui/components.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export async function renderCalendar(container) {
  const today = todayIST();
  let view = 'month'; // month | week
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7)) - 1;
  let weekStartStr = getWeekStart(today);

  const render = async () => {
    const [compliance, tasks, leads, invoices] = await Promise.all([
      dataService.getAll(STORES.COMPLIANCE),
      dataService.getAll(STORES.TASKS),
      dataService.getAll(STORES.LEADS),
      dataService.getAll(STORES.INVOICES),
    ]);

    const eventsByDate = new Map();
    const pushEvt = (date, evt) => {
      if (!date) return;
      const key = date.slice(0, 10);
      if (!eventsByDate.has(key)) eventsByDate.set(key, []);
      eventsByDate.get(key).push(evt);
    };

    compliance.filter((c) => c.dueDate && !CLOSED_COMPLIANCE_STATUSES.includes(c.status))
      .forEach((c) => pushEvt(c.dueDate, { kind: 'compliance', label: `${c.category}: ${c.formOrTitle}` }));
    tasks.filter((t) => t.dueDate && t.status !== 'completed')
      .forEach((t) => pushEvt(t.dueDate, { kind: 'task', label: `${t.kind === 'reminder' ? 'Reminder' : 'Task'}: ${t.title}` }));
    leads.filter((l) => l.followUpDate && l.status !== 'converted' && l.status !== 'lost')
      .forEach((l) => pushEvt(l.followUpDate, { kind: 'followup', label: `Follow-up: ${l.name}` }));
    invoices.filter((i) => i.dueDate && i.balanceAmount > 0 && i.status !== 'cancelled')
      .forEach((i) => pushEvt(i.dueDate, { kind: 'payment', label: `Due: ${i.invoiceNumber}` }));

    let heading = `${MONTHS[month]} ${year}`;
    let gridHtml = '';

    if (view === 'month') {
      const firstDow = new Date(year, month, 1).getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const prevDays = new Date(year, month, 0).getDate();
      const cells = [];

      for (let i = firstDow - 1; i >= 0; i--) {
        const d = prevDays - i;
        const pm = month === 0 ? 11 : month - 1;
        const py = month === 0 ? year - 1 : year;
        cells.push({ date: fmtYMD(py, pm, d), day: d, other: true });
      }
      for (let d = 1; d <= daysInMonth; d++) {
        cells.push({ date: fmtYMD(year, month, d), day: d, other: false });
      }
      while (cells.length % 7 !== 0) {
        const d = cells.length - (firstDow + daysInMonth) + 1;
        const nm = month === 11 ? 0 : month + 1;
        const ny = month === 11 ? year + 1 : year;
        cells.push({ date: fmtYMD(ny, nm, d), day: d, other: true });
      }

      gridHtml = `
        <div class="calendar-grid">
          ${DOW.map((d) => `<div class="calendar-dow">${d}</div>`).join('')}
          ${cells.map((c) => {
            const evts = eventsByDate.get(c.date) || [];
            return `<div class="calendar-cell ${c.other ? 'other-month' : ''} ${c.date === today ? 'today' : ''}">
              <div class="calendar-day-num">${c.day}</div>
              ${evts.slice(0, 3).map((ev) => `<div class="cal-event ${ev.kind}" title="${escapeHtml(ev.label)}">${escapeHtml(ev.label)}</div>`).join('')}
              ${evts.length > 3 ? `<div class="text-muted" style="font-size:10px;">+${evts.length - 3} more</div>` : ''}
            </div>`;
          }).join('')}
        </div>
      `;
    } else {
      const start = new Date(`${weekStartStr}T00:00:00`);
      const weekDays = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(start.getTime() + i * 86400000);
        weekDays.push(fmtYMD(d.getFullYear(), d.getMonth(), d.getDate()));
      }
      heading = `${formatDateIN(weekDays[0])} – ${formatDateIN(weekDays[6])}`;
      gridHtml = `
        <div class="calendar-grid">
          ${DOW.map((d, idx) => `<div class="calendar-dow">${d} ${weekDays[idx].slice(8)}</div>`).join('')}
          ${weekDays.map((dt) => {
            const evts = eventsByDate.get(dt) || [];
            return `<div class="calendar-cell ${dt === today ? 'today' : ''}" style="min-height:220px;">
              ${evts.map((ev) => `<div class="cal-event ${ev.kind}" title="${escapeHtml(ev.label)}">${escapeHtml(ev.label)}</div>`).join('')}
            </div>`;
          }).join('')}
        </div>
      `;
    }

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <button type="button" class="btn btn-sm" id="cal-prev">Prev</button>
          <button type="button" class="btn btn-sm" id="cal-today">Today</button>
          <button type="button" class="btn btn-sm" id="cal-next">Next</button>
          <strong style="margin-left:6px;">${escapeHtml(heading)}</strong>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-sm ${view === 'month' ? 'btn-primary' : ''}" id="cal-view-month">Month</button>
          <button type="button" class="btn btn-sm ${view === 'week' ? 'btn-primary' : ''}" id="cal-view-week">Week</button>
          <button type="button" class="btn btn-primary btn-sm" id="add-reminder-btn">Add Reminder</button>
        </div>
      </div>
      <div class="panel">${gridHtml}</div>
      <div class="flex gap-3 mt-3" style="font-size:11.5px;color:var(--text-secondary);flex-wrap:wrap;">
        <span><span class="pill pill-warning">Compliance</span> Deadlines</span>
        <span><span class="pill pill-accent">Task</span> Tasks &amp; Reminders</span>
        <span><span class="pill pill-info">Follow-up</span> Lead Follow-ups</span>
        <span><span class="pill pill-danger">Payment</span> Invoice Due Dates</span>
      </div>
    `;

    container.querySelector('#cal-prev')?.addEventListener('click', () => {
      if (view === 'month') { month--; if (month < 0) { month = 11; year--; } }
      else { weekStartStr = addDays(weekStartStr, -7); }
      render();
    });
    container.querySelector('#cal-next')?.addEventListener('click', () => {
      if (view === 'month') { month++; if (month > 11) { month = 0; year++; } }
      else { weekStartStr = addDays(weekStartStr, 7); }
      render();
    });
    container.querySelector('#cal-today')?.addEventListener('click', () => {
      year = Number(today.slice(0, 4));
      month = Number(today.slice(5, 7)) - 1;
      weekStartStr = getWeekStart(today);
      render();
    });
    container.querySelector('#cal-view-month')?.addEventListener('click', () => { view = 'month'; render(); });
    container.querySelector('#cal-view-week')?.addEventListener('click', () => { view = 'week'; render(); });
    container.querySelector('#add-reminder-btn')?.addEventListener('click', () => openReminderModal(render));
  };

  await render();
}

function openReminderModal(onSaved) {
  const close = openModal({
    title: 'Add Manual Reminder',
    size: 'sm',
    bodyHtml: `
      <form id="rem-form" class="form-grid" style="grid-template-columns:1fr;">
        <div class="form-field"><label class="form-label">Title <span class="req">*</span></label><input class="input" name="title" required></div>
        <div class="form-field"><label class="form-label">Date <span class="req">*</span></label><input class="input" type="date" name="dueDate" value="${todayIST()}" required></div>
        <div class="form-field"><label class="form-label">Notes</label><textarea class="textarea" name="description"></textarea></div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn-primary" data-save>Save Reminder</button>`,
    onMount: (modal, close) => {
      modal.querySelector('[data-cancel]').addEventListener('click', close);
      modal.querySelector('[data-save]').addEventListener('click', async () => {
        const fd = new FormData(modal.querySelector('#rem-form'));
        const title = String(fd.get('title') || '').trim();
        if (!title) return showToast('Title is required.', 'error');
        await dataService.saveTask({
          kind: 'reminder',
          title,
          dueDate: fd.get('dueDate'),
          description: fd.get('description'),
          priority: 'medium',
          status: 'todo',
        });
        close();
        showToast('Reminder added.', 'success');
        if (onSaved) onSaved();
      });
    },
  });
}

function fmtYMD(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function getWeekStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  const diff = d.getDay();
  const s = new Date(d.getTime() - diff * 86400000);
  return fmtYMD(s.getFullYear(), s.getMonth(), s.getDate());
}

function addDays(dateStr, delta) {
  const d = new Date(`${dateStr}T00:00:00`);
  const n = new Date(d.getTime() + delta * 86400000);
  return fmtYMD(n.getFullYear(), n.getMonth(), n.getDate());
}
