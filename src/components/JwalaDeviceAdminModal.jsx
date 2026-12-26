import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Shield,
  Smartphone,
  Monitor,
  Globe,
  RefreshCw,
  LogOut,
  Eye,
  EyeOff,
  Lock,
  User,
  Search,
  Check,
  Pencil,
  Ban,
  CheckCircle2,
  Trash2,
  KeyRound,
  AlertCircle,
  Users,
  Wifi,
  ShieldAlert
} from 'lucide-react';
import {
  getOrCreateDeviceId,
  getShortDeviceId,
  getStoredAdminSession,
  saveAdminSession,
  clearAdminSession,
  adminLogin,
  adminVerifySession,
  adminListDevices,
  adminManageDevice,
  adminChangeCredentials,
  adminChangeAppMpin,
  adminLogout
} from '../utils/jwalaDeviceControl';

function formatRelativeTime(iso, serverTimeIso) {
  if (!iso) return 'Never';
  const nowMs = serverTimeIso ? new Date(serverTimeIso).getTime() : Date.now();
  const thenMs = new Date(iso).getTime();
  if (Number.isNaN(thenMs)) return 'Unknown';
  const diffSec = Math.max(0, Math.floor((nowMs - thenMs) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function formatShortDate(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return '-';
  }
}

function getPlatformMeta(platform) {
  if (platform === 'android_apk') {
    return {
      label: 'Android APK',
      icon: Smartphone,
      badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/35'
    };
  }
  if (platform === 'web_mobile') {
    return {
      label: 'Mobile Web',
      icon: Globe,
      badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/35'
    };
  }
  return {
    label: 'PC / Web',
    icon: Monitor,
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/35'
  };
}

export const JwalaDeviceAdminModal = ({ isOpen, onClose, onStatusChanged }) => {
  const currentDeviceId = useMemo(() => getOrCreateDeviceId(), []);

  // Auth state
  const [session, setSession] = useState(null);
  const [checkingSession, setCheckingSession] = useState(false);

  // Login form state
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Dashboard state
  const [activeTab, setActiveTab] = useState('devices'); // 'devices' | 'security'
  const [devices, setDevices] = useState([]);
  const [summary, setSummary] = useState({ total: 0, online_now: 0, offline: 0, blocked: 0 });
  const [serverTime, setServerTime] = useState(null);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'online' | 'blocked'
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState(null); // { type: 'ok' | 'err', text: '' }
  const [busyDeviceId, setBusyDeviceId] = useState(null);

  // Inline rename / remove / self-block confirms
  const [editingId, setEditingId] = useState(null);
  const [renameInput, setRenameInput] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const [confirmSelfBlockId, setConfirmSelfBlockId] = useState(null);

  // Security / change credentials form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCredPasswords, setShowCredPasswords] = useState(false);
  const [savingCreds, setSavingCreds] = useState(false);

  // Shared 4-digit App mPIN form
  const [mpinAdminPass, setMpinAdminPass] = useState('');
  const [newMpin, setNewMpin] = useState('');
  const [confirmMpin, setConfirmMpin] = useState('');
  const [savingMpin, setSavingMpin] = useState(false);

  const showToast = useCallback((type, text) => {
    setBanner({ type, text });
  }, []);

  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 4000);
    return () => clearTimeout(t);
  }, [banner]);

  const fetchDevices = useCallback(async (tok, { silent = false } = {}) => {
    if (!tok) return;
    if (!silent) setLoadingDevices(true);
    const res = await adminListDevices(tok);
    if (!silent) setLoadingDevices(false);

    if (res && res.ok) {
      setDevices(Array.isArray(res.devices) ? res.devices : []);
      setSummary(res.summary || { total: 0, online_now: 0, offline: 0, blocked: 0 });
      setServerTime(res.server_time || null);
      if (res.username) {
        setSession((prev) => {
          if (!prev || prev.username === res.username) return prev;
          const updated = { ...prev, username: res.username };
          saveAdminSession(updated);
          return updated;
        });
      }
    } else if (res && res.error === 'unauthorized') {
      clearAdminSession();
      setSession(null);
      setLoginError('Session expired. Please sign in again.');
    } else if (!silent) {
      showToast('err', res?.error || 'Could not load devices.');
    }
  }, [showToast]);

  // On modal open: verify saved session silently
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const init = async () => {
      const saved = getStoredAdminSession();
      if (!saved) {
        setSession(null);
        return;
      }
      setCheckingSession(true);
      const res = await adminVerifySession(saved.token);
      if (cancelled) return;
      setCheckingSession(false);

      if (res && res.ok) {
        const verified = {
          token: saved.token,
          username: res.username || saved.username,
          expiresAt: res.expires_at || saved.expiresAt
        };
        saveAdminSession(verified);
        setSession(verified);
        setNewUsername(verified.username || '');
        fetchDevices(verified.token);
      } else {
        clearAdminSession();
        setSession(null);
      }
    };

    init();
    return () => {
      cancelled = true;
    };
  }, [isOpen, fetchDevices]);

  // Auto-refresh devices every 20s while modal is open and logged in
  useEffect(() => {
    if (!isOpen || !session?.token || activeTab !== 'devices') return;
    const id = setInterval(() => {
      fetchDevices(session.token, { silent: true });
    }, 20000);
    return () => clearInterval(id);
  }, [isOpen, session?.token, activeTab, fetchDevices]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleLogin = async (e) => {
    e?.preventDefault();
    if (loginLoading) return;
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await adminLogin(loginUser, loginPass);
      if (res && res.ok && res.token) {
        const nextSession = {
          token: res.token,
          username: res.username,
          expiresAt: res.expires_at
        };
        saveAdminSession(nextSession);
        setSession(nextSession);
        setNewUsername(res.username || '');
        setLoginPass('');
        setActiveTab('devices');
        fetchDevices(res.token);
      } else {
        setLoginError(res?.error || 'Invalid username or password');
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    const tok = session?.token;
    clearAdminSession();
    setSession(null);
    setDevices([]);
    setBanner(null);
    setLoginUser('');
    setLoginPass('');
    if (tok) {
      await adminLogout(tok);
    }
  };

  const handleManageDevice = async (deviceId, action, label = null) => {
    if (!session?.token || busyDeviceId) return;
    setBusyDeviceId(deviceId);
    try {
      const res = await adminManageDevice(session.token, deviceId, action, label);
      if (res && res.ok) {
        setEditingId(null);
        setConfirmRemoveId(null);
        setConfirmSelfBlockId(null);
        const msgMap = {
          block: 'Device blocked immediately.',
          unblock: 'Device unblocked successfully.',
          rename: 'Device label updated.',
          remove: 'Device removed from list.'
        };
        showToast('ok', msgMap[action] || 'Updated.');
        await fetchDevices(session.token, { silent: true });
        if (deviceId === currentDeviceId && (action === 'block' || action === 'unblock')) {
          onStatusChanged?.();
        }
      } else if (res?.error === 'unauthorized') {
        clearAdminSession();
        setSession(null);
        setLoginError('Session expired. Please sign in again.');
      } else {
        showToast('err', res?.error || 'Action failed.');
      }
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleSaveCredentials = async (e) => {
    e?.preventDefault();
    if (!session?.token || savingCreds) return;

    if (!currentPassword) {
      showToast('err', 'Enter your current password to save changes.');
      return;
    }
    const cleanUser = newUsername.trim();
    if (cleanUser.length < 3) {
      showToast('err', 'Username must be at least 3 characters.');
      return;
    }
    if (newPassword && newPassword.length < 4) {
      showToast('err', 'New password must be at least 4 characters.');
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      showToast('err', 'New password and confirm password do not match.');
      return;
    }

    setSavingCreds(true);
    try {
      const res = await adminChangeCredentials(
        session.token,
        currentPassword,
        cleanUser,
        newPassword
      );
      if (res && res.ok) {
        const updatedSession = { ...session, username: res.username || cleanUser };
        saveAdminSession(updatedSession);
        setSession(updatedSession);
        setNewUsername(updatedSession.username);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        showToast(
          'ok',
          'Credentials updated! Other signed-in admin sessions were logged out.'
        );
      } else if (res?.error === 'unauthorized') {
        clearAdminSession();
        setSession(null);
        setLoginError('Session expired. Please sign in again.');
      } else {
        showToast('err', res?.error || 'Failed to update credentials.');
      }
    } finally {
      setSavingCreds(false);
    }
  };

  const handleSaveMpin = async (e) => {
    e?.preventDefault();
    if (!session?.token || savingMpin) return;
    if (!mpinAdminPass) {
      showToast('err', 'Enter your current admin password to change mPIN.');
      return;
    }
    if (!/^\d{4}$/.test(newMpin.trim())) {
      showToast('err', 'New mPIN must be exactly 4 digits (0-9).');
      return;
    }
    if (newMpin.trim() !== confirmMpin.trim()) {
      showToast('err', 'New mPIN and confirm mPIN do not match.');
      return;
    }

    setSavingMpin(true);
    try {
      const res = await adminChangeAppMpin(session.token, mpinAdminPass, newMpin.trim());
      if (res && res.ok) {
        setMpinAdminPass('');
        setNewMpin('');
        setConfirmMpin('');
        showToast('ok', `App mPIN updated for all phones! (v${res.mpin_version || ''})`);
      } else if (res?.error === 'unauthorized') {
        clearAdminSession();
        setSession(null);
        setLoginError('Session expired. Please sign in again.');
      } else {
        showToast('err', res?.error || 'Could not update mPIN.');
      }
    } finally {
      setSavingMpin(false);
    }
  };

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (filterMode === 'online' && !d.is_online) return false;
      if (filterMode === 'blocked' && !d.is_blocked) return false;
      if (!q) return true;
      const haystack = [
        d.device_label,
        d.device_model,
        d.platform,
        d.device_id,
        getShortDeviceId(d.device_id)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [devices, filterMode, searchQuery]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-5 bg-slate-950/82 backdrop-blur-md jwala-modal-backdrop font-poppins"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="jwala-modal-card w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl overflow-hidden border border-sky-500/30 bg-[#070d1d] shadow-2xl shadow-black/80">
        {/* TOP HEADER */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 border-b border-slate-800/90 bg-gradient-to-r from-slate-950 via-[#0a142c] to-slate-950">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="./jwala-logo.jpg"
              alt="Jwala"
              className="w-9 h-9 rounded-xl object-cover border border-sky-400/50 jwala-logo-aura shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm sm:text-base font-black text-transparent bg-clip-text bg-gradient-to-r from-sky-300 via-cyan-200 to-amber-300 truncate">
                  Jwala Control Center
                </h2>
                <Shield className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              </div>
              <p className="text-[10px] text-slate-400 font-medium truncate">
                {session ? `Signed in as ${session.username}` : 'Private Multi-Device Admin'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {session && activeTab === 'devices' && (
              <button
                type="button"
                onClick={() => fetchDevices(session.token)}
                disabled={loadingDevices}
                className="jwala-press p-2 rounded-xl bg-slate-900 border border-slate-700/80 text-sky-300 hover:bg-slate-800 disabled:opacity-50"
                title="Refresh devices"
              >
                <RefreshCw className={`w-4 h-4 ${loadingDevices ? 'animate-spin' : ''}`} />
              </button>
            )}
            {session && (
              <button
                type="button"
                onClick={handleLogout}
                className="jwala-press flex items-center gap-1 px-2.5 py-2 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-300 hover:bg-rose-900/70 text-[11px] font-bold"
                title="Logout"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="jwala-press p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {checkingSession ? (
            <div className="py-12 text-center space-y-3">
              <RefreshCw className="w-6 h-6 text-sky-400 animate-spin mx-auto" />
              <p className="text-xs text-slate-400 font-medium">Checking secure session...</p>
            </div>
          ) : !session ? (
            /* LOGIN VIEW */
            <form onSubmit={handleLogin} className="max-w-sm mx-auto py-3 space-y-4">
              <div className="text-center space-y-1">
                <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center mx-auto text-sky-300 mb-2">
                  <Lock className="w-5 h-5" />
                </div>
                <h3 className="text-base font-black text-white">Admin Sign In</h3>
                <p className="text-[11px] text-slate-400">
                  Manage connected phones, online status, and access.
                </p>
              </div>

              {loginError && (
                <div className="flex items-center gap-2 rounded-xl bg-rose-950/70 border border-rose-500/50 px-3 py-2.5 text-xs font-semibold text-rose-200 jwala-tab-enter">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300">Username</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      autoComplete="username"
                      required
                      value={loginUser}
                      onChange={(e) => setLoginUser(e.target.value)}
                      placeholder="Enter admin username"
                      className="w-full rounded-xl bg-slate-900/90 border border-slate-700/80 pl-9 pr-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-400 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300">Password</label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showLoginPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={loginPass}
                      onChange={(e) => setLoginPass(e.target.value)}
                      placeholder="Enter admin password"
                      className="w-full rounded-xl bg-slate-900/90 border border-slate-700/80 pl-9 pr-10 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-400 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-sky-300"
                      aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                    >
                      {showLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="jwala-press w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-cyan-500 to-sky-400 hover:brightness-110 text-slate-950 font-black text-sm py-3 shadow-lg shadow-sky-500/25 disabled:opacity-60"
              >
                {loginLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <Shield className="w-4 h-4" />
                    <span>Sign In</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            /* AUTHENTICATED DASHBOARD */
            <div className="space-y-4">
              {/* TAB SWITCHER */}
              <div className="grid grid-cols-2 gap-1.5 bg-slate-950/90 border border-slate-800/90 p-1 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setActiveTab('devices')}
                  className={`jwala-press flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-black transition-all ${
                    activeTab === 'devices'
                      ? 'bg-gradient-to-r from-sky-500/25 to-cyan-500/20 text-sky-200 border border-sky-400/40 shadow-sm'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Devices ({summary.total})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('security');
                    setNewUsername(session.username || '');
                  }}
                  className={`jwala-press flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-black transition-all ${
                    activeTab === 'security'
                      ? 'bg-gradient-to-r from-amber-500/25 to-yellow-500/15 text-amber-200 border border-amber-400/40 shadow-sm'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Security</span>
                </button>
              </div>

              {/* FEEDBACK BANNER */}
              {banner && (
                <div
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold jwala-tab-enter border ${
                    banner.type === 'ok'
                      ? 'bg-emerald-950/75 border-emerald-500/45 text-emerald-200'
                      : 'bg-rose-950/75 border-rose-500/45 text-rose-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {banner.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <span>{banner.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBanner(null)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {activeTab === 'devices' ? (
                <div className="space-y-3 jwala-tab-enter">
                  {/* KPI CARDS */}
                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-3 text-center">
                      <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <Users className="w-3 h-3 text-sky-400" />
                        <span>Total</span>
                      </div>
                      <div className="text-xl sm:text-2xl font-black text-white mt-0.5 tabular-nums">
                        {summary.total}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/30 p-3 text-center">
                      <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        <span className="relative flex h-2 w-2">
                          <span className="jwala-online-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                        </span>
                        <span>Online</span>
                      </div>
                      <div className="text-xl sm:text-2xl font-black text-emerald-300 mt-0.5 tabular-nums">
                        {summary.online_now}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-rose-950/30 border border-rose-500/30 p-3 text-center">
                      <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                        <ShieldAlert className="w-3 h-3 text-rose-400" />
                        <span>Blocked</span>
                      </div>
                      <div className="text-xl sm:text-2xl font-black text-rose-300 mt-0.5 tabular-nums">
                        {summary.blocked}
                      </div>
                    </div>
                  </div>

                  {/* FILTER & SEARCH */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="flex items-center gap-1 bg-slate-950/90 border border-slate-800 p-1 rounded-xl shrink-0">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'online', label: 'Online' },
                        { id: 'blocked', label: 'Blocked' }
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFilterMode(f.id)}
                          className={`jwala-press px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                            filterMode === f.id
                              ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                              : 'text-slate-400 hover:text-white border border-transparent'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search phone, label, ID..."
                        className="w-full rounded-xl bg-slate-900/90 border border-slate-800 pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400/70"
                      />
                    </div>
                  </div>

                  {/* DEVICE LIST */}
                  {loadingDevices && devices.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <RefreshCw className="w-5 h-5 text-sky-400 animate-spin mx-auto" />
                      <p className="text-xs text-slate-400">Loading connected devices...</p>
                    </div>
                  ) : filteredDevices.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/50 py-10 px-4 text-center space-y-1.5">
                      <Wifi className="w-6 h-6 text-slate-600 mx-auto" />
                      <p className="text-xs font-bold text-slate-300">No devices match this view</p>
                      <p className="text-[11px] text-slate-500">
                        Devices register automatically when users open Jwala.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredDevices.map((d, idx) => {
                        const meta = getPlatformMeta(d.platform);
                        const PlatformIcon = meta.icon;
                        const isThisDevice = d.device_id === currentDeviceId;
                        const shortId = getShortDeviceId(d.device_id);
                        const displayName =
                          (d.device_label && d.device_label.trim()) ||
                          (d.device_model && d.device_model.split('(')[0].trim()) ||
                          meta.label;
                        const isEditing = editingId === d.device_id;
                        const isConfirmRemove = confirmRemoveId === d.device_id;
                        const isConfirmSelfBlock = confirmSelfBlockId === d.device_id;
                        const isBusy = busyDeviceId === d.device_id;

                        return (
                          <div
                            key={d.device_id}
                            style={{ animationDelay: `${Math.min(idx * 35, 210)}ms` }}
                            className={`jwala-card-stagger rounded-2xl border p-3.5 transition-colors space-y-2.5 ${
                              d.is_blocked
                                ? 'bg-rose-950/20 border-rose-500/35'
                                : d.is_online
                                ? 'bg-slate-900/90 border-emerald-500/30 shadow-sm shadow-emerald-950/30'
                                : 'bg-slate-900/65 border-slate-800/90'
                            }`}
                          >
                            {/* ROW 1: NAME + STATUS */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                <div
                                  className={`p-2 rounded-xl border shrink-0 mt-0.5 ${meta.badgeClass}`}
                                >
                                  <PlatformIcon className="w-4 h-4" />
                                </div>

                                <div className="min-w-0 flex-1">
                                  {isEditing ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        autoFocus
                                        type="text"
                                        maxLength={60}
                                        value={renameInput}
                                        onChange={(e) => setRenameInput(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            handleManageDevice(d.device_id, 'rename', renameInput);
                                          } else if (e.key === 'Escape') {
                                            setEditingId(null);
                                          }
                                        }}
                                        placeholder="e.g. Raju Phone"
                                        className="flex-1 min-w-0 rounded-lg bg-slate-950 border border-sky-400/70 px-2.5 py-1 text-xs font-bold text-white outline-none"
                                      />
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          handleManageDevice(d.device_id, 'rename', renameInput)
                                        }
                                        className="jwala-press p-1.5 rounded-lg bg-emerald-500 text-slate-950 font-black"
                                        title="Save name"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingId(null)}
                                        className="jwala-press p-1.5 rounded-lg bg-slate-800 text-slate-300"
                                        title="Cancel"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs sm:text-sm font-black text-white truncate max-w-[210px] sm:max-w-[280px]">
                                        {displayName}
                                      </span>
                                      {isThisDevice && (
                                        <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300">
                                          This Device
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                                    #{shortId} • {meta.label} • v{d.app_version || '2.1.0'}
                                  </div>
                                </div>
                              </div>

                              {/* STATUS BADGE */}
                              <div className="shrink-0">
                                {d.is_blocked ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[10px] font-black uppercase tracking-wide">
                                    Blocked
                                  </span>
                                ) : d.is_online ? (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-black uppercase tracking-wide">
                                    <span className="relative flex h-1.5 w-1.5">
                                      <span className="jwala-online-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                                    </span>
                                    Online
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400 text-[10px] font-bold uppercase tracking-wide">
                                    Offline
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* ROW 2: META INFO */}
                            <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] text-slate-400 bg-slate-950/55 rounded-xl px-2.5 py-1.5 border border-slate-800/70">
                              <span>
                                Last seen:{' '}
                                <strong className={d.is_online ? 'text-emerald-300' : 'text-slate-200'}>
                                  {formatRelativeTime(d.last_seen_at, serverTime)}
                                </strong>
                              </span>
                              <span>
                                First seen:{' '}
                                <strong className="text-slate-200">
                                  {formatShortDate(d.first_seen_at)}
                                </strong>
                              </span>
                              <span>
                                Opens:{' '}
                                <strong className="text-amber-300 tabular-nums">
                                  {d.open_count || 1}
                                </strong>
                              </span>
                            </div>

                            {/* ROW 3: ACTIONS */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setConfirmRemoveId(null);
                                  setConfirmSelfBlockId(null);
                                  setEditingId(d.device_id);
                                  setRenameInput(d.device_label || '');
                                }}
                                className="jwala-press flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-[11px] font-bold disabled:opacity-50"
                              >
                                <Pencil className="w-3 h-3 text-sky-300" />
                                <span>Rename</span>
                              </button>

                              {d.is_blocked ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleManageDevice(d.device_id, 'unblock')}
                                  className="jwala-press flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-400/35 text-[11px] font-bold disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Unblock</span>
                                </button>
                              ) : isConfirmSelfBlock ? (
                                <div className="flex items-center gap-1 bg-rose-950/80 border border-rose-500/50 rounded-xl px-2 py-1 text-[10px] font-bold text-rose-200">
                                  <span>Block this device?</span>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleManageDevice(d.device_id, 'block')}
                                    className="px-1.5 py-0.5 rounded bg-rose-500 text-white font-black"
                                  >
                                    Yes
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmSelfBlockId(null)}
                                    className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    if (isThisDevice) {
                                      setConfirmRemoveId(null);
                                      setConfirmSelfBlockId(d.device_id);
                                    } else {
                                      handleManageDevice(d.device_id, 'block');
                                    }
                                  }}
                                  className="jwala-press flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-400/35 text-[11px] font-bold disabled:opacity-50"
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>Block</span>
                                </button>
                              )}

                              {isConfirmRemove ? (
                                <div className="flex items-center gap-1 ml-auto bg-rose-950/85 border border-rose-500/50 rounded-xl px-2 py-1 text-[10px] font-bold text-rose-200">
                                  <span>Remove?</span>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleManageDevice(d.device_id, 'remove')}
                                    className="px-1.5 py-0.5 rounded bg-rose-500 text-white font-black"
                                  >
                                    Yes
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemoveId(null)}
                                    className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setConfirmSelfBlockId(null);
                                    setConfirmRemoveId(d.device_id);
                                  }}
                                  className="jwala-press ml-auto flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/25 text-rose-300 border border-rose-400/30 text-[11px] font-bold disabled:opacity-50"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Remove</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <p className="text-[10px] text-slate-500 text-center pt-1">
                    <strong>Block</strong> locks the device immediately. <strong>Remove</strong> clears it from the list (if opened again, it will re-register).
                  </p>
                </div>
              ) : (
                /* SECURITY / CHANGE CREDENTIALS & SHARED mPIN TAB */
                <>
                <form
                  onSubmit={handleSaveCredentials}
                  className="max-w-md mx-auto space-y-4 jwala-tab-enter"
                >
                  <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-white">Change Login Credentials</h3>
                        <p className="text-[11px] text-slate-400">
                          Update your Admin username, password, or both anytime.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCredPasswords((v) => !v)}
                        className="jwala-press p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-sky-300"
                        title={showCredPasswords ? 'Hide passwords' : 'Show passwords'}
                      >
                        {showCredPasswords ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        Current Password <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type={showCredPasswords ? 'text' : 'password'}
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Enter current password"
                        className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">New Username</label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={40}
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                        placeholder="New username (3–40 chars)"
                        className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        New Password{' '}
                        <span className="text-slate-500 font-normal">(leave blank to keep current)</span>
                      </label>
                      <input
                        type={showCredPasswords ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="New password (min 4 chars)"
                        className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-400"
                      />
                    </div>

                    {newPassword.length > 0 && (
                      <div className="space-y-1 jwala-tab-enter">
                        <label className="text-[11px] font-bold text-slate-300">
                          Confirm New Password
                        </label>
                        <input
                          type={showCredPasswords ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-400"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={savingCreds}
                      className="jwala-press w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:brightness-105 text-slate-950 font-black text-sm py-3 shadow-lg shadow-amber-500/20 disabled:opacity-60 mt-1"
                    >
                      {savingCreds ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Save Login Credentials</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-[10px] text-slate-500 text-center">
                    Passwords are encrypted with bcrypt inside Supabase and never stored in plain text.
                  </p>
                </form>

                <form
                  onSubmit={handleSaveMpin}
                  className="max-w-md mx-auto space-y-3 mt-4"
                >
                  <div className="rounded-2xl bg-slate-900/80 border border-sky-500/30 p-4 space-y-3">
                    <div>
                      <h3 className="text-sm font-black text-sky-200 flex items-center gap-1.5">
                        <Lock className="w-4 h-4 text-sky-400" />
                        <span>Change App mPIN (All Phones)</span>
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Everyone uses this same 4-digit mPIN to unlock Jwala.
                      </p>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        Current Admin Password <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type={showCredPasswords ? 'text' : 'password'}
                        required
                        value={mpinAdminPass}
                        onChange={(e) => setMpinAdminPass(e.target.value)}
                        placeholder="Confirm admin password"
                        className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-300">New 4-Digit mPIN</label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          required
                          value={newMpin}
                          onChange={(e) => setNewMpin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="••••"
                          className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-2.5 text-center text-base font-mono font-black tracking-[0.35em] text-sky-200 placeholder-slate-600 outline-none focus:border-sky-400"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-300">Confirm mPIN</label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          required
                          value={confirmMpin}
                          onChange={(e) => setConfirmMpin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="••••"
                          className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-2.5 text-center text-base font-mono font-black tracking-[0.35em] text-sky-200 placeholder-slate-600 outline-none focus:border-sky-400"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingMpin}
                      className="jwala-press w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-400 hover:brightness-105 text-slate-950 font-black text-sm py-2.5 shadow-lg shadow-sky-500/20 disabled:opacity-60"
                    >
                      {savingMpin ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Updating mPIN...</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-4 h-4" />
                          <span>Update Shared mPIN</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
