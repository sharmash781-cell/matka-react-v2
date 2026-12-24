import React from 'react';
import { useChart, sortChartsByMarketTime, getChartDisplayName, stripPanaKeySuffix } from '../context/ChartContext';
import { JodiPredictor } from './JodiPredictor';
import { PanaPredictor } from './PanaPredictor';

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

export const PredictorEngine = () => {
  const { charts, activeChartName, setActiveChartName, activeChart } = useChart();

  const allSortedChartKeys = sortChartsByMarketTime(Object.keys(charts || {}));
  const panaChartKeys = allSortedChartKeys.filter((k) => isPanaEntry(k, charts[k]));
  const jodiChartKeys = allSortedChartKeys.filter((k) => !isPanaEntry(k, charts[k]));
  const isCurrentPana = isPanaEntry(activeChartName, activeChart);

  const handleSwitchMode = (targetMode) => {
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
      <div className="inline-flex items-center gap-1.5 bg-slate-950/90 border border-slate-800 p-1.5 rounded-2xl shadow-xl">
        <button
          type="button"
          onClick={() => handleSwitchMode('jodi')}
          className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition active:scale-95 ${
            !isCurrentPana
              ? 'bg-gradient-to-r from-blue-600 to-pink-600 text-white shadow-lg'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <span>Jodi Predictor</span>
          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${!isCurrentPana ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'}`}>
            {jodiChartKeys.length}
          </span>
        </button>
        <button
          type="button"
          disabled={panaChartKeys.length === 0}
          onClick={() => handleSwitchMode('pana')}
          className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
            isCurrentPana
              ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-lg'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <span>Pana Predictor</span>
          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${isCurrentPana ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'}`}>
            {panaChartKeys.length}
          </span>
        </button>
      </div>
    </div>
  );

  // Pana charts use PanaPredictor; all Jodi charts use the unified position-strict JodiPredictor
  if (isCurrentPana) {
    return <>{modeBar}<PanaPredictor /></>;
  }
  return <>{modeBar}<JodiPredictor /></>;
};
