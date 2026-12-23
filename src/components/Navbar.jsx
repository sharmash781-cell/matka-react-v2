import React from 'react';
import { useChart, getChartDisplayName } from '../context/ChartContext';
import { Zap, Settings2 } from 'lucide-react';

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

export const Navbar = () => {
  const { setActiveTab, setShowAdminModal, activeChartName, activeChart, activeTab } = useChart();

  const isPana =
    activeChart?.chartType === 'pana' || /\b(PANA|PANEL)\b/i.test(activeChartName || '');
  const displayName = getChartDisplayName(activeChartName, activeChart);
  const tabLabel = TAB_LABELS[activeTab] || 'Chart';

  return (
    <header className="sticky top-0 z-50 px-3 py-2 sm:px-6 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto flex justify-between items-center gap-3">

        {/* Brand Logo */}
        <div
          className="flex items-center gap-2.5 cursor-pointer shrink-0"
          onClick={() => setActiveTab('editor')}
        >
          <div className="bg-gradient-to-tr from-pink-600 to-purple-600 p-1.5 sm:p-2 rounded-xl shadow-lg shadow-pink-500/25">
            <Zap className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
          <h1 className="text-base sm:text-lg font-black tracking-tight text-white leading-none">
            Number-Cal{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-purple-400">
              Pro
            </span>
          </h1>
        </div>

        {/* Active Chart Badge */}
        {activeChartName && (
          <div className="hidden sm:flex items-center gap-2 bg-slate-900/80 border border-slate-800 rounded-full pl-3 pr-1.5 py-1 min-w-0">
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

        {/* Store / Backup */}
        <button
          onClick={() => setShowAdminModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black shadow-md transition active:scale-95 border bg-slate-900 border-slate-700 text-amber-300 hover:bg-slate-800 shrink-0"
          title="Manage Store & Backup"
        >
          <Settings2 className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden xs:inline sm:inline">Manage Store &amp; Backup</span>
        </button>
      </div>
    </header>
  );
};
