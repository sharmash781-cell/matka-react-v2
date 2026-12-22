import React, { useState, useEffect } from 'react';
import { useChart, isRedPair } from '../context/ChartContext';
import { computeSrideviPrediction, getCutDigit } from '../ai/srideviEngine';
import { Zap, Trophy, Brain, Sparkles, Play, Flame, Palette, Link2 } from 'lucide-react';

export const SrideviPredictor = () => {
  const {
    charts,
    activeChartName,
    setActiveChartName,
    activeChart,
    learnedModels,
    activeModelName,
    customAIPatterns
  } = useChart();

  const [targetRow, setTargetRow] = useState(10);
  const [targetCol, setTargetCol] = useState(1);
  const [predictionResult, setPredictionResult] = useState(null);
  const [selectedJodiFilter, setSelectedJodiFilter] = useState('ALL');

  const activeModel = learnedModels[activeModelName] || {
    columnWeight: 1.35,
    rowWeight: 1.20,
    conditionWeight: 1.45,
    familyWeight: 1.15,
    redPairWeight: 1.25,
    recencyDecay: 0.97
  };

  useEffect(() => {
    if (activeChart && activeChart.data) {
      const grid = activeChart.data;
      let lastR = -1;
      let lastC = -1;

      for (let r = 0; r < grid.length; r++) {
        if (grid[r]) {
          for (let c = 0; c < grid[r].length; c++) {
            if (grid[r][c]?.val && grid[r][c].val.trim() !== '') {
              lastR = r;
              lastC = c;
            }
          }
        }
      }

      if (lastR !== -1 && lastC !== -1) {
        if (lastC >= activeChart.cols - 1) {
          setTargetRow(lastR + 2); // Next row, Monday
          setTargetCol(1);
        } else {
          setTargetRow(lastR + 1); // Same row, next column
          setTargetCol(lastC + 2);
        }
      } else {
        setTargetRow(1);
        setTargetCol(1);
      }
    }
  }, [activeChartName, activeChart]);

  const runPredictor = () => {
    if (!activeChart) return;
    const result = computeSrideviPrediction({
      grid: activeChart.data,
      cols: activeChart.cols || 7,
      chartName: activeChartName,
      targetRow,
      targetCol,
      activeModel,
      customAIPatterns
    });
    setSelectedJodiFilter('ALL');
    setPredictionResult(result);
  };

  return (
    <div className="space-y-6">
      {/* Header Setup Card */}
      <div className="glass-panel p-6 md:p-8 rounded-3xl space-y-6 shadow-2xl">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-pink-500/20 border border-pink-500/30 rounded-2xl">
              <Zap className="w-8 h-8 text-pink-400 animate-pulse" />
            </div>
            <div>
              <h2 className="text-2xl font-black text-white">Sridevi Dedicated Predictor Engine</h2>
              <p className="text-xs text-amber-400 font-extrabold uppercase tracking-wider mt-0.5">
                Empirical Bayesian Markov + Multi-Window Engine for Sridevi Chart
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-purple-950/60 border border-purple-500/40 px-3.5 py-1.5 rounded-full text-xs font-mono text-purple-300">
            <Brain className="w-4 h-4 text-purple-400" />
            <span>Active Model: <strong>{activeModelName}</strong> ({customAIPatterns.length} Trained Visuals)</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">1. Select Chart Matrix</label>
            <select
              value={activeChartName}
              onChange={(e) => setActiveChartName(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 text-white rounded-xl p-3 text-xs font-bold outline-none focus:border-pink-500"
            >
              {Object.keys(charts).map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">2. Target Row</label>
            <input
              type="number"
              min="1"
              max={activeChart ? activeChart.rows : 2000}
              value={targetRow}
              onChange={(e) => setTargetRow(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="w-full bg-slate-900 border border-slate-700 text-white rounded-xl p-3 text-xs font-mono font-bold outline-none focus:border-pink-500 text-center"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">3. Target Column (1-8)</label>
            <input
              type="number"
              min="1"
              max={activeChart ? activeChart.cols : 8}
              value={targetCol}
              onChange={(e) => setTargetCol(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="w-full bg-slate-900 border border-slate-700 text-white rounded-xl p-3 text-xs font-mono font-bold outline-none focus:border-pink-500 text-center"
            />
          </div>
        </div>

        <button
          onClick={runPredictor}
          className="w-full bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 hover:opacity-95 text-white font-black py-4 rounded-xl shadow-xl transition transform active:scale-[0.99] flex items-center justify-center gap-2 text-base sm:text-lg uppercase tracking-wider"
        >
          <Play className="w-5 h-5 fill-current" /> RUN
        </button>
      </div>

      {/* Results Output */}
      {predictionResult && (
        <div className="space-y-6 animate-fadeIn">
          {/* Empirical 4-Digit OTC Pool & Anchor Banner */}
          {predictionResult.otc4PoolDigits && predictionResult.otc4PoolDigits.length > 0 && (
            <div className="glass-panel p-5 md:p-6 rounded-3xl border border-amber-500/40 bg-gradient-to-r from-amber-950/40 via-purple-950/40 to-slate-900 shadow-xl space-y-3">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-amber-500/20 pb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-amber-500/20 border border-amber-500/40 rounded-xl">
                    <Trophy className="w-6 h-6 text-amber-400" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-amber-300 uppercase tracking-wide flex flex-wrap items-center gap-2">
                      Empirical 4-Digit OTC Pool &amp; Lag-1 Anchor
                      <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                        67.6% Backtested OTC Hit Rate
                      </span>
                    </h3>
                    <p className="text-xs text-slate-300 font-mono">
                      Walk-forward calibrated across 455 weeks ({predictionResult.cellCountScanned} historical cells)
                    </p>
                  </div>
                </div>

                {predictionResult.triCrossDigit !== null && (
                  <div className="bg-purple-900/60 border border-purple-400/40 px-3.5 py-1.5 rounded-xl text-xs font-mono text-purple-200 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-purple-300" />
                    <span>
                      Triangle Corner Ank: <strong className="text-amber-300 text-sm">{predictionResult.triCrossDigit}</strong>{' '}
                      (Cut: <strong className="text-pink-300">{getCutDigit(predictionResult.triCrossDigit)}</strong>)
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    High-Probability OTC 4-Digit Pool (Single Ank):
                  </span>
                  <div className="flex items-center gap-3 pt-1">
                    {predictionResult.otc4PoolDigits.map((d) => (
                      <div key={d} className="px-4 py-2 bg-gradient-to-b from-amber-500/20 to-amber-950/60 border border-amber-400/50 rounded-2xl text-center shadow-lg">
                        <span className="text-2xl font-black text-amber-300">{d}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 text-xs font-mono text-slate-300 bg-slate-900/80 px-4 py-2.5 rounded-xl border border-slate-800">
                  {predictionResult.otcPoolDetails?.prevCellVal && (
                    <div>
                      Yesterday Anchor: <strong className="text-white">{predictionResult.otcPoolDetails.prevCellVal}</strong>{' '}
                      (Total: <strong className="text-emerald-400">{predictionResult.otcPoolDetails.pTot}</strong>, Cut:{' '}
                      <strong className="text-rose-400">{predictionResult.otcPoolDetails.pCutTot}</strong>)
                    </div>
                  )}
                  {predictionResult.lag1OpenAnchor !== undefined && (
                    <div>
                      Lag-1 Open Persistence: <strong className="text-cyan-300">{predictionResult.lag1OpenAnchor}</strong> / Cut{' '}
                      <strong className="text-cyan-300">{getCutDigit(predictionResult.lag1OpenAnchor)}</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Top 1 Best Forecast Hero Card */}
          <div className="glass-panel p-6 md:p-8 rounded-3xl border border-pink-500/40 relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900/90 to-purple-950/40 shadow-2xl">
            <div className="absolute top-0 right-0 bg-gradient-to-l from-pink-500 to-purple-600 text-white font-black text-[10px] uppercase tracking-widest px-4 py-1.5 rounded-bl-2xl shadow-lg flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 fill-current text-amber-300" /> TOP 1 BEST FORECAST
            </div>

            <div className="flex flex-col md:flex-row justify-between items-center gap-6">
              <div className="space-y-2 text-center md:text-left">
                <span className="text-xs font-extrabold uppercase tracking-widest text-pink-400 flex items-center justify-center md:justify-start gap-1.5">
                  <Sparkles className="w-4 h-4 text-pink-400" /> Primary Forecasted Jodi
                </span>
                <div className="flex items-baseline justify-center md:justify-start gap-4">
                  <h2 className={`text-6xl md:text-7xl font-black tracking-wider ${predictionResult.isRed ? 'red-pair-text' : 'text-white'}`}>
                    {predictionResult.top1Jodi}
                  </h2>
                  {predictionResult.isRed && (
                    <span className="bg-rose-950 border border-rose-500/50 text-rose-400 text-xs font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
                      Red Pair
                    </span>
                  )}
                  {predictionResult.openToOpenHarmonicScansApplied > 0 && (
                    <span className="bg-blue-950 border border-blue-500/50 text-blue-300 text-xs font-extrabold px-3 py-1 rounded-full uppercase tracking-wider flex items-center gap-1">
                      <Link2 className="w-3.5 h-3.5 text-blue-400 animate-pulse" /> Open-to-Open Delta Boosted
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 text-xs text-slate-300 font-mono pt-1">
                  <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">Open: <strong className="text-emerald-400">{predictionResult.top1O}</strong></span>
                  <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">Close: <strong className="text-emerald-400">{predictionResult.top1C}</strong></span>
                  <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">Total: <strong className="text-green-400">{predictionResult.top1Total}</strong></span>
                  <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">Diff Total: <strong className="text-rose-400">{predictionResult.top1Diff}</strong></span>
                  <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">CN-Close: <strong className="text-amber-400">{predictionResult.top1CN}-{predictionResult.top1CloseCond}</strong></span>
                </div>
              </div>

              <div className="text-center md:text-right bg-slate-950/70 p-5 rounded-2xl border border-slate-800/80 min-w-[220px]">
                <p className="text-xs font-bold uppercase tracking-widest text-purple-400">Confidence Score</p>
                <p className="text-4xl md:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-purple-300 mt-1">
                  {predictionResult.confidence}%
                </p>
                <p className="text-[11px] text-slate-400 mt-1 font-mono">Weight Score: {predictionResult.top1Score} pts</p>
              </div>
            </div>
          </div>

          {/* Top 5 Possibilities */}
          <div className="glass-panel p-6 rounded-3xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-purple-400 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-purple-400" /> Top 5 High-Probability Possibilities
              </h3>
              <span className="text-xs text-slate-400 font-mono">Ranked by empirical Bayesian &amp; recency score</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
              {predictionResult.top5.map(([jodi, score], index) => {
                const o = parseInt(jodi[0], 10);
                const c = parseInt(jodi[1], 10);
                const tot = (o + c) % 10;
                const red = isRedPair(jodi);
                const conf = Math.min(98.5, (score / Math.max(1, predictionResult.top1Score)) * 100).toFixed(0);

                return (
                  <div
                    key={jodi}
                    className={`p-4 rounded-2xl border flex flex-col justify-between space-y-2 transition ${index === 0
                      ? 'bg-gradient-to-b from-pink-950/60 to-purple-950/60 border-pink-500/60 shadow-lg'
                      : 'bg-slate-900/80 border-slate-800'
                      }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${index === 0 ? 'bg-pink-500 text-white' : 'bg-slate-800 text-slate-400'}`}>
                        Rank #{index + 1}
                      </span>
                      <span className="text-xs font-mono font-bold text-purple-400">{conf}% Match</span>
                    </div>

                    <div className="text-center py-1">
                      <span className={`text-3xl font-black ${red ? 'red-pair-text' : 'text-white'}`}>{jodi}</span>
                      <span className="block text-[10px] text-slate-400 font-mono mt-0.5">Open {o} | Close {c} (Sum {tot})</span>
                    </div>

                    <div className="text-center pt-1 border-t border-slate-800">
                      <span className="text-[10px] font-mono text-emerald-400 font-bold">Weight: {score} pts</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Compact Chart Name & Target Cell Header Pill */}
          <div className="flex justify-center items-center my-1">
            <div className="bg-gradient-to-r from-purple-950 via-slate-900 to-purple-950 border border-purple-500/50 px-5 py-2 rounded-2xl text-xs font-mono shadow-xl flex items-center gap-2.5">
              <span className="text-pink-400 font-black uppercase tracking-wider text-sm">
                {predictionResult.chartName || activeChartName}
              </span>
              <span className="text-slate-600">•</span>
              <span className="text-purple-300 font-bold">
                Cell #{predictionResult.targetRowDisplay}, {predictionResult.colHeaderDisplay}
              </span>
            </div>
          </div>

          {/* Key Digit Probability Heatmap Pills (Top 3 Digits) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-panel p-5 rounded-2xl border border-emerald-500/30 space-y-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400 flex items-center justify-between">
                <span className="flex items-center gap-1.5"><Palette className="w-3.5 h-3.5" /> OPEN (TOP 3)</span>
              </span>
              <div className="grid grid-cols-3 gap-2 pt-1">
                {predictionResult.topOpens.map((item, i) => (
                  <div key={i} className="bg-slate-900/90 border border-emerald-500/30 p-2.5 rounded-xl text-center">
                    <span className="block text-2xl font-black text-emerald-300">{item.digit}</span>
                    <span className="block text-[10px] font-mono text-slate-400">{item.prob}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-panel p-5 rounded-2xl border border-blue-500/30 space-y-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-blue-400 flex items-center justify-between">
                <span className="flex items-center gap-1.5"><Palette className="w-3.5 h-3.5" /> CLOSE (TOP 3)</span>
              </span>
              <div className="grid grid-cols-3 gap-2 pt-1">
                {predictionResult.topCloses.map((item, i) => (
                  <div key={i} className="bg-slate-900/90 border border-blue-500/30 p-2.5 rounded-xl text-center">
                    <span className="block text-2xl font-black text-blue-300">{item.digit}</span>
                    <span className="block text-[10px] font-mono text-slate-400">{item.prob}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-panel p-5 rounded-2xl border border-amber-500/30 space-y-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-400 flex items-center justify-between">
                <span className="flex items-center gap-1.5"><Palette className="w-3.5 h-3.5" /> TOTAL (TOP 2)</span>
              </span>
              <div className="grid grid-cols-2 gap-2 pt-1">
                {predictionResult.topTotals.map((item, i) => (
                  <div key={i} className="bg-slate-900/90 border border-amber-500/40 p-2.5 rounded-xl text-center">
                    <span className="block text-3xl font-black text-amber-300">{item.digit}</span>
                    <span className="block text-[10px] font-mono text-slate-400">{item.prob}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Cell Possibility Matrix & Logic Inspector */}
          <div className="glass-panel p-6 rounded-3xl space-y-4 border border-slate-700/60">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                  <Brain className="w-4 h-4 text-emerald-400" /> Cell #{predictionResult.targetRowDisplay}, {predictionResult.colHeaderDisplay} Matrix Possibility Audit
                </h3>
                <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                  Evaluated ~{predictionResult.totalEvaluatedPaths.toLocaleString()} pattern vectors across {predictionResult.cellCountScanned} cells in {predictionResult.executionTime}ms
                </p>
              </div>

              {/* Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <button
                  onClick={() => setSelectedJodiFilter('ALL')}
                  className={`px-3 py-1 rounded-lg border font-bold transition ${selectedJodiFilter === 'ALL'
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                >
                  ALL TRACES
                </button>
                {predictionResult.top5.map(([jodi], idx) => (
                  <button
                    key={jodi}
                    onClick={() => setSelectedJodiFilter(jodi)}
                    className={`px-2.5 py-1 rounded-lg border font-bold transition ${selectedJodiFilter === jodi
                      ? 'bg-pink-500/20 border-pink-500 text-pink-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                  >
                    #{idx + 1} ({jodi})
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-slate-950/80 p-5 rounded-2xl border border-slate-800 font-mono text-xs text-slate-300 space-y-3 max-h-96 overflow-y-auto">
              <div className="p-3 bg-slate-900/90 border border-purple-500/30 rounded-xl space-y-1">
                <p className="text-purple-300 font-bold">
                  [SRIDEVI BAYESIAN AUDIT] Target Cell: Row #{predictionResult.targetRowDisplay}, Column #{predictionResult.targetColDisplay} ({predictionResult.colHeaderDisplay}) in {activeChartName}
                </p>
                <p className="text-slate-400 text-[11px]">
                  [ENGINE LOGIC] Combines Lag-1/Lag-2 Open Markov transitions, Open→Close coupling, Day-of-Week priors, 14/28-cell recency decay, and calibrated harmonic tie-breakers.
                </p>
              </div>

              {predictionResult.top5
                .filter(([jodi]) => selectedJodiFilter === 'ALL' || selectedJodiFilter === jodi)
                .map(([jodi, score], idx) => {
                  const logs = predictionResult.candidateLogs[jodi] || [];
                  return (
                    <div key={jodi} className="space-y-1 my-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800/80">
                      <div className="flex justify-between items-center border-b border-slate-800/60 pb-1.5 mb-1.5">
                        <p className="text-pink-400 font-bold flex items-center gap-1.5">
                          <span>► FORECAST JODI {jodi}</span>
                          <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded">Rank #{idx + 1}</span>
                        </p>
                        <span className="text-emerald-400 font-bold">{score} Total Points</span>
                      </div>
                      {logs.map((item, lIdx) => (
                        <p key={lIdx} className="text-slate-300 pl-3 border-l-2 border-emerald-500/40 text-[11px] py-0.5">
                          <span className="text-emerald-400 font-bold">+{item.points} pts</span> : {item.reason}
                        </p>
                      ))}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
