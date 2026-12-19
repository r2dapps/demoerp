/** Global search across the main stores. */

import { db } from '../data/db.js';
import { matchesSearch } from '../core/utils.js';

export async function globalSearch(term, limit = 6) {
  const t = term.trim();
  if (t.length < 2) return [];
  const [clients, leads, invoices, compliance, tasks, docs] = await Promise.all([
    db.list('clients'), db.list('leads'), db.list('invoices'), db.list('compliance'), db.list('tasks'), db.list('documents'),
  ]);
  const cname = new Map(clients.map((c) => [c.id, c.name]));
  const groups = [
    {
      title: 'Clients',
      items: clients.filter((c) => matchesSearch(c, t, ['name', 'code', 'pan', 'gstin', 'tan', 'cin', 'mobile', 'email', 'contactPerson']))
        .slice(0, limit).map((c) => ({ label: c.name, sub: [c.code, c.pan, c.gstin].filter(Boolean).join(' | '), href: `#/clients/${c.id}` })),
    },
    {
      title: 'Leads',
      items: leads.filter((l) => matchesSearch(l, t, ['name', 'mobile', 'email', 'service']))
        .slice(0, limit).map((l) => ({ label: l.name, sub: `${l.status}${l.mobile ? ` | ${l.mobile}` : ''}`, href: `#/leads/view/${l.id}` })),
    },
    {
      title: 'Invoices',
      items: invoices.filter((i) => matchesSearch(i, t, ['number', (i) => cname.get(i.clientId)]))
        .slice(0, limit).map((i) => ({ label: i.number, sub: `${cname.get(i.clientId) || ''} | ${i.status}`, href: `#/billing/invoice/${i.id}` })),
    },
    {
      title: 'Compliance',
      items: compliance.filter((c) => matchesSearch(c, t, ['type', 'period', 'acknowledgement', (c) => cname.get(c.clientId)]))
        .slice(0, limit).map((c) => ({ label: `${c.type} ${c.period || ''}`, sub: `${cname.get(c.clientId) || ''} | ${c.status}`, href: `#/compliance/view/${c.id}` })),
    },
    {
      title: 'Tasks',
      items: tasks.filter((k) => matchesSearch(k, t, ['title', 'description']))
        .slice(0, limit).map((k) => ({ label: k.title, sub: k.status, href: `#/tasks/view/${k.id}` })),
    },
    {
      title: 'Documents',
      items: docs.filter((d) => matchesSearch(d, t, ['fileName', 'category', 'description', 'ocrText']))
        .slice(0, limit).map((d) => ({ label: d.fileName, sub: `${cname.get(d.clientId) || ''} | ${d.category}`, href: `#/documents?q=${encodeURIComponent(d.fileName)}` })),
    },
  ];
  return groups.filter((g) => g.items.length);
}
