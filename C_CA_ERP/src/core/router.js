/**
 * Hash router. URLs look like #/clients, #/clients/<id>, #/compliance/gst?status=Overdue.
 * The first segment selects the module; remaining segments and the query string are passed to it.
 */

import { emit } from './events.js';

export function parseHash(hash = location.hash) {
  const clean = hash.replace(/^#\/?/, '');
  const [path, queryString = ''] = clean.split('?');
  const segments = path.split('/').filter(Boolean).map(decodeURIComponent);
  const query = Object.fromEntries(new URLSearchParams(queryString));
  return { module: segments[0] || 'dashboard', segments: segments.slice(1), query, path };
}

export function navigate(path, { replace = false } = {}) {
  const target = path.startsWith('#') ? path : `#/${path.replace(/^\//, '')}`;
  if (replace) {
    history.replaceState(null, '', target);
    emit('route', parseHash(target));
  } else if (location.hash === target) {
    emit('route', parseHash(target));
  } else {
    location.hash = target;
  }
}

/** Update query params without adding a history entry or re-rendering. */
export function setQuery(params) {
  const cur = parseHash();
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...cur.query, ...params })) {
    if (v !== '' && v !== null && v !== undefined && v !== false) q.set(k, v);
  }
  const qs = q.toString();
  history.replaceState(null, '', `#/${cur.path}${qs ? `?${qs}` : ''}`);
}

export function startRouter() {
  window.addEventListener('hashchange', () => emit('route', parseHash()));
  emit('route', parseHash());
}
