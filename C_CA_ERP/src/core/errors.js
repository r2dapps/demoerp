/** Centralized error types and handling. */

export class AppError extends Error {
  constructor(message, { code = 'APP_ERROR', details = null, cause } = {}) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
    if (cause) this.cause = cause;
  }
}

export class ValidationError extends AppError {
  constructor(errors, message = 'Please correct the highlighted fields') {
    super(message, { code: 'VALIDATION', details: errors });
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

export class NotFoundError extends AppError {
  constructor(what = 'Record') {
    super(`${what} not found`, { code: 'NOT_FOUND' });
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message) {
    super(message, { code: 'CONFLICT' });
    this.name = 'ConflictError';
  }
}

let notifier = null;
const log = [];
const MAX_LOG = 100;

/** The UI registers a notifier (toast) at startup. */
export function setErrorNotifier(fn) { notifier = fn; }

export function getErrorLog() { return [...log]; }

export function userMessage(err) {
  if (!err) return 'Unknown error';
  if (err instanceof AppError) return err.message;
  if (err.name === 'QuotaExceededError') return 'Browser storage is full. Free space by deleting documents or exporting and clearing old data.';
  if (err.name === 'AbortError') return 'The operation was cancelled.';
  if (err.name === 'ConstraintError') return 'A record with the same unique value already exists.';
  if (err.name === 'NotAllowedError') return 'The browser blocked this action. Check site permissions.';
  return err.message || String(err);
}

export function handleError(err, context = '') {
  const message = userMessage(err);
  log.unshift({ at: new Date().toISOString(), context, message, stack: err?.stack || '' });
  if (log.length > MAX_LOG) log.length = MAX_LOG;
  if (!(err instanceof AppError)) console.error(`[${context || 'app'}]`, err);
  if (notifier) notifier(message, 'error');
  return message;
}

/** Wraps an async handler so any rejection is routed to handleError. */
export function guard(fn, context) {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      handleError(err, context);
      return undefined;
    }
  };
}

export function installGlobalHandlers() {
  window.addEventListener('error', (e) => handleError(e.error || new Error(e.message), 'window'));
  window.addEventListener('unhandledrejection', (e) => handleError(e.reason, 'promise'));
}
