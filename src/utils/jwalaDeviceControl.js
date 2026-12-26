// Pure ES module for Jwala multi-device presence (with OS hardware ID + fingerprint dedup),
// shared 4-digit mPIN verification (bcrypt server-side + salted SHA-256 offline cache),
// remote lock, and hidden admin RPC calls.
// Uses plain fetch with ONLY the opaque publishable key in the `apikey` header.

import { Device } from '@capacitor/device';
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  JWALA_APP_VERSION
} from '../config/supabaseConfig';
import { isNativeAndroidApp } from './nativeLiveSync';

const DEVICE_ID_KEY = 'jwala_device_id_v1';
const DEVICE_COOKIE_KEY = 'jwala_did';
const DEVICE_IDB_NAME = 'jwala_device_meta_v1';
const DEVICE_IDB_STORE = 'meta';
const BLOCKED_CACHE_KEY = 'jwala_device_blocked_v1';
const ADMIN_SESSION_KEY = 'jwala_admin_session_v1';
const MPIN_OFFLINE_KEY = 'jwala_mpin_offline_v1';
const REQUEST_TIMEOUT_MS = 8000;

let cachedHardwareId = null;
let cachedFingerprint = null;
let cachedMemoryDeviceId = null;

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

async function sha256Hex(input) {
  try {
    if (window.crypto?.subtle && typeof TextEncoder !== 'undefined') {
      const data = new TextEncoder().encode(String(input));
      const hashBuf = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fall through to deterministic JS hash
  }
  // Lightweight FNV-1a double-pass fallback for non-secure contexts
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const s = String(input);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    (h1 ^ h2).toString(16).padStart(8, '0') +
    ((h1 + h2) >>> 0).toString(16).padStart(8, '0')
  );
}

