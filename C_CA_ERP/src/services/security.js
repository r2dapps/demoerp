/**
 * 4-digit PIN lock.
 *
 * The PIN is never stored. A PBKDF2-SHA-256 hash with a random salt is kept in settings.security.
 * Failed attempts are persisted so reloading the page does not reset the lockout.
 * A one-time recovery code (also stored only as a hash) removes the PIN if it is forgotten.
 *
 * Scope: the PIN stops casual access to the screen on a shared computer. It does not encrypt
 * the database; someone with developer tools on this browser profile can still read IndexedDB.
 */

import { getSettings, saveSettings } from './settings.js';
import { AppError } from '../core/errors.js';

const ITERATIONS = 150000;
const MAX_FREE_ATTEMPTS = 5;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let locked = false;

export const isLocked = () => locked;
export const setLocked = (v) => { locked = !!v; };

export function cryptoAvailable() {
  return !!(globalThis.crypto && crypto.subtle && window.isSecureContext);
}

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(secret, saltB64, iterations = ITERATIONS) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations }, key, 256);
  return toB64(bits);
}

function randomSalt() {
  return toB64(crypto.getRandomValues(new Uint8Array(16)));
}

/** Constant-time comparison of two base64 strings. */
function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function securitySettings() {
  return getSettings().security || {};
}

export function hasPin() {
  return !!securitySettings().pinHash;
}

export function isValidPin(pin) {
  return /^\d{4}$/.test(String(pin));
}

function generateRecoveryCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = [...bytes].map((b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

const normaliseCode = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Set or replace the PIN. Returns the new recovery code, which is shown once. */
export async function setPin(pin) {
  if (!cryptoAvailable()) throw new AppError('PIN lock needs a secure context. Open the application over https or http://localhost.');
  if (!isValidPin(pin)) throw new AppError('The PIN must be exactly 4 digits.');
  if (/^(\d)\1{3}$/.test(pin) || ['1234', '4321', '0123', '9876'].includes(pin)) {
    throw new AppError('Choose a less predictable PIN than repeated or sequential digits.');
  }
  const salt = randomSalt();
  const recoverySalt = randomSalt();
  const recoveryCode = generateRecoveryCode();
  await saveSettings({
    security: {
      pinHash: await derive(pin, salt),
      salt,
      iterations: ITERATIONS,
      recoveryHash: await derive(normaliseCode(recoveryCode), recoverySalt),
      recoverySalt,
      failedAttempts: 0,
      lockedUntil: null,
      pinSetAt: new Date().toISOString(),
    },
  });
  return recoveryCode;
}

export async function removePin() {
  await saveSettings({ security: { pinHash: '', salt: '', recoveryHash: '', recoverySalt: '', failedAttempts: 0, lockedUntil: null, pinSetAt: null } });
}

/** Milliseconds until another attempt is allowed (0 when allowed). */
export function lockoutRemaining() {
  const until = securitySettings().lockedUntil;
  if (!until) return 0;
  return Math.max(0, new Date(until).getTime() - Date.now());
}

async function recordFailure() {
  const s = securitySettings();
  const failed = (s.failedAttempts || 0) + 1;
  let lockedUntil = null;
  if (failed >= MAX_FREE_ATTEMPTS) {
    // 30 s after 5 failures, doubling for every further failure, capped at 30 minutes.
    const ms = Math.min(30 * 60 * 1000, 30000 * 2 ** (failed - MAX_FREE_ATTEMPTS));
    lockedUntil = new Date(Date.now() + ms).toISOString();
  }
  await saveSettings({ security: { failedAttempts: failed, lockedUntil } });
  return { failed, lockedUntil };
}

/**
 * @returns {Promise<{ok:boolean, waitMs?:number, attemptsLeft?:number}>}
 */
export async function verifyPin(pin) {
  const wait = lockoutRemaining();
  if (wait > 0) return { ok: false, waitMs: wait };
  const s = securitySettings();
  if (!s.pinHash) return { ok: true };
  const hash = await derive(String(pin), s.salt, s.iterations || ITERATIONS);
  if (same(hash, s.pinHash)) {
    if (s.failedAttempts || s.lockedUntil) await saveSettings({ security: { failedAttempts: 0, lockedUntil: null } });
    return { ok: true };
  }
  const { failed, lockedUntil } = await recordFailure();
  return { ok: false, waitMs: lockedUntil ? lockoutRemaining() : 0, attemptsLeft: Math.max(0, MAX_FREE_ATTEMPTS - failed) };
}

/** A correct recovery code removes the PIN so a new one can be set. */
export async function useRecoveryCode(code) {
  const wait = lockoutRemaining();
  if (wait > 0) return { ok: false, waitMs: wait };
  const s = securitySettings();
  if (!s.recoveryHash) return { ok: false };
  const hash = await derive(normaliseCode(code), s.recoverySalt, s.iterations || ITERATIONS);
  if (same(hash, s.recoveryHash)) {
    await removePin();
    return { ok: true };
  }
  const { lockedUntil } = await recordFailure();
  return { ok: false, waitMs: lockedUntil ? lockoutRemaining() : 0 };
}
