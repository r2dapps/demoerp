import { STORES } from '../core/constants.js';
import { nowIso } from '../core/utils.js';
import { dataService } from '../db/dataService.js';

export async function listIntegrations() {
  return dataService.getAll(STORES.INTEGRATIONS);
}

export async function updateIntegration(id, patch) {
  return dataService.saveIntegration(id, patch);
}

export async function testIntegrationConnection(id) {
  const item = await dataService.get(STORES.INTEGRATIONS, id);
  if (!item) return { ok: false, message: 'Integration not found.' };
  if (!item.proxyEndpoint) {
    const msg = 'No backend proxy URL configured. Manual mode remains active.';
    await dataService.saveIntegration(id, {
      connectionStatus: 'disconnected',
      lastCheckedAt: nowIso(),
      lastError: msg,
    });
    return { ok: false, message: msg };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(item.proxyEndpoint);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('Invalid protocol');
    }
  } catch {
    const msg = 'Invalid proxy URL. Use an https:// backend endpoint.';
    await dataService.saveIntegration(id, {
      connectionStatus: 'error',
      lastCheckedAt: nowIso(),
      lastError: msg,
    });
    return { ok: false, message: msg };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(parsedUrl.toString(), { method: 'GET', signal: controller.signal });
    clearTimeout(timer);
    if (resp.ok) {
      await dataService.saveIntegration(id, {
        connectionStatus: 'connected',
        lastCheckedAt: nowIso(),
        lastError: '',
      });
      return { ok: true, message: 'Proxy endpoint responded successfully.' };
    }
    const msg = `Proxy responded with HTTP ${resp.status}.`;
    await dataService.saveIntegration(id, {
      connectionStatus: 'error',
      lastCheckedAt: nowIso(),
      lastError: msg,
    });
    return { ok: false, message: msg };
  } catch (err) {
    const msg = err?.name === 'AbortError'
      ? 'Connection timed out after 5 seconds.'
      : 'Could not reach proxy endpoint (offline, blocked, or CORS disabled).';
    await dataService.saveIntegration(id, {
      connectionStatus: 'error',
      lastCheckedAt: nowIso(),
      lastError: msg,
    });
    return { ok: false, message: msg };
  }
}
