import React, { useRef } from 'react';
import { useChart, useActiveTab, getChartDisplayName } from '../context/ChartContext';
import { JWALA_APP_VERSION } from '../config/supabaseConfig';
import { Settings2, ArrowLeft, Sparkles } from 'lucide-react';

const TAB_LABELS = {
  editor: 'Chart',
  store: 'Store',
  ai: 'AI',
  'ai-trainer': 'AI',
  predict: 'Predict',
  predictor: 'Predict',
  finder: 'Find',
  'chart-finder': 'Find'
};

export const Navbar = ({ onOpenDeviceAdmin, onOpenWhatsNew, onOpenLiveSync }) => {
  const { setShowAdminModal, activeChartName, activeChart } = useChart();
  const { activeTab, setActiveTab, goBack, canGoBack } = useActiveTab();
  const logoTapsRef = useRef([]);

  const isPana =
    activeChart?.chartType === 'pana' || /\b(PANA|PANEL)\b/i.test(activeChartName || '');
  const displayName = getChartDisplayName(activeChartName, activeChart);
  const tabLabel = TAB_LABELS[activeTab] || 'Chart';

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
    setActiveTab('editor');
  };

  return (
    <header className="sticky top-0 z-50 px-3 py-2 sm:px-6 border-b border-slate-800/80 bg-slate-950/95">
      <div className="max-w-7xl mx-auto flex justify-between items-center gap-2 sm:gap-3">

        {/* Brand Logo (hidden 5-tap opens private device admin console) + Version What's New Pill */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className="flex items-center gap-2.5 cursor-pointer shrink-0 select-none active:scale-95 transition-transform duration-75"
            onClick={handleLogoTap}
          >
            <img
              src="./jwala-logo.jpg"
              alt="Jwala"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-sky-400/60 shadow-md shadow-sky-500/25"
            />
            <h1 className="text-lg sm:text-xl font-black tracking-tight leading-none">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300">
                Jwala
              </span>
            </h1>
          </div>
          {onOpenWhatsNew && (
            <button
              type="button"
              onClick={onOpenWhatsNew}
              className="inline-flex items-center gap-1 text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-400/40 cursor-pointer active:scale-95 transition"
              title="See What's New in this update"
            >
              <Sparkles className="w-2.5 h-2.5 text-amber-300" />
              <span>v{JWALA_APP_VERSION}</span>
            </button>
          )}
          {onOpenLiveSync && (
            <button
              type="button"
              onClick={onOpenLiveSync}
              className="inline-flex items-center gap-1 text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-400/45 cursor-pointer active:scale-95 transition"
              title="Check Today's Live Open/Close Sync Status"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Live</span>
            </button>
          )}
        </div>

        {/* Active Chart Badge */}
        {activeChartName && (
          <div className="hidden sm:flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-full pl-3 pr-1.5 py-1 min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {tabLabel}
            </span>
            <span className="text-xs font-black text-amber-300 uppercase tracking-wide truncate max-w-[200px]">
              {displayName}
            </span>
            <span
              className={`text-[9px] font-mono font-black px-2 py-0.5 rounded-full border ${
                isPana
                  ? 'bg-purple-500/20 border-purple-400/50 text-purple-300'
                  : 'bg-blue-500/15 border-blue-400/40 text-blue-300'
              }`}
            >
              {isPana ? 'PANA' : 'JODI'}
            </span>
          </div>
        )}

        {/* Right Controls: Manage Store & Backup + Top-Right Back Arrow */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setShowAdminModal(true)}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black shadow-md border bg-slate-900 border-slate-700 text-amber-300 hover:bg-slate-800 active:scale-95 transition-transform duration-75"
            title="Manage Store & Backup"
          >
            <Settings2 className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden xs:inline sm:inline">Manage Store &amp; Backup</span>
          </button>

          {canGoBack && (
            <button
              type="button"
              onClick={goBack}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black shadow-md border bg-sky-500/15 border-sky-400/45 text-sky-200 hover:bg-sky-500/25 active:scale-95 transition-transform duration-75"
              title="Go Back"
              aria-label="Go Back"
            >
              <ArrowLeft className="w-4 h-4 text-sky-300" />
              <span className="hidden sm:inline">Back</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
