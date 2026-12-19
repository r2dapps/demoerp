/**
 * Optional integrations. Disabled by default; manual operation never depends on them.
 *
 * Security model: this application never stores private API keys. Integrations that need a secret
 * (WhatsApp Business, email, AI, OCR, payment gateway) talk to a backend proxy you run, which holds the
 * secrets and calls the provider. The proxy contract is in docs/INTEGRATIONS.md.
 * n8n webhooks can be called directly, but the webhook URL is visible to anyone with access to this browser.
 */

import { db } from '../data/db.js';
import { on } from '../core/events.js';
import { nowISO } from '../core/utils.js';
import { AppError } from '../core/errors.js';

const endpointField = { name: 'endpoint', label: 'Proxy base URL', type: 'text', required: true, pattern: 'httpsUrl', placeholder: 'https://proxy.yourfirm.in', full: true, hint: 'Your backend proxy. Secrets stay on the proxy, never in this application.' };

export const N8N_EVENTS = [
  'clients.create', 'clients.update', 'leads.create', 'leads.update', 'compliance.create', 'compliance.update',
  'documents.create', 'documents.update', 'tasks.create', 'tasks.update', 'invoices.create', 'invoices.update',
  'payments.create', 'communications.create',
];

export const INTEGRATIONS = [
  {
    id: 'whatsapp', name: 'WhatsApp Business API', requiresBackend: true,
    description: 'Send WhatsApp messages from Communications through your proxy connected to the WhatsApp Business Platform.',
    fields: [endpointField, { name: 'defaultCountryCode', label: 'Default country code', type: 'text', default: '91' }],
    actions: ['whatsapp/send'],
  },
  {
    id: 'email', name: 'Email API', requiresBackend: true,
    description: 'Send emails from Communications and invoices through your proxy (SMTP or a transactional email provider).',
    fields: [endpointField, { name: 'fromName', label: 'From name', type: 'text' }, { name: 'replyTo', label: 'Reply-to address', type: 'email' }],
    actions: ['email/send'],
  },
  {
    id: 'ai', name: 'AI assistant', requiresBackend: true,
    description: 'Draft client messages from a short instruction. Drafts are always shown for review before use.',
    fields: [endpointField],
    actions: ['ai/draft'],
  },
  {
    id: 'ocr', name: 'OCR', requiresBackend: true,
    description: 'Extract text from uploaded documents so it can be searched and reviewed.',
    fields: [endpointField],
    actions: ['ocr'],
  },
  {
    id: 'payments', name: 'Payment gateway', requiresBackend: true,
    description: 'Create payment links for invoices. Payments received are still recorded against the invoice in Billing.',
    fields: [endpointField],
    actions: ['payments/link'],
  },
  {
    id: 'n8n', name: 'n8n webhooks', requiresBackend: false,
    description: 'Post record changes to an n8n webhook to run your own automations while this application is open.',
    fields: [
      { name: 'webhookUrl', label: 'Webhook URL', type: 'text', required: true, pattern: 'httpsUrl', full: true, hint: 'The URL is visible to anyone who can open this browser profile. Use an n8n webhook with header authentication or IP restrictions where possible.' },
      { name: 'events', label: 'Events to send', type: 'multiselect', full: true, options: N8N_EVENTS },
    ],
    actions: [],
  },
];

export const defOf = (id) => INTEGRATIONS.find((i) => i.id === id);

export async function getIntegration(id) {
  const rec = await db.get('integrations', id);
  return rec || { id, enabled: false, config: {}, lastTestAt: null, lastError: '', lastSuccessAt: null };
}

export async function listIntegrations() {
  const out = [];
  for (const d of INTEGRATIONS) out.push({ def: d, rec: await getIntegration(d.id) });
  return out;
}

export function isConfigured(def, rec) {
  return def.fields.filter((f) => f.required).every((f) => rec.config?.[f.name]);
}

