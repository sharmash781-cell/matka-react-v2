import React, { useEffect, useState } from 'react';

// Fast GPU-only launch splash transition (~1.15s total + 250ms fade-out).
export const JwalaLaunchIntro = ({ onDone }) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setFading(true), 920);
    const t2 = setTimeout(() => onDone?.(), 1180);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [onDone]);

  return (
    <div
      className={`fixed inset-0 z-[100000] flex flex-col items-center justify-center bg-[#030712] transition-opacity duration-250 select-none ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="relative flex items-center justify-center">
        <div className="absolute w-32 h-32 rounded-full bg-sky-500/20 blur-2xl jwala-intro-glow" />
        <div className="relative p-1.5 rounded-[28px] bg-gradient-to-tr from-sky-500 via-cyan-300 to-amber-300 shadow-2xl shadow-sky-500/35 jwala-intro-logo">
          <img
            src="./jwala-logo.jpg"
            alt="Jwala"
            className="w-24 h-24 rounded-[22px] object-cover bg-slate-950"
          />
        </div>
      </div>

      <div className="mt-5 text-center jwala-intro-text">
        <h1 className="text-3xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-sky-300 via-cyan-200 to-amber-300">
          Jwala
        </h1>
        <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-slate-400 mt-1">
          Private Edition
        </p>
      </div>

      <div className="mt-7 w-40 h-1 rounded-full bg-slate-800/90 overflow-hidden">
        <div className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300 jwala-intro-bar" />
      </div>
    </div>
  );
};