// 3-layer device_id persistence: localStorage + 1-year cookie + IndexedDB
function readCookieDeviceId() {
  try {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${DEVICE_COOKIE_KEY}=([^;]+)`));
    return match ? decodeURIComponent(match[1]) : '';
  } catch {
    return '';
  }
}

function writeCookieDeviceId(id) {
  try {
    const maxAge = 60 * 60 * 24 * 365;
    document.cookie = `${DEVICE_COOKIE_KEY}=${encodeURIComponent(id)}; max-age=${maxAge}; path=/; SameSite=Lax`;
  } catch {
    // Ignore cookie errors
  }
}

function idbReadDeviceId() {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve('');
      const req = indexedDB.open(DEVICE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          req.result.createObjectStore(DEVICE_IDB_STORE);
        } catch {
          // ignore
        }
      };
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction(DEVICE_IDB_STORE, 'readonly');
          const getReq = tx.objectStore(DEVICE_IDB_STORE).get('device_id');
          getReq.onsuccess = () => resolve(typeof getReq.result === 'string' ? getReq.result : '');
          getReq.onerror = () => resolve('');
        } catch {
          resolve('');
        }
      };
      req.onerror = () => resolve('');
    } catch {
      resolve('');
    }
  });
}

function idbWriteDeviceId(id) {
  try {
    if (typeof indexedDB === 'undefined') return;
    const req = indexedDB.open(DEVICE_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      try {
        req.result.createObjectStore(DEVICE_IDB_STORE);
      } catch {
        // ignore
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(DEVICE_IDB_STORE, 'readwrite');
        tx.objectStore(DEVICE_IDB_STORE).put(id, 'device_id');
      } catch {
        // ignore
      }
    };
  } catch {
    // ignore
  }
}

export function persistCanonicalDeviceId(id) {
  if (!id || id.length < 8 || id.length > 120) return;
  cachedMemoryDeviceId = id;
  try {
    window.localStorage.setItem(DEVICE_ID_KEY, id);
  } catch {
    // ignore
  }
  writeCookieDeviceId(id);
  idbWriteDeviceId(id);
}

export function getOrCreateDeviceId() {
  if (cachedMemoryDeviceId) return cachedMemoryDeviceId;

  let existing = '';
  try {
    existing = window.localStorage.getItem(DEVICE_ID_KEY) || '';
  } catch {
    existing = '';
  }
  if (!existing || existing.length < 8) {
    existing = readCookieDeviceId();
  }
  if (existing && existing.length >= 8 && existing.length <= 120) {
    persistCanonicalDeviceId(existing);
    return existing;
  }

  let id = '';
  if (typeof window.crypto?.randomUUID === 'function') {
    id = `jw_${window.crypto.randomUUID()}`;
  } else {
    id = `jw_${randomHex(16)}`;
  }
  persistCanonicalDeviceId(id);
  return id;
}

async function resolveBestDeviceId() {
  const syncId = getOrCreateDeviceId();
  const idbId = await idbReadDeviceId();
  if (idbId && idbId.length >= 8 && idbId.length <= 120 && idbId !== syncId) {
    // Check if localStorage was wiped while IndexedDB survived
    let lsVal = '';
    try { lsVal = window.localStorage.getItem(DEVICE_ID_KEY) || ''; } catch {}
    if (!lsVal || lsVal === syncId) {
      persistCanonicalDeviceId(idbId);
      return idbId;
    }
  }
  return syncId;
}

// Real OS-level Android ANDROID_ID via @capacitor/device (survives reinstalls & data clears!)
export async function getNativeHardwareId() {
  if (cachedHardwareId !== null) return cachedHardwareId || null;
  if (!isNativeAndroidApp()) {
    cachedHardwareId = '';
    return null;
  }
  try {
    const info = await Device.getId();
    const raw = (info?.identifier || '').trim();
    if (raw && raw.length >= 6) {
      cachedHardwareId = `aid_${raw.slice(0, 120)}`;
      return cachedHardwareId;
    }
  } catch {
    // Older native shell without @capacitor/device safely falls back to fingerprint + IDB
  }
  cachedHardwareId = '';
  return null;
}

// Stable hardware/browser fingerprint (sorted physical screen dims so rotation never splits a phone)
export async function getStableDeviceFingerprint() {
  if (cachedFingerprint) return cachedFingerprint;
  try {
    const sw = typeof window !== 'undefined' ? window.screen?.width || 0 : 0;
    const sh = typeof window !== 'undefined' ? window.screen?.height || 0 : 0;
    const minDim = Math.min(sw, sh);
    const maxDim = Math.max(sw, sh);
    const dpr = typeof window !== 'undefined' ? Number((window.devicePixelRatio || 1).toFixed(2)) : 1;
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0;
    const touch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
    const tz = (() => {
      try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
    })();
    const lang = typeof navigator !== 'undefined' ? (navigator.language || '') : '';
    const info = detectDeviceInfo();
    const baseModel = info.deviceModel.split('(')[0].trim();

    let gpu = '';
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      }
    } catch {
      gpu = '';
    }

    const raw = `${info.platform === 'android_apk' ? 'apk' : 'web'}|${baseModel}|${minDim}x${maxDim}@${dpr}|c${cores}|t${touch}|${tz}|${lang}|${gpu}`;
    cachedFingerprint = `fp_${await sha256Hex(raw)}`;
    return cachedFingerprint;
  } catch {
    return null;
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

  // Use physical screen dimensions (sorted min×max) instead of fluctuating window.innerHeight
  const sw = typeof window !== 'undefined' ? window.screen?.width || 0 : 0;
  const sh = typeof window !== 'undefined' ? window.screen?.height || 0 : 0;
  const minDim = Math.min(sw, sh);
  const maxDim = Math.max(sw, sh);
  const deviceModel = minDim > 0 && maxDim > 0 ? `${label} (${minDim}×${maxDim})` : label;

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
  const [deviceId, hardwareId, fingerprint] = await Promise.all([
    resolveBestDeviceId(),
    getNativeHardwareId(),
    getStableDeviceFingerprint()
  ]);
  const info = detectDeviceInfo();
  const data = await callSupabaseRpc('jwala_device_heartbeat', {
    p_device_id: deviceId,
    p_platform: info.platform,
    p_device_model: info.deviceModel,
    p_app_version: info.appVersion,
    p_is_launch: Boolean(isLaunch),
    p_hardware_id: hardwareId,
    p_fingerprint: fingerprint
  });

  if (data && data.ok) {
    const canonicalId = data.canonical_device_id || deviceId;
    if (canonicalId && canonicalId !== deviceId) {
      persistCanonicalDeviceId(canonicalId);
    }
    const blocked = Boolean(data.is_blocked);
    setCachedBlockedState(blocked);
    return {
      ok: true,
      deviceId: canonicalId,
      isBlocked: blocked,
      deviceLabel: data.device_label || '',
      mpinVersion: Number(data.mpin_version || 1)
    };
  }

  // If offline or unreachable, keep previous cached block status (fail-open for unblocked devices)
  return {
    ok: false,
    deviceId,
    isBlocked: getCachedBlockedState(),
    mpinVersion: null,
    offline: Boolean(data?.offline)
  };
}

// === SHARED 4-DIGIT APP mPIN (Server bcrypt + salted SHA-256 offline fallback) ===
export function getCachedMpinVersion() {
  try {
    const raw = window.localStorage.getItem(MPIN_OFFLINE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.version ? Number(parsed.version) : null;
  } catch {
    return null;
  }
}

export async function verifyAppMpin(pin) {
  const cleanPin = String(pin || '').trim();
  if (!/^\d{4}$/.test(cleanPin)) {
    return { ok: false, error: 'Enter a 4-digit mPIN' };
  }

  const res = await callSupabaseRpc('jwala_verify_mpin', { p_pin: cleanPin });
  if (res && res.ok) {
    const ver = Number(res.mpin_version || 1);
    const hash = await sha256Hex(`jwala_mpin_v1:${ver}:${cleanPin}`);
    try {
      window.localStorage.setItem(MPIN_OFFLINE_KEY, JSON.stringify({ hash, version: ver }));
    } catch {
      // ignore storage errors
    }
    return { ok: true, mpinVersion: ver };
  }

  // Offline fallback: verify against previously verified salted SHA-256 hash
  if (res && res.offline) {
    try {
      const raw = window.localStorage.getItem(MPIN_OFFLINE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved?.hash && saved?.version) {
          const checkHash = await sha256Hex(`jwala_mpin_v1:${saved.version}:${cleanPin}`);
          if (checkHash === saved.hash) {
            return { ok: true, mpinVersion: Number(saved.version), offline: true };
          }
          return { ok: false, error: 'Incorrect mPIN. Please try again.' };
        }
      }
    } catch {
      // ignore
    }
    return { ok: false, error: 'Internet required to verify mPIN the first time.' };
  }

  return { ok: false, error: res?.error || 'Incorrect mPIN. Please try again.' };
}

export async function adminChangeAppMpin(token, currentPassword, newMpin) {
  const res = await callSupabaseRpc('jwala_admin_change_mpin', {
    p_token: token || '',
    p_current_password: currentPassword || '',
    p_new_mpin: String(newMpin || '').trim()
  });
  if (res && res.ok) {
    const ver = Number(res.mpin_version || 1);
    const hash = await sha256Hex(`jwala_mpin_v1:${ver}:${String(newMpin).trim()}`);
    try {
      window.localStorage.setItem(MPIN_OFFLINE_KEY, JSON.stringify({ hash, version: ver }));
    } catch {
      // ignore
    }
  }
  return res;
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
