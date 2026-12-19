/** Activity log: an append-only audit trail shown on the dashboard and record detail pages. */

import { db } from '../data/db.js';
import { nowISO } from '../core/utils.js';

/**
 * @param {string} action   short verb, e.g. "created", "status changed"
 * @param {string} message  human readable sentence
 * @param {{entityType?:string, entityId?:string, clientId?:string, leadId?:string}} refs
 */
export async function logActivity(action, message, refs = {}) {
  try {
    await db.create('activities', {
      action,
      message,
      entityType: refs.entityType || '',
      entityId: refs.entityId || '',
      clientId: refs.clientId || '',
      leadId: refs.leadId || '',
      at: nowISO(),
    }, { silent: true });
  } catch (err) {
    console.error('Activity log failed', err);
  }
}

export async function recentActivities(limit = 15) {
  const all = await db.list('activities');
  return all.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
}

export async function activitiesFor({ clientId, leadId, entityId }) {
  const all = await db.list('activities');
  return all
    .filter((a) => (clientId && a.clientId === clientId) || (leadId && a.leadId === leadId) || (entityId && a.entityId === entityId))
    .sort((a, b) => (a.at < b.at ? 1 : -1));
}
