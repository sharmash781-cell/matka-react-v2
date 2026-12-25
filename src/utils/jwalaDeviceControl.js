// Pure ES module for Jwala multi-device presence, remote lock, and hidden admin RPC calls.
// Uses plain fetch with ONLY the opaque publishable key in the `apikey` header.

import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  JWALA_APP_VERSION
} from '../config/supabaseConfig';
import { isNativeAndroidApp } from './nativeLiveSync';

const DEVICE_ID_KEY = 'jwala_device_id_v1';
const BLOCKED_CACHE_KEY = 'jwala_device_blocked_v1';
const ADMIN_SESSION_KEY = 'jwala_admin_session_v1';
const REQUEST_TIMEOUT_MS = 8000;

function randomHex(bytes = 12) {
  try {
    const arr = new Uint8Array(bytes);
    window.crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return (
      Math.random().toString(16).slice(2, 14) +
      Date.now().toString(16).slice(-8)
    );
  }
}

export function getOrCreateDeviceId() {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8 && existing.length <= 120) {
      return existing;
    }
    let id = '';
    if (typeof window.crypto?.randomUUID === 'function') {
      id = `jw_${window.crypto.randomUUID()}`;
    } else {
      id = `jw_${randomHex(16)}`;
    }
    window.localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return `jw_temp_${randomHex(10)}`;
  }
}

export function getShortDeviceId(deviceId) {
  const s = (deviceId || '').replace(/^jw_/, '').replace(/-/g, '');
  return s ? s.slice(0, 8).toUpperCase() : 'UNKNOWN';
}

export function getCachedBlockedState() {
  try {
    return window.localStorage.getItem(BLOCKED_CACHE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCachedBlockedState(blocked) {
  try {
    if (blocked) {
      window.localStorage.setItem(BLOCKED_CACHE_KEY, '1');
    } else {
      window.localStorage.removeItem(BLOCKED_CACHE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getStoredAdminSession() {
  try {
    const raw = window.localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.token) return null;
    if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() <= Date.now()) {
      window.localStorage.removeItem(ADMIN_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveAdminSession(session) {
  try {
    if (!session || !session.token) {
      window.localStorage.removeItem(ADMIN_SESSION_KEY);
      return;
    }
    window.localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors
  }
}

export function clearAdminSession() {
  try {
    window.localStorage.removeItem(ADMIN_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function detectDeviceInfo() {
  const isNative = isNativeAndroidApp();
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isMobileUa = isAndroid || isIOS || /Mobile/i.test(ua);

  let platform = 'web_pc';
  if (isNative) {
    platform = 'android_apk';
  } else if (isMobileUa) {
    platform = 'web_mobile';
  }

  let label = 'Unknown Device';

  if (isAndroid) {
    const verMatch = ua.match(/Android\s([\d.]+)/i);
    const ver = verMatch ? `Android ${verMatch[1]}` : 'Android';
    const modelMatch = ua.match(/Android\s[\d.]+;\s*([^;)]+?)(?:\s+Build\/|;|\))/i);
    let model = modelMatch ? modelMatch[1].trim() : '';
    if (!model || /^k$/i.test(model) || /^wv$/i.test(model) || /^u$/i.test(model)) {
      model = isNative ? 'APK Phone' : 'Mobile';
    }
    label = `${ver} • ${model}`;
  } else if (isIOS) {
    label = /iPad/i.test(ua) ? 'iPad • Safari' : 'iPhone • Safari';
  } else {
    let os = 'Desktop';
    if (/Windows NT/i.test(ua)) os = 'Windows';
    else if (/Mac OS X/i.test(ua)) os = 'macOS';
    else if (/CrOS/i.test(ua)) os = 'ChromeOS';
    else if (/Linux/i.test(ua)) os = 'Linux';

    let browser = 'Web';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/OPR\//i.test(ua)) browser = 'Opera';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Chrome\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua)) browser = 'Safari';

    label = `${os} • ${browser}`;
  }

  const w = typeof window !== 'undefined' ? window.innerWidth : 0;
  const h = typeof window !== 'undefined' ? window.innerHeight : 0;
  const deviceModel = w > 0 && h > 0 ? `${label} (${w}×${h})` : label;

  return {
    platform,
    deviceModel: deviceModel.slice(0, 120),
    appVersion: JWALA_APP_VERSION
  };
}

async function callSupabaseRpc(fnName, payload = {}) {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    return { ok: false, error: 'not_configured', offline: true };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_PUBLISHABLE_KEY
      },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined
    });

    if (!res.ok) {
      return { ok: false, error: `Request failed (${res.status})`, status: res.status };
    }

    const data = await res.json();
    return data && typeof data === 'object' ? data : { ok: false, error: 'Invalid server response' };
  } catch (err) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? 'Connection timed out' : 'Network unavailable',
      offline: true
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function sendDeviceHeartbeat({ isLaunch = false } = {}) {
  const deviceId = getOrCreateDeviceId();
  const info = detectDeviceInfo();
  const data = await callSupabaseRpc('jwala_device_heartbeat', {
    p_device_id: deviceId,
    p_platform: info.platform,
    p_device_model: info.deviceModel,
    p_app_version: info.appVersion,
    p_is_launch: Boolean(isLaunch)
  });

  if (data && data.ok) {
    const blocked = Boolean(data.is_blocked);
    setCachedBlockedState(blocked);
    return {
      ok: true,
      deviceId,
      isBlocked: blocked,
      deviceLabel: data.device_label || ''
    };
  }

  // If offline or unreachable, keep previous cached block status (fail-open for unblocked devices)
  return {
    ok: false,
    deviceId,
    isBlocked: getCachedBlockedState(),
    offline: Boolean(data?.offline)
  };
}

export async function adminLogin(username, password) {
  const deviceId = getOrCreateDeviceId();
  return callSupabaseRpc('jwala_admin_login', {
    p_username: (username || '').trim(),
    p_password: password || '',
    p_device_id: deviceId
  });
}

export async function adminVerifySession(token) {
  return callSupabaseRpc('jwala_admin_verify_session', {
    p_token: token || ''
  });
}

export async function adminListDevices(token) {
  return callSupabaseRpc('jwala_admin_list_devices', {
    p_token: token || ''
  });
}

export async function adminManageDevice(token, deviceId, action, label = null) {
  return callSupabaseRpc('jwala_admin_manage_device', {
    p_token: token || '',
    p_device_id: deviceId || '',
    p_action: action || '',
    p_label: label
  });
}

export async function adminChangeCredentials(token, currentPassword, newUsername, newPassword = '') {
  return callSupabaseRpc('jwala_admin_change_credentials', {
    p_token: token || '',
    p_current_password: currentPassword || '',
    p_new_username: (newUsername || '').trim(),
    p_new_password: newPassword || ''
  });
}

export async function adminLogout(token) {
  return callSupabaseRpc('jwala_admin_logout', {
    p_token: token || ''
  });
}
