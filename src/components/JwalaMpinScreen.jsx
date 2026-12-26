import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Lock, Delete, RotateCcw, RefreshCw, ShieldCheck, AlertCircle } from 'lucide-react';
import { verifyAppMpin } from '../utils/jwalaDeviceControl';

// Fisher-Yates shuffle for YONO SBI-style randomized numeric keypad
function createShuffledDigits() {
  const arr = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const JwalaMpinScreen = ({ onUnlocked, onOpenDeviceAdmin }) => {
  const [digits, setDigits] = useState(() => createShuffledDigits());
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [shaking, setShaking] = useState(false);
  const logoTapsRef = useRef([]);

  const reshuffle = useCallback(() => {
    setDigits(createShuffledDigits());
  }, []);

  // Re-shuffle whenever the lock screen mounts
  useEffect(() => {
    reshuffle();
  }, [reshuffle]);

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

  const triggerShakeError = useCallback(
    (msg) => {
      setError(msg);
      setShaking(true);
      setPin('');
      reshuffle();
      setTimeout(() => setShaking(false), 420);
    },
    [reshuffle]
  );

  const submitPin = useCallback(
    async (fullPin) => {
      if (verifying || fullPin.length !== 4) return;
      setVerifying(true);
      setError('');
      try {
        const res = await verifyAppMpin(fullPin);
        if (res && res.ok) {
          onUnlocked?.(res.mpinVersion);
        } else {
          triggerShakeError(res?.error || 'Incorrect mPIN. Please try again.');
        }
      } finally {
        setVerifying(false);
      }
    },
    [verifying, onUnlocked, triggerShakeError]
  );

  const handlePressDigit = useCallback(
    (d) => {
      if (verifying || pin.length >= 4) return;
      setError('');
      const next = pin + d;
      setPin(next);
      if (next.length === 4) {
        submitPin(next);
      }
    },
    [pin, verifying, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (verifying || !pin.length) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, [pin.length, verifying]);

  const handleClear = useCallback(() => {
    if (verifying) return;
    setError('');
    setPin('');
  }, [verifying]);

  // Support physical keyboard input on PC
  useEffect(() => {
    const onKeyDown = (e) => {
      if (/^[0-9]$/.test(e.key)) {
        handlePressDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Escape') {
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePressDigit, handleBackspace, handleClear]);

  return (
    <div className="fixed inset-0 z-[9980] flex flex-col items-center justify-between bg-[#040916] text-slate-100 font-poppins px-5 pt-[max(2.25rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))] select-none overflow-y-auto">
      {/* Subtle ambient glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-sky-500/12 blur-3xl" />
        <div className="absolute -bottom-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-indigo-500/12 blur-3xl" />
      </div>

      {/* TOP BRAND & TITLE */}
      <div className="relative z-10 flex flex-col items-center text-center mt-2">
        <button
          type="button"
          onClick={handleLogoTap}
          className="rounded-2xl focus:outline-none active:scale-95 transition-transform duration-75"
          aria-label="Jwala"
        >
          <img
            src="./jwala-logo.jpg"
            alt="Jwala"
            className="w-16 h-16 rounded-2xl object-cover border border-sky-400/55 shadow-lg shadow-sky-500/25"
          />
        </button>

        <h1 className="text-xl font-black text-white mt-3.5 tracking-tight">
          Enter App mPIN
        </h1>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Unlock <span className="text-sky-300 font-bold">Jwala</span> with your 4-digit security PIN
        </p>

        <div className="inline-flex items-center gap-1.5 mt-2.5 px-2.5 py-1 rounded-full bg-sky-500/10 border border-sky-400/30 text-sky-300 text-[10px] font-bold">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Randomized Secure Keypad</span>
        </div>
      </div>

      {/* MIDDLE: 4 PIN DOTS + STATUS */}
      <div className="relative z-10 flex flex-col items-center my-4">
        <div
          className={`flex items-center gap-4 px-6 py-4 rounded-2xl bg-slate-900/75 border border-slate-800/90 ${
            shaking ? 'jwala-shake border-rose-500/60' : ''
          }`}
        >
          {[0, 1, 2, 3].map((i) => {
            const filled = i < pin.length;
            return (
              <div
                key={i}
                className={`w-4 h-4 rounded-full border-2 transition-all duration-100 ${
                  filled
                    ? 'bg-sky-400 border-cyan-200 scale-110 shadow-[0_0_12px_rgba(56,189,248,0.7)]'
                    : 'bg-transparent border-slate-600'
                }`}
              />
            );
          })}
        </div>

        <div className="h-7 mt-2.5 flex items-center justify-center">
          {verifying ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-300">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              Checking mPIN...
            </span>
          ) : error ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-300">
              <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
              {error}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Lock className="w-3 h-3" />
              Numbers shuffle every time for safety
            </span>
          )}
        </div>
      </div>

      {/* BOTTOM: YONO SBI-STYLE SHUFFLED 3x4 KEYPAD */}
      <div className="relative z-10 w-full max-w-[300px] space-y-2.5">
        <div className="grid grid-cols-3 gap-3">
          {digits.slice(0, 9).map((d) => (
            <button
              key={d}
              type="button"
              disabled={verifying}
              onClick={() => handlePressDigit(d)}
              className="h-14 rounded-2xl bg-slate-900/95 border border-slate-700/80 text-white text-2xl font-black font-mono shadow-md active:bg-sky-500/25 active:border-sky-400 active:scale-90 transition-transform duration-75 disabled:opacity-50"
            >
              {d}
            </button>
          ))}

          {/* Bottom row: Clear | 10th shuffled digit | Backspace */}
          <button
            type="button"
            disabled={verifying}
            onClick={handleClear}
            className="h-14 rounded-2xl bg-slate-950/90 border border-slate-800 text-amber-300 text-xs font-black uppercase tracking-wider flex flex-col items-center justify-center gap-0.5 active:scale-90 transition-transform duration-75 disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="text-[9px]">Clear</span>
          </button>

          <button
            type="button"
            disabled={verifying}
            onClick={() => handlePressDigit(digits[9])}
            className="h-14 rounded-2xl bg-slate-900/95 border border-slate-700/80 text-white text-2xl font-black font-mono shadow-md active:bg-sky-500/25 active:border-sky-400 active:scale-90 transition-transform duration-75 disabled:opacity-50"
          >
            {digits[9]}
          </button>

          <button
            type="button"
            disabled={verifying}
            onClick={handleBackspace}
            className="h-14 rounded-2xl bg-slate-950/90 border border-slate-800 text-rose-300 flex items-center justify-center active:scale-90 transition-transform duration-75 disabled:opacity-50"
            aria-label="Delete digit"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
