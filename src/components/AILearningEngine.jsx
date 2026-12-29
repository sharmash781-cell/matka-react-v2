// Clean Mobile-First AI Hub (Dark Theme, Zero-Lag Lazy-Loaded Classic Isolation)
// Default: SuperAIPatternStudio (0ms cached, fit-to-screen DPBoss chart)
// Optional: Classic (5) Scanners — dynamically lazy-loaded ONLY when switched to Classic!

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import {
  useChart,
  sortChartsByMarketTime,
  stripPanaKeySuffix,
  getChartStorageKey
} from '../context/ChartContext';
import { SuperAIPatternStudio } from './SuperAIPatternStudio';
import { Brain, Sparkles, RefreshCw } from 'lucide-react';

const LazyClassicAIScanners = React.lazy(() =>
  import('./ClassicAIScanners').then((m) => ({ default: m.ClassicAIScanners }))
);

export const AILearningEngine = () => {
  const { charts = {}, activeChartName, setActiveChartName, saveChart } = useChart();

  const chartKeys = useMemo(() => sortChartsByMarketTime(Object.keys(charts)), [charts]);

  const isPanaKey = useCallback(
    (key) => {
      if (!key) return false;
      return charts[key]?.chartType === 'pana' || /\(PANA\)|\bPANA\b|\bPANEL\b/i.test(key);
    },
    [charts]
  );

  const [selectedChart, setSelectedChart] = useState(
    () => activeChartName || chartKeys[0] || 'MAIN BAZAR (PANA)'
  );
  const [aiChartMode, setAiChartMode] = useState(() =>
    activeChartName && /\(PANA\)/i.test(activeChartName)
      ? 'pana'
      : charts['MAIN BAZAR (PANA)']
      ? 'pana'
      : 'jodi'
  );
  const [aiWorkspaceMode, setAiWorkspaceMode] = useState('studio'); // 'studio' | 'classic'

  useEffect(() => {
    if (activeChartName && charts[activeChartName]) {
      setSelectedChart(activeChartName);
      setAiChartMode(isPanaKey(activeChartName) ? 'pana' : 'jodi');
    }
  }, [activeChartName, charts, isPanaKey]);

  const filteredChartKeys = useMemo(() => {
    const list = chartKeys.filter((k) => (aiChartMode === 'pana' ? isPanaKey(k) : !isPanaKey(k)));
    return list.length > 0 ? list : chartKeys;
  }, [chartKeys, aiChartMode, isPanaKey]);

  const handleSwitchChartMode = useCallback(
    (nextMode) => {
      setAiChartMode(nextMode);
      const base = stripPanaKeySuffix(selectedChart);
      const preferred = getChartStorageKey(base, nextMode);
      if (charts[preferred]) {
        setSelectedChart(preferred);
        setActiveChartName(preferred);
        return;
      }
      const firstMatch = chartKeys.find((k) => (nextMode === 'pana' ? isPanaKey(k) : !isPanaKey(k)));
      if (firstMatch) {
        setSelectedChart(firstMatch);
        setActiveChartName(firstMatch);
      }
    },
    [selectedChart, charts, chartKeys, isPanaKey, setActiveChartName]
  );

  const activeChartObj = charts[selectedChart] || charts[filteredChartKeys[0]] || null;

  return (
    <div className="w-full max-w-5xl mx-auto px-0 sm:px-3 pt-1.5 pb-6 space-y-1.5 sm:space-y-2 text-slate-100 font-poppins overflow-x-clip">
      {/* SINGLE-ROW COMPACT MOBILE-FIRST HEADER (Zero clutter, zero overflow) */}
      <div className="mx-0.5 sm:mx-0 bg-slate-950/95 border border-slate-800 rounded-2xl p-2 shadow-xl">
        <div className="flex items-center gap-1.5 w-full min-w-0">
          <Brain className="w-4 h-4 text-sky-400 shrink-0 hidden xs:block" />

          {/* PANA / JODI Segmented Pill */}
          <div className="flex items-center bg-slate-900 border border-slate-700 rounded-xl p-0.5 text-[10px] sm:text-[11px] font-black shrink-0">
            <button
              type="button"
              onClick={() => handleSwitchChartMode('pana')}
              className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                aiChartMode === 'pana'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              PANA
            </button>
            <button
              type="button"
              onClick={() => handleSwitchChartMode('jodi')}
              className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                aiChartMode === 'jodi'
                  ? 'bg-sky-400 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              JODI
            </button>
          </div>

          {/* Market Selector (flex-1 min-w-0 so it NEVER overflows mobile width) */}
          <select
            aria-label="AI Market Chart"
            value={filteredChartKeys.includes(selectedChart) ? selectedChart : filteredChartKeys[0] || ''}
            onChange={(e) => {
              setSelectedChart(e.target.value);
              setActiveChartName(e.target.value);
            }}
            className="flex-1 min-w-0 bg-slate-900 text-amber-300 text-xs sm:text-sm font-black uppercase tracking-tight rounded-xl px-2 py-1.5 outline-none border border-slate-700 focus:border-sky-400 cursor-pointer truncate"
          >
            {filteredChartKeys.length === 0 ? (
              <option value="NO CHARTS">NO CHARTS SAVED</option>
            ) : (
              filteredChartKeys.map((name) => (
                <option key={name} value={name} className="bg-slate-950 text-white">
                  {name}
                </option>
              ))
            )}
          </select>

          {/* Studio / Classic Switch */}
          <div className="flex items-center bg-slate-900 border border-slate-700 rounded-xl p-0.5 text-[10px] sm:text-[11px] font-black shrink-0">
            <button
              type="button"
              onClick={() => setAiWorkspaceMode('studio')}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg transition cursor-pointer ${
                aiWorkspaceMode === 'studio'
                  ? 'bg-gradient-to-r from-sky-400 to-cyan-400 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>AI</span>
            </button>
            <button
              type="button"
              onClick={() => setAiWorkspaceMode('classic')}
              className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                aiWorkspaceMode === 'classic'
                  ? 'bg-purple-500 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              5-Scan
            </button>
          </div>
        </div>
      </div>

      {/* SUPER AI PATTERN STUDIO WORKSPACE (0ms cached, fit-to-screen chart) */}
      {aiWorkspaceMode === 'studio' && activeChartObj && (
        <SuperAIPatternStudio
          chartName={selectedChart}
          chartObj={activeChartObj}
          allCharts={charts}
        />
      )}

      {/* LAZY-LOADED CLASSIC 5-SCANNER WORKSPACE (Zero overhead until opened) */}
      {aiWorkspaceMode === 'classic' && activeChartObj && (
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-16 text-xs font-mono text-sky-300">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Loading 5 Classic Scanners...</span>
            </div>
          }
        >
          <LazyClassicAIScanners
            selectedChart={selectedChart}
            activeChartObj={activeChartObj}
            saveChart={saveChart}
          />
        </Suspense>
      )}
    </div>
  );
};
