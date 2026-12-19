export class AppError extends Error {
  constructor(message, code = 'APP_ERROR', details = null) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message, fieldErrors = {}) {
    super(message, 'VALIDATION_ERROR', fieldErrors);
    this.name = 'ValidationError';
    this.fieldErrors = fieldErrors;
  }
}

export class StorageError extends AppError {
  constructor(message, cause = null) {
    super(message, 'STORAGE_ERROR', cause);
    this.name = 'StorageError';
  }
}

export function getErrorMessage(err) {
  if (!err) return 'An unexpected error occurred.';
  if (typeof err === 'string') return err;
  if (err.fieldErrors && Object.keys(err.fieldErrors).length > 0) {
    return Object.values(err.fieldErrors)[0];
  }
  return err.message || 'An unexpected error occurred.';
}
