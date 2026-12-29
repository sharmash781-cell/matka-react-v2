// In-app 1-tap OTA Live Updater powered by @capgo/capacitor-updater (Capacitor 6).
// Safe no-op on Web/PC (falls back to clean reload). Zero uninstalls required for app updates!

import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { JWALA_APP_VERSION, OTA_MANIFEST_URL } from '../config/supabaseConfig';
import { isNativeAndroidApp } from './nativeLiveSync';

const CHECK_TIMEOUT_MS = 8000;

export function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

export async function notifyNativeAppReady() {
  if (!isNativeAndroidApp()) return;
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // Safe ignore if plugin unavailable
  }
}

export async function getActiveAppVersion() {
  if (!isNativeAndroidApp()) return JWALA_APP_VERSION;
  try {
    const info = await CapacitorUpdater.current();
    const ver = info?.bundle?.version;
    if (ver && ver !== 'builtin' && /^\d+\.\d+\.\d+/.test(ver)) {
      return ver;
    }
  } catch {
    // Fallback to embedded constant
  }
  return JWALA_APP_VERSION;
}

export async function checkForAppUpdate() {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS) : null;

  try {
    const currentVersion = await getActiveAppVersion();
    const res = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    });
    if (!res.ok) {
      return { ok: false, currentVersion, error: `Update check failed (${res.status})` };
    }
    const data = await res.json();
    const latestVersion = (data?.version || '').trim();
    const url = (data?.url || '').trim();
    if (!latestVersion || !url) {
      return { ok: false, currentVersion, error: 'Invalid update manifest' };
    }

    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    return {
      ok: true,
      hasUpdate,
      currentVersion,
      version: latestVersion,
      latestVersion,
      url,
      checksum: data?.checksum || '',
      title: data?.title || '',
      notes: data?.notes || '',
      changes: Array.isArray(data?.changes) ? data.changes : []
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion: JWALA_APP_VERSION,
      error: err?.name === 'AbortError' ? 'Update check timed out' : 'No internet connection'
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function applyAppUpdate(updateInfo, onProgress) {
  if (!isNativeAndroidApp()) {
    window.location.reload();
    return { ok: true };
  }

  const { version, latestVersion, url, checksum } = updateInfo || {};
  const resolvedVersion = String(version || latestVersion || '').trim();
  const resolvedUrl = String(url || '').trim();
  if (!resolvedVersion || !resolvedUrl) {
    return { ok: false, error: 'Missing update version or URL.' };
  }

  let listenerHandle = null;
  try {
    if (typeof onProgress === 'function') {
      listenerHandle = await CapacitorUpdater.addListener('download', (info) => {
        if (info && typeof info.percent === 'number') {
          onProgress(Math.min(100, Math.max(0, Math.round(info.percent))));
        }
      });
    }

    const downloadOpts = { url: resolvedUrl, version: resolvedVersion };
    if (checksum) downloadOpts.checksum = checksum;

    const bundle = await CapacitorUpdater.download(downloadOpts);
    if (!bundle || !bundle.id) {
      return { ok: false, error: 'Download failed. Please try again.' };
    }

    if (typeof onProgress === 'function') onProgress(100);
    await CapacitorUpdater.set(bundle);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not install update.' };
  } finally {
    if (listenerHandle && typeof listenerHandle.remove === 'function') {
      try {
        await listenerHandle.remove();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
