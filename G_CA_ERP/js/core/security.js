/**
 * Local 4-digit PIN hashing using Web Crypto API (salted SHA-256).
 * Note: Client-side PIN protects against casual screen access on a shared browser;
 * it does not encrypt IndexedDB against DevTools inspection.
 */

const PIN_RE = /^\d{4}$/;

export function isValidPin(pin) {
  return PIN_RE.test(String(pin || ''));
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateSalt() {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export async function hashPin(pin, salt) {
  const data = new TextEncoder().encode(`${salt}:${String(pin)}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function verifyPin(pin, salt, expectedHash) {
  if (!isValidPin(pin) || !salt || !expectedHash) return false;
  const actual = await hashPin(pin, salt);
  if (actual.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}
