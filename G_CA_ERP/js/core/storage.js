export async function getStorageEstimate() {
  if (!navigator.storage || typeof navigator.storage.estimate !== 'function') {
    return { supported: false, usage: 0, quota: 0, percent: 0 };
  }
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    const percent = quota > 0 ? Math.min(100, Math.round((usage / quota) * 1000) / 10) : 0;
    return { supported: true, usage, quota, percent };
  } catch {
    return { supported: false, usage: 0, quota: 0, percent: 0 };
  }
}

export async function requestPersistentStorage() {
  if (!navigator.storage || typeof navigator.storage.persist !== 'function') {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
