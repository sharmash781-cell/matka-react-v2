import React, { useState, useEffect } from 'react';
import { useChart, useActiveTab, sortChartsByMarketTime, getChartDisplayName, stripPanaKeySuffix } from '../context/ChartContext';
import { JodiPredictor } from './JodiPredictor';
import { PanaPredictor } from './PanaPredictor';
import { TestingResults } from './TestingResults';
import { BestMarketsPanel } from './BestMarketsPanel';
import { ClipboardCheck, Sparkles } from 'lucide-react';

const isPanaEntry = (key, ch) => {
  if (ch?.chartType === 'pana' || /\b(PANA|PANEL)\b/i.test(key || '')) return true;
  return (
    Array.isArray(ch?.data) &&
    ch.data.some(
      (row) =>
        Array.isArray(row) &&
        row.some(
          (c) =>
            c &&
            ((typeof c.openPana === 'string' && /^\d{3}$/.test(c.openPana)) ||
              (typeof c.closePana === 'string' && /^\d{3}$/.test(c.closePana)))
        )
    )
  );
};

export const PredictorEngine = ({ isActive = true }) => {
  const { charts, activeChartName, setActiveChartName, activeChart } = useChart();
  const { registerBackHandler, unregisterBackHandler } = useActiveTab();
  const [showTesting, setShowTesting] = useState(false);
  const [showBestMarkets, setShowBestMarkets] = useState(false);
  const [testingInitialMode, setTestingInitialMode] = useState('jodi');

  useEffect(() => {
    if (isActive && showTesting) {
      registerBackHandler('predictor-testing', () => setShowTesting(false));
      return () => unregisterBackHandler('predictor-testing');
    }
    if (isActive && showBestMarkets) {
      registerBackHandler('predictor-best-markets', () => setShowBestMarkets(false));
      return () => unregisterBackHandler('predictor-best-markets');
    }
    unregisterBackHandler('predictor-testing');
    unregisterBackHandler('predictor-best-markets');
  }, [isActive, showTesting, showBestMarkets, registerBackHandler, unregisterBackHandler]);

  const allSortedChartKeys = sortChartsByMarketTime(Object.keys(charts || {}));
  const panaChartKeys = allSortedChartKeys.filter((k) => isPanaEntry(k, charts[k]));
  const jodiChartKeys = allSortedChartKeys.filter((k) => !isPanaEntry(k, charts[k]));
  const isCurrentPana = isPanaEntry(activeChartName, activeChart);

  const handleOpenTesting = () => {
    setShowBestMarkets(false);
    setTestingInitialMode(isCurrentPana ? 'pana' : 'jodi');
    setShowTesting(true);
  };

  const handleOpenBestMarkets = () => {
    setShowTesting(false);
    setShowBestMarkets(true);
  };

  const handleSelectBestMarket = (chartKey) => {
    setShowBestMarkets(false);
    setShowTesting(false);
    setActiveChartName(chartKey);
  };

  const handleSwitchMode = (targetMode) => {
    setShowTesting(false);
    setShowBestMarkets(false);
    const base = stripPanaKeySuffix(getChartDisplayName(activeChartName, activeChart))
      .replace(/\s+(?:PANA|PANEL)$/i, '')
      .trim();
    if (targetMode === 'pana') {
      if (panaChartKeys.length === 0) return;
      const match = panaChartKeys.find(
        (k) =>
          stripPanaKeySuffix(getChartDisplayName(k, charts[k]))
            .replace(/\s+(?:PANA|PANEL)$/i, '')
            .trim() === base
      );
      setActiveChartName(match || panaChartKeys[0]);
    } else {
      if (jodiChartKeys.length === 0) return;
      const match = jodiChartKeys.find(
        (k) => stripPanaKeySuffix(getChartDisplayName(k, charts[k])).trim() === base
      );
      setActiveChartName(match || jodiChartKeys[0]);
    }
  };

  const modeBar = (
    <div className="max-w-6xl mx-auto mb-4 flex justify-center">
      <div className="inline-flex flex-wrap justify-center items-center gap-1.5 bg-slate-950/90 border border-slate-800 p-1.5 rounded-2xl shadow-xl">
        <button
          type="button"
          onClick={() => handleSwitchMode('jodi')}
          className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition active:scale-95 ${
            !showTesting && !showBestMarkets && !isCurrentPana
              ? 'bg-gradient-to-r from-blue-600 to-pink-600 text-white shadow-lg'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <span>Jodi Predictor</span>
          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${!showTesting && !showBestMarkets && !isCurrentPana ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'}`}>
            {jodiChartKeys.length}
          </span>
        </button>
        <button
          type="button"
          disabled={panaChartKeys.length === 0}
          onClick={() => handleSwitchMode('pana')}
          className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
            !showTesting && !showBestMarkets && isCurrentPana
              ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-lg'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <span>Pana Predictor</span>
          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${!showTesting && !showBestMarkets && isCurrentPana ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'}`}>
            {panaChartKeys.length}
          </span>
        </button>
        <button
          type="button"
          onClick={handleOpenBestMarkets}
          className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition active:scale-95 ${
            showBestMarkets
              ? 'bg-gradient-to-r from-amber-500 to-emerald-500 text-slate-950 shadow-lg'
              : 'text-amber-300/90 hover:text-white hover:bg-amber-500/10'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Best Markets</span>
          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${showBestMarkets ? 'bg-slate-950/20 text-slate-950' : 'bg-amber-950/80 text-amber-300 border border-amber-500/30'}`}>
            ML
          </span>
        </button>
        <button
          type="button"
          onClick={handleOpenTesting}
          className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition active:scale-95 ${
            showTesting
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg'
              : 'text-emerald-300/90 hover:text-white hover:bg-emerald-500/10'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          <span>Testing Results</span>
          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${showTesting ? 'bg-white/20 text-white' : 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/30'}`}>
            50D
          </span>
        </button>
      </div>
    </div>
  );

  if (showTesting) {
    return (
      <>
        {modeBar}
        <TestingResults initialMode={testingInitialMode} initialChartKey={activeChartName} isActive={isActive} />
      </>
    );
  }

  if (showBestMarkets) {
    return (
      <>
        {modeBar}
        <BestMarketsPanel onSelectMarket={handleSelectBestMarket} />
      </>
    );
  }

  // Pana charts use PanaPredictor; all Jodi charts use the unified position-strict JodiPredictor
  if (isCurrentPana) {
    return <>{modeBar}<PanaPredictor onOpenTesting={handleOpenTesting} /></>;
  }
  return <>{modeBar}<JodiPredictor onOpenTesting={handleOpenTesting} /></>;
};
