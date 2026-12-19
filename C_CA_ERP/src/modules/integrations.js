/** Integration management: status, enable switch, configuration, connection tests. */

import { html, raw } from '../core/dom.js';
import { navigate } from '../core/router.js';
import { listIntegrations, defOf, getIntegration, saveIntegration, isConfigured, statusOf, testConnection } from '../services/integrations.js';
import { logActivity } from '../services/activity.js';
import { getSettings } from '../services/settings.js';
import { openFormModal } from '../ui/form.js';
import { toast } from '../ui/toast.js';
import { pageHeader, badge, btn } from '../ui/components.js';
import { fmtDateTime } from '../core/utils.js';
import { AppError } from '../core/errors.js';

const refresh = () => navigate(location.hash, { replace: true });

async function render() {
  const list = await listIntegrations();
  return html`${pageHeader({ title: 'Integrations', subtitle: 'Optional. Every feature works without them.' })}
  <div class="alert alert--info">
    This application never stores private API keys. Integrations marked <strong>Requires backend</strong> call a proxy service you host, which keeps the provider credentials and forwards requests.
    The proxy contract is described in docs/INTEGRATIONS.md. Requests run only while this application is open.
  </div>
  <section class="card">${list.map(({ def, rec }) => {
    const st = statusOf(def, rec);
    const configured = isConfigured(def, rec);
    return html`<div class="integration">
      <div class="integration__main">
        <h3>${def.name}</h3>
        <p class="text-sm text-muted">${def.description}</p>
        <div class="integration__meta">
          ${badge(st.label, st.tone)}
          ${badge(configured ? 'Configured' : 'Not configured', configured ? 'info' : '')}
          ${def.requiresBackend ? badge('Requires backend', 'warning') : badge('Direct webhook', 'accent')}
          ${rec.lastTestAt ? html`<span class="text-sm text-muted">Last checked ${fmtDateTime(rec.lastTestAt)}</span>` : ''}
        </div>
        ${rec.lastError ? html`<div class="alert alert--danger mt-8">${rec.lastError}</div>` : ''}
      </div>
      <div class="integration__actions">
        <label class="switch" title="${configured ? 'Enable or disable' : 'Configure first'}"><input type="checkbox" data-change="int-toggle" data-id="${def.id}"${rec.enabled ? raw(' checked') : ''}${configured ? '' : raw(' disabled')} aria-label="Enable ${def.name}"><span></span></label>
        ${btn('Configure', 'int-config', { sm: true, attrs: `data-id="${def.id}"` })}
        ${btn('Test connection', 'int-test', { sm: true, attrs: `data-id="${def.id}"`, disabled: !configured })}
      </div>
    </div>`;
  })}</section>`;
}

async function configure(id) {
  const def = defOf(id);
  const rec = await getIntegration(id);
  return openFormModal({
    title: `Configure ${def.name}`,
    fields: def.fields,
    values: { ...rec.config },
    ctx: { settings: getSettings() },
    intro: html`<div class="alert alert--warning">${def.requiresBackend
      ? 'Enter the base URL of your proxy. Do not paste provider API keys here; they belong on the proxy server.'
      : 'The webhook URL is stored in this browser and is visible to anyone with access to this browser profile.'}</div>`,
    onSubmit: async (data) => {
      if (Object.values(data).some((v) => typeof v === 'string' && /(\bsk-[A-Za-z0-9]{12,}|api[_-]?key=|secret=|access_token=|Bearer\s)/i.test(v))) {
        throw new AppError('This looks like it contains a secret. Keep secrets on your backend proxy.');
      }
      await saveIntegration(id, { config: data, lastError: '', lastSuccessAt: null });
      await logActivity('integration', `${def.name} configuration updated`);
      toast('Configuration saved. Test the connection, then enable it.', 'success');
      refresh();
    },
  });
}

export default {
  key: 'integrations',
  title: 'Integrations',
  icon: 'plug',
  render,
  actions: {
    'int-config': (e, el) => configure(el.dataset.id),
    'int-test': async (e, el) => {
      el.disabled = true;
      try {
        await testConnection(el.dataset.id);
        toast('Connection successful', 'success');
      } finally {
        refresh();
      }
    },
  },
  changes: {
    'int-toggle': async (e, el) => {
      const def = defOf(el.dataset.id);
      await saveIntegration(def.id, { enabled: el.checked });
      await logActivity('integration', `${def.name} ${el.checked ? 'enabled' : 'disabled'}`);
      toast(`${def.name} ${el.checked ? 'enabled' : 'disabled'}`, 'success');
      refresh();
    },
  },
};
