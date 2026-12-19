/** Minimal publish/subscribe bus for decoupled modules. */

const listeners = new Map();

export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event)?.delete(fn);
}

export function emit(event, payload) {
  const set = listeners.get(event);
  if (set) {
    for (const fn of [...set]) {
      try { fn(payload); } catch (err) { console.error(`Listener for ${event} failed`, err); }
    }
  }
  const any = listeners.get('*');
  if (any) for (const fn of [...any]) { try { fn({ event, payload }); } catch (err) { console.error(err); } }
}
