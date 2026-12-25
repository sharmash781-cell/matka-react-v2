import React, { useRef, useState } from 'react';
import { ShieldOff, RefreshCw } from 'lucide-react';
import { getShortDeviceId } from '../utils/jwalaDeviceControl';

export const JwalaBlockedScreen = ({ deviceId, onCheckAgain, onOpenDeviceAdmin }) => {
  const [checking, setChecking] = useState(false);
  const logoTapsRef = useRef([]);

  const handleLogoTap = () => {
    const now = Date.now();
    const recent = logoTapsRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    if (recent.length >= 5) {
      logoTapsRef.current = [];
      onOpenDeviceAdmin?.();
      return;
    }
    logoTapsRef.current = recent;
  };

  const handleRetry = async () => {
    if (checking || !onCheckAgain) return;
    setChecking(true);
    try {
      await onCheckAgain();
    } finally {
      setTimeout(() => setChecking(false), 350);
    }
  };

  return (
    <div className="fixed inset-0 z-[9990] flex items-center justify-center p-5 bg-[#040812] text-slate-100 font-poppins">
      <div className="jwala-modal-card w-full max-w-sm rounded-3xl border border-rose-500/35 bg-slate-950/95 p-6 text-center shadow-2xl shadow-black/70 space-y-5">
        <button
          type="button"
          onClick={handleLogoTap}
          className="mx-auto block rounded-2xl focus:outline-none select-none active:scale-95 transition-transform"
          aria-label="Jwala"
        >
          <img
            src="./jwala-logo.jpg"
            alt="Jwala"
            className="w-16 h-16 rounded-2xl object-cover border border-sky-400/50 jwala-logo-aura mx-auto"
          />
        </button>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[11px] font-black uppercase tracking-wider">
            <ShieldOff className="w-3.5 h-3.5" />
            <span>Access Restricted</span>
          </div>
          <h2 className="text-xl font-black text-white">App Access Paused</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            This device has been paused by the administrator. Please contact the admin to restore access.
          </p>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl py-2.5 px-4 flex items-center justify-between text-xs font-mono">
          <span className="text-slate-500">Device ID</span>
          <span className="text-sky-300 font-black tracking-wider">
            #{getShortDeviceId(deviceId)}
          </span>
        </div>

        <button
          type="button"
          onClick={handleRetry}
          disabled={checking}
          className="jwala-press w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-cyan-500 hover:brightness-110 text-slate-950 font-black text-sm py-3 shadow-lg shadow-sky-500/25 disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
          <span>{checking ? 'Checking...' : 'Check Again'}</span>
        </button>
      </div>
    </div>
  );
};