export function statusOf(def, rec) {
  if (!isConfigured(def, rec)) return { label: 'Not configured', tone: '' };
  if (!rec.enabled) return { label: 'Disabled', tone: '' };
  if (rec.lastError) return { label: 'Error', tone: 'danger' };
  if (rec.lastSuccessAt) return { label: 'Connected', tone: 'success' };
  return { label: 'Enabled, not tested', tone: 'warning' };
}

export async function saveIntegration(id, patch) {
  const cur = await getIntegration(id);
  return db.save('integrations', { ...cur, ...patch, id }, { silent: true });
}

export async function isReady(id) {
  const rec = await getIntegration(id);
  return rec.enabled && isConfigured(defOf(id), rec);
}

async function fetchWithTimeout(url, opts = {}, ms = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal, credentials: 'include' });
  } catch (err) {
    if (err.name === 'AbortError') throw new AppError('The request timed out.');
    throw new AppError(`Could not reach the service: ${err.message}. Check the URL, CORS settings and that the service is running.`);
  } finally {
    clearTimeout(timer);
  }
}

async function recordResult(id, error) {
  await saveIntegration(id, error
    ? { lastTestAt: nowISO(), lastError: error }
    : { lastTestAt: nowISO(), lastError: '', lastSuccessAt: nowISO() });
}

export async function testConnection(id) {
  const def = defOf(id);
  const rec = await getIntegration(id);
  if (!isConfigured(def, rec)) throw new AppError('Complete the configuration first.');
  try {
    let res;
    if (id === 'n8n') {
      res = await fetchWithTimeout(rec.config.webhookUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'connection.test', at: nowISO(), source: 'ca-firm-manager' }),
      });
    } else {
      res = await fetchWithTimeout(`${rec.config.endpoint.replace(/\/$/, '')}/health`, { method: 'GET' });
    }
    if (!res.ok) throw new AppError(`Service responded with HTTP ${res.status}.`);
    await recordResult(id, '');
    return true;
  } catch (err) {
    await recordResult(id, err.message || String(err));
    throw err;
  }
}

/**
 * Call a proxy action. JSON in, JSON out. For file uploads pass a FormData body.
 * @returns {Promise<object>}
 */
export async function callIntegration(id, action, body) {
  const def = defOf(id);
  const rec = await getIntegration(id);
  if (!rec.enabled || !isConfigured(def, rec)) throw new AppError(`${def.name} is not enabled. Configure it under Integrations.`);
  const isForm = body instanceof FormData;
  try {
    const res = await fetchWithTimeout(`${rec.config.endpoint.replace(/\/$/, '')}/${action}`, {
      method: 'POST',
      headers: isForm ? undefined : { 'Content-Type': 'application/json' },
      body: isForm ? body : JSON.stringify(body),
    }, 60000);
    const text = await res.text();
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { throw new AppError('The service returned an invalid response.'); }
    if (!res.ok || json.ok === false) throw new AppError(json.error || `Service responded with HTTP ${res.status}.`);
    await recordResult(id, '');
    return json;
  } catch (err) {
    await recordResult(id, err.message || String(err));
    throw err;
  }
}

/* ---------- n8n event forwarding ---------- */

const SKIP_STORES = new Set(['files', 'activities', 'settings', 'integrations']);

function stripBinary(record) {
  if (!record) return record;
  const { blob, ...rest } = record;
  return rest;
}

export function startEventForwarding() {
  on('db:change', async ({ store, type, record }) => {
    if (SKIP_STORES.has(store) || !record || store === '*') return;
    const event = `${store}.${type}`;
    try {
      const rec = await getIntegration('n8n');
      if (!rec.enabled || !rec.config?.webhookUrl) return;
      if (!(rec.config.events || []).includes(event)) return;
      const res = await fetchWithTimeout(rec.config.webhookUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event, at: nowISO(), source: 'ca-firm-manager', data: stripBinary(record) }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      await saveIntegration('n8n', { lastError: `Event ${event} failed: ${err.message}`, lastTestAt: nowISO() }).catch(() => {});
    }
  });
}
