import React, { useState, useEffect, useCallback } from 'react';
import { useChart, sortChartsByMarketTime, getChartDisplayName } from '../context/ChartContext';
import { computePanaPrediction, getPanaMarketProfile } from '../ai/panaPredictorEngine';
import { Zap, Trophy, Brain, Sparkles, Play, Flame, Lock, Unlock, Layers, Target } from 'lucide-react';

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];

const getTypeBadgeClass = (type) => {
  if (type === 'TP') return 'bg-rose-500/20 text-rose-300 border-rose-500/50';
  if (type === 'DP') return 'bg-amber-500/20 text-amber-300 border-amber-500/50';
  return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
};

const FamilyChips = ({ family = [], activePana = '' }) => (
  <div className="flex flex-wrap gap-1 pt-1.5 border-t border-slate-800/80">
    {family.map((fp) => (
      <span
        key={fp}
        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
          fp === activePana
            ? 'bg-amber-500/25 border-amber-400 text-amber-200'
            : 'bg-slate-950 border-slate-800 text-slate-300'
        }`}
      >
        {fp}
      </span>
    ))}
  </div>
);

export const PanaPredictor = () => {
  const { charts = {}, activeChartName, setActiveChartName, activeChart } = useChart();

  const profile = getPanaMarketProfile(activeChartName);
  const sortedChartKeys = sortChartsByMarketTime(Object.keys(charts));

  const [targetRow, setTargetRow] = useState(1);
  const [targetCol, setTargetCol] = useState(1);
  const [useLiveOpen, setUseLiveOpen] = useState(true);
  const [predictionResult, setPredictionResult] = useState(null);
  const [auditFilter, setAuditFilter] = useState('ALL');
  const [openFamilyCard, setOpenFamilyCard] = useState({});

  const toggleFamily = (key) => {
    setOpenFamilyCard((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const runForTarget = useCallback((rowNum, colNum, liveOpenFlag) => {
    if (!activeChart || !Array.isArray(activeChart.data)) return;
    const res = computePanaPrediction({
      grid: activeChart.data,
      cols: activeChart.cols || 7,
      targetRow: rowNum,
      targetCol: colNum,
      chartName: activeChartName,
      useLiveOpen: liveOpenFlag
    });
    setPredictionResult(res);
  }, [activeChart, activeChartName]);

  // Auto-detect next target cell (or open-only live cell) & auto-run on chart switch
  useEffect(() => {
    if (!activeChart || !Array.isArray(activeChart.data)) return;
    const grid = activeChart.data;
    const cols = activeChart.cols || 7;
    let lastR = -1;
    let lastC = -1;
    let lastCell = null;

    for (let r = 0; r < grid.length; r++) {
      if (!Array.isArray(grid[r])) continue;
      for (let c = 0; c < Math.min(cols, grid[r].length); c++) {
        const cell = grid[r][c];
        if (!cell) continue;
        const hasAny =
          (typeof cell.openPana === 'string' && cell.openPana.trim() !== '') ||
          (typeof cell.val === 'string' && cell.val.trim() !== '') ||
          (typeof cell.closePana === 'string' && cell.closePana.trim() !== '');
        if (hasAny) {
          lastR = r;
          lastC = c;
          lastCell = cell;
        }
      }
    }

    let nextRow = 1;
    let nextCol = 1;
    if (lastR !== -1 && lastC !== -1) {
      const hasOpenPana = /^\d{3}$/.test((lastCell?.openPana || '').trim());
      const hasClosePana = /^\d{3}$/.test((lastCell?.closePana || '').trim());
      if (hasOpenPana && !hasClosePana) {
        nextRow = lastR + 1;
        nextCol = lastC + 1;
      } else if (lastC >= cols - 1) {
        nextRow = lastR + 2;
        nextCol = 1;
      } else {
        nextRow = lastR + 1;
        nextCol = lastC + 2;
      }
    }

    setTargetRow(nextRow);
    setTargetCol(nextCol);
    setOpenFamilyCard({});
    runForTarget(nextRow, nextCol, useLiveOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChartName, activeChart?.data?.length]);

  const handleRunClick = () => {
    runForTarget(targetRow, targetCol, useLiveOpen);
  };

  const handleToggleLiveOpen = () => {
    const nextVal = !useLiveOpen;
    setUseLiveOpen(nextVal);
    runForTarget(targetRow, targetCol, nextVal);
  };

  const topFS = predictionResult?.fullSangam?.[0] || null;
  const maxCols = activeChart?.cols || 7;
  const colLabel = COL_HEADERS[Math.max(0, Math.min(COL_HEADERS.length - 1, (parseInt(targetCol, 10) || 1) - 1))];

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-8 font-poppins">
      {/* Control Header */}
      <div className="glass-panel p-5 sm:p-6 rounded-3xl border border-purple-500/40 bg-gradient-to-br from-slate-900 via-slate-900/95 to-purple-950/35 shadow-2xl space-y-4">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-gradient-to-br from-purple-600/30 to-pink-600/30 border border-purple-400/50 rounded-2xl text-purple-300 shadow-lg">
              <Zap className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-wide uppercase">
                {profile.title}
              </h2>
              <p className="text-[11px] text-amber-300 font-extrabold uppercase tracking-wider mt-0.5">
                🎰 {profile.badge} • 220-Pana &amp; 35-Family Engine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {predictionResult?.detectedLiveOpen && (
              <button
                type="button"
                onClick={handleToggleLiveOpen}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black border transition active:scale-95 ${
                  useLiveOpen
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                {useLiveOpen ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                <span>
                  {useLiveOpen
                    ? `Live Open Lock: ${predictionResult.detectedLiveOpen.openPana} (${predictionResult.detectedLiveOpen.openSingle})`
                    : `Pre-Open Mode (Tap to Lock ${predictionResult.detectedLiveOpen.openPana})`}
                </span>
              </button>
            )}
            <div className="flex items-center gap-1.5 bg-purple-950/60 border border-purple-500/40 px-3 py-1.5 rounded-full text-[11px] font-mono text-purple-200">
              <Brain className="w-3.5 h-3.5 text-purple-400" />
              <span>{predictionResult?.panaCellCount || 0} Pana cells</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              1. Select Chart
            </label>
            <select
              value={activeChartName}
              onChange={(e) => setActiveChartName(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl p-3 text-xs font-bold outline-none focus:border-purple-400"
            >
              {sortedChartKeys.map((key) => {
                const ch = charts[key];
                const isPana = ch?.chartType === 'pana';
                return (
                  <option key={key} value={key}>
                    {getChartDisplayName(key, ch)}{isPana ? ' [PANA]' : ' [JODI]'}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              2. Target Row (Week #)
            </label>
            <input
              type="number"
              min="1"
              max={Math.max(1, (activeChart?.data?.length || 1) + 1)}
              value={targetRow}
              onChange={(e) => setTargetRow(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl p-3 text-xs font-mono font-bold outline-none focus:border-purple-400 text-center"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              3. Target Day Column ({colLabel})
            </label>
            <input
              type="number"
              min="1"
              max={maxCols}
              value={targetCol}
              onChange={(e) => setTargetCol(Math.max(1, Math.min(maxCols, parseInt(e.target.value, 10) || 1)))}
              className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl p-3 text-xs font-mono font-bold outline-none focus:border-purple-400 text-center"
            />
          </div>
        </div>

        <button
          onClick={handleRunClick}
          className="w-full bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 hover:opacity-95 text-white font-black py-3.5 rounded-xl shadow-xl transition transform active:scale-[0.99] flex items-center justify-center gap-2 text-sm sm:text-base uppercase tracking-wider"
        >
          <Play className="w-5 h-5 fill-current" /> RUN {profile.marketKey} PANA PREDICTOR
        </button>
      </div>

      {/* Empty State */}
      {predictionResult?.empty && (
        <div className="glass-panel p-10 rounded-3xl border border-dashed border-slate-700 text-center space-y-2">
          <p className="text-base font-black text-amber-300">No historical Pana rows before Row #{predictionResult.targetRowDisplay}, {predictionResult.colHeaderDisplay}</p>
          <p className="text-xs text-slate-400">Paste or enter Pana data in the Chart tab, or select a later Target Row.</p>
        </div>
      )}

      {/* Results Output */}
      {predictionResult && !predictionResult.empty && (
        <div className="space-y-5 animate-fadeIn">
          {/* HERO CARD: #1 FULL SANGAM */}
          {topFS && (
            <div className="glass-panel p-6 rounded-3xl border border-pink-500/40 relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900/90 to-purple-950/45 shadow-2xl">
              <div className="absolute top-0 right-0 bg-gradient-to-l from-pink-500 to-purple-600 text-white font-black text-[10px] uppercase tracking-widest px-4 py-1.5 rounded-bl-2xl shadow-lg flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 fill-current text-amber-300" /> TOP #1 FULL SANGAM
              </div>

              <div className="flex flex-col md:flex-row justify-between items-center gap-5">
                <div className="space-y-2 text-center md:text-left">
                  <span className="text-xs font-extrabold uppercase tracking-widest text-pink-400 flex items-center justify-center md:justify-start gap-1.5">
                    <Sparkles className="w-4 h-4" /> {predictionResult.displayName} • Row #{predictionResult.targetRowDisplay}, {predictionResult.colHeaderDisplay}
                  </span>

                  <div className="flex items-center justify-center md:justify-start gap-3 sm:gap-4 flex-wrap">
                    <div className="text-center">
                      <span className="block text-[9px] font-mono uppercase text-emerald-400 font-bold">Open Pana</span>
                      <span className="text-3xl sm:text-5xl font-black font-mono text-emerald-300 tracking-wider">{topFS.openPana}</span>
                    </div>
                    <span className="text-slate-600 text-2xl font-black">-</span>
                    <div className="text-center">
                      <span className="block text-[9px] font-mono uppercase text-pink-400 font-bold">Bracket</span>
                      <span className={`text-4xl sm:text-6xl font-black font-mono tracking-wider ${topFS.isRed ? 'red-pair-text' : 'text-white'}`}>
                        {topFS.jodi}
                      </span>
                    </div>
                    <span className="text-slate-600 text-2xl font-black">-</span>
                    <div className="text-center">
                      <span className="block text-[9px] font-mono uppercase text-blue-400 font-bold">Close Pana</span>
                      <span className="text-3xl sm:text-5xl font-black font-mono text-blue-300 tracking-wider">{topFS.closePana}</span>
                    </div>
                    {topFS.isRed && (
                      <span className="bg-rose-950 border border-rose-500/60 text-rose-300 text-[10px] font-black px-2.5 py-1 rounded-full uppercase">
                        Red Pair
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 text-[11px] text-slate-300 font-mono pt-1">
                    <span className="bg-slate-800/90 px-2.5 py-1 rounded-md border border-slate-700">Open: <strong className="text-emerald-300">{topFS.openSingle}</strong> ({topFS.openType})</span>
                    <span className="bg-slate-800/90 px-2.5 py-1 rounded-md border border-slate-700">Close: <strong className="text-blue-300">{topFS.closeSingle}</strong> ({topFS.closeType})</span>
                    <span className="bg-slate-800/90 px-2.5 py-1 rounded-md border border-slate-700">Total: <strong className="text-amber-300">{topFS.total}</strong></span>
                    <span className="bg-slate-800/90 px-2.5 py-1 rounded-md border border-slate-700">Diff: <strong className="text-rose-300">{topFS.diff}</strong></span>
                  </div>
                </div>

                <div className="text-center md:text-right bg-slate-950/75 p-4 rounded-2xl border border-slate-800 min-w-[170px]">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-purple-400">Sangam Match</p>
                  <p className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-purple-300 mt-0.5">
                    {topFS.matchPct}%
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono mt-1">{predictionResult.executionTime}ms • {predictionResult.cellCountScanned} cells</p>
                </div>
              </div>
            </div>
          )}

          {/* TOP 4 OTC PANAS (OPEN OR CLOSE) */}
          <div className="glass-panel p-5 rounded-3xl border border-amber-500/40 space-y-3">
            <div className="flex justify-between items-center flex-wrap gap-2 border-b border-slate-800 pb-2.5">
              <h3 className="text-sm font-black uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" /> Top 4 Panas (Open OR Close)
              </h3>
              <span className="text-[10px] text-slate-400 font-mono">
                {predictionResult.usedLiveOpen ? 'Sharpened for Close after Live Open lock' : 'Combined Open + Close probability'}
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {predictionResult.top4OTCPanas.map((item, idx) => {
                const famKey = `otc_${item.pana}`;
                const showFam = !!openFamilyCard[famKey];
                return (
                  <div
                    key={item.pana}
                    className={`p-3.5 rounded-2xl border space-y-2 transition ${
                      idx === 0
                        ? 'bg-gradient-to-b from-amber-950/50 to-slate-900 border-amber-400/70 shadow-lg'
                        : 'bg-slate-900/90 border-slate-800 hover:border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${idx === 0 ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                        #{idx + 1} OTC
                      </span>
                      <span className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border ${
                        item.side === 'OPEN'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : item.side === 'CLOSE'
                          ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                          : 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                      }`}>
                        {item.side}
                      </span>
                    </div>

                    <div className="text-center py-1">
                      <div className="text-3xl sm:text-4xl font-black font-mono text-amber-200 tracking-wider">{item.pana}</div>
                      <div className="flex items-center justify-center gap-1.5 mt-1 text-[10px] font-mono">
                        <span className="text-slate-300">Single <strong className="text-white">{item.total}</strong></span>
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black ${getTypeBadgeClass(item.type)}`}>{item.type}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-slate-800/80">
                      <span className="text-emerald-400 font-bold">{item.matchPct}% Match</span>
                      <button
                        type="button"
                        onClick={() => toggleFamily(famKey)}
                        className="text-purple-300 hover:text-purple-200 font-bold flex items-center gap-1"
                      >
                        <Layers className="w-3 h-3" /> {showFam ? 'Hide' : `Fam (${item.family.length})`}
                      </button>
                    </div>

                    {showFam && <FamilyChips family={item.family} activePana={item.pana} />}
                  </div>
                );
              })}
            </div>
          </div>

          {/* OPEN PANAS & CLOSE PANAS (Side by Side) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* OPEN PANAS */}
            <div className="glass-panel p-5 rounded-3xl border border-emerald-500/35 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-sm font-black uppercase tracking-wider text-emerald-400">Open Panas (Top 4)</h3>
                <span className="text-[10px] font-mono text-slate-400">Top 3 Open Singles</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topOpenSingles.map((s) => (
                  <div key={`os_${s.digit}`} className="bg-emerald-950/35 border border-emerald-500/30 rounded-xl p-2 text-center">
                    <span className="block text-2xl font-black text-emerald-300 font-mono leading-tight">{s.digit}</span>
                    <span className="block text-[9px] font-mono text-slate-400">{s.prob}%</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {predictionResult.topOpenPanas.slice(0, 4).map((item, idx) => {
                  const famKey = `op_${item.pana}`;
                  const showFam = !!openFamilyCard[famKey];
                  return (
                    <div key={`open_${item.pana}`} className="bg-slate-900/90 border border-slate-800 hover:border-emerald-500/50 rounded-xl p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[9px] font-mono">
                        <span className="text-emerald-400 font-black">#{idx + 1}</span>
                        <span className={`px-1.5 py-0.5 rounded border font-black ${getTypeBadgeClass(item.type)}`}>{item.type}</span>
                      </div>
                      <div className="text-center">
                        <span className="text-2xl font-black font-mono text-white tracking-wider">{item.pana}</span>
                        <span className="block text-[10px] font-mono text-slate-400">Open <strong className="text-emerald-300">{item.total}</strong> • {item.matchPct}%</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFamily(famKey)}
                        className="w-full text-[9px] font-mono text-purple-300 hover:text-purple-200 border-t border-slate-800 pt-1"
                      >
                        {showFam ? 'Hide Family' : `Family ${item.familyKey}`}
                      </button>
                      {showFam && <FamilyChips family={item.family} activePana={item.pana} />}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* CLOSE PANAS */}
            <div className="glass-panel p-5 rounded-3xl border border-blue-500/35 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-sm font-black uppercase tracking-wider text-blue-400">Close Panas (Top 4)</h3>
                <span className="text-[10px] font-mono text-slate-400">Top 3 Close Singles</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topCloseSingles.map((s) => (
                  <div key={`cs_${s.digit}`} className="bg-blue-950/35 border border-blue-500/30 rounded-xl p-2 text-center">
                    <span className="block text-2xl font-black text-blue-300 font-mono leading-tight">{s.digit}</span>
                    <span className="block text-[9px] font-mono text-slate-400">{s.prob}%</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {predictionResult.topClosePanas.slice(0, 4).map((item, idx) => {
                  const famKey = `cl_${item.pana}`;
                  const showFam = !!openFamilyCard[famKey];
                  return (
                    <div key={`close_${item.pana}`} className="bg-slate-900/90 border border-slate-800 hover:border-blue-500/50 rounded-xl p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[9px] font-mono">
                        <span className="text-blue-400 font-black">#{idx + 1}</span>
                        <span className={`px-1.5 py-0.5 rounded border font-black ${getTypeBadgeClass(item.type)}`}>{item.type}</span>
                      </div>
                      <div className="text-center">
                        <span className="text-2xl font-black font-mono text-white tracking-wider">{item.pana}</span>
                        <span className="block text-[10px] font-mono text-slate-400">Close <strong className="text-blue-300">{item.total}</strong> • {item.matchPct}%</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFamily(famKey)}
                        className="w-full text-[9px] font-mono text-purple-300 hover:text-purple-200 border-t border-slate-800 pt-1"
                      >
                        {showFam ? 'Hide Family' : `Family ${item.familyKey}`}
                      </button>
                      {showFam && <FamilyChips family={item.family} activePana={item.pana} />}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* BRACKETS (TOP 6 JODIS) */}
          <div className="glass-panel p-5 rounded-3xl border border-pink-500/35 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black uppercase tracking-wider text-pink-400 flex items-center gap-2">
                <Target className="w-4 h-4 text-pink-400" /> Brackets / Jodis (Top 6)
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Paired Open &amp; Close Panas</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {predictionResult.topBrackets.map((b, idx) => (
                <div
                  key={`br_${b.jodi}`}
                  className={`p-3 rounded-2xl border text-center space-y-1 ${
                    idx === 0
                      ? 'bg-gradient-to-b from-pink-950/60 to-purple-950/50 border-pink-400/70'
                      : 'bg-slate-900/90 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-[9px] font-mono">
                    <span className="text-pink-300 font-black">#{idx + 1}</span>
                    <span className="text-slate-400">{b.matchPct}%</span>
                  </div>
                  <div className={`text-3xl font-black font-mono ${b.isRed ? 'red-pair-text' : 'text-white'}`}>
                    {b.jodi}
                  </div>
                  <div className="text-[9px] font-mono text-slate-400">
                    Sum {b.total} • Dead <span className="text-rose-300">{b.dead}</span>
                  </div>
                  <div className="text-[9px] font-mono text-slate-300 bg-slate-950/80 border border-slate-800 rounded px-1 py-0.5">
                    <span className="text-emerald-300">{b.bestOpenPana}</span>-<span className="text-blue-300">{b.bestClosePana}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* HALF SANGAM A & HALF SANGAM B */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* HALF SANGAM A */}
            <div className="glass-panel p-5 rounded-3xl border border-teal-500/35 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-sm font-black uppercase tracking-wider text-teal-300">Half Sangam A</h3>
                <span className="text-[10px] font-mono text-slate-400">Open Pana × Close Single</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {predictionResult.halfSangamA.map((item, idx) => (
                  <div key={`hsa_${item.openPana}_${item.closeSingle}`} className="bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 rounded-xl p-2.5 text-center space-y-1">
                    <div className="flex items-center justify-between text-[9px] font-mono">
                      <span className="text-teal-400 font-black">#{idx + 1}</span>
                      <span className={`px-1 rounded border font-black ${getTypeBadgeClass(item.openType)}`}>{item.openType}</span>
                    </div>
                    <div className="text-lg font-black font-mono text-white tracking-wide">
                      <span className="text-emerald-300">{item.openPana}</span>
                      <span className="text-slate-500 mx-1">×</span>
                      <span className="text-blue-300">{item.closeSingle}</span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      Bracket <strong className={item.isRed ? 'red-pair-text' : 'text-amber-300'}>{item.jodi}</strong> • {item.matchPct}%
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* HALF SANGAM B */}
            <div className="glass-panel p-5 rounded-3xl border border-indigo-500/35 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-sm font-black uppercase tracking-wider text-indigo-300">Half Sangam B</h3>
                <span className="text-[10px] font-mono text-slate-400">Open Single × Close Pana</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {predictionResult.halfSangamB.map((item, idx) => (
                  <div key={`hsb_${item.openSingle}_${item.closePana}`} className="bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 rounded-xl p-2.5 text-center space-y-1">
                    <div className="flex items-center justify-between text-[9px] font-mono">
                      <span className="text-indigo-400 font-black">#{idx + 1}</span>
                      <span className={`px-1 rounded border font-black ${getTypeBadgeClass(item.closeType)}`}>{item.closeType}</span>
                    </div>
                    <div className="text-lg font-black font-mono text-white tracking-wide">
                      <span className="text-emerald-300">{item.openSingle}</span>
                      <span className="text-slate-500 mx-1">×</span>
                      <span className="text-blue-300">{item.closePana}</span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      Bracket <strong className={item.isRed ? 'red-pair-text' : 'text-amber-300'}>{item.jodi}</strong> • {item.matchPct}%
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* FULL SANGAM TOP 5 */}
          <div className="glass-panel p-5 rounded-3xl border border-purple-500/40 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-black uppercase tracking-wider text-purple-300 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-400" /> Full Sangam (Top 5)
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Open Pana - Bracket - Close Pana</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {predictionResult.fullSangam.map((item, idx) => (
                <div
                  key={`fs_${item.openPana}_${item.closePana}`}
                  className={`p-3.5 rounded-2xl border space-y-2 text-center ${
                    idx === 0
                      ? 'bg-gradient-to-b from-pink-950/60 to-purple-950/60 border-pink-400/70 shadow-lg'
                      : 'bg-slate-900/90 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-[9px] font-mono">
                    <span className={`px-2 py-0.5 rounded-full font-black ${idx === 0 ? 'bg-pink-500 text-white' : 'bg-slate-800 text-slate-400'}`}>
                      #{idx + 1}
                    </span>
                    <span className="text-purple-300 font-bold">{item.matchPct}%</span>
                  </div>

                  <div className="font-mono font-black text-base tracking-wide flex items-center justify-center gap-1">
                    <span className="text-emerald-300">{item.openPana}</span>
                    <span className="text-slate-500">-</span>
                    <span className={item.isRed ? 'red-pair-text' : 'text-white'}>{item.jodi}</span>
                    <span className="text-slate-500">-</span>
                    <span className="text-blue-300">{item.closePana}</span>
                  </div>

                  <div className="flex items-center justify-center gap-1 text-[9px] font-mono">
                    <span className={`px-1.5 py-0.5 rounded border font-bold ${getTypeBadgeClass(item.openType)}`}>{item.openType}</span>
                    <span className="text-slate-500">/</span>
                    <span className={`px-1.5 py-0.5 rounded border font-bold ${getTypeBadgeClass(item.closeType)}`}>{item.closeType}</span>
                    <span className="text-slate-400 ml-1">Sum {item.total}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* COMPACT LOGIC AUDIT */}
          <div className="glass-panel p-5 rounded-3xl border border-slate-700/60 space-y-3">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                  <Brain className="w-4 h-4" /> {predictionResult.displayName} Pana Pattern Audit
                </h3>
                <p className="text-[10px] text-slate-400 font-mono">
                  Scanned {predictionResult.cellCountScanned} cells ({predictionResult.panaCellCount} Pana records) in {predictionResult.executionTime}ms
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                {['ALL', 'TOP 4 OTC', 'OPEN', 'CLOSE'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setAuditFilter(f)}
                    className={`px-2.5 py-1 rounded-lg border font-bold transition ${
                      auditFilter === f
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 max-h-72 overflow-y-auto font-mono text-[11px]">
              {predictionResult.auditNotes.length > 0 && (
                <div className="bg-slate-900/90 border border-purple-500/30 rounded-xl p-2.5 space-y-0.5 text-purple-200">
                  {predictionResult.auditNotes.map((note, idx) => (
                    <p key={idx}>• {note}</p>
                  ))}
                </div>
              )}

              {(auditFilter === 'ALL' || auditFilter === 'TOP 4 OTC') &&
                predictionResult.top4OTCPanas.map((item) => (
                  <div key={`a_otc_${item.pana}`} className="border-l-2 border-amber-400/60 pl-2.5 space-y-0.5">
                    <div className="text-amber-300 font-bold">
                      OTC {item.pana} ({item.type}, Single {item.total}, {item.side}) — {item.matchPct}%
                    </div>
                    {item.reasons.map((r, i) => (
                      <div key={i} className="text-slate-300 text-[10px]">+ {r.label}</div>
                    ))}
                  </div>
                ))}

              {(auditFilter === 'ALL' || auditFilter === 'OPEN') &&
                predictionResult.topOpenPanas.slice(0, 4).map((item) => (
                  <div key={`a_o_${item.pana}`} className="border-l-2 border-emerald-400/60 pl-2.5 space-y-0.5">
                    <div className="text-emerald-300 font-bold">
                      OPEN {item.pana} ({item.type}, Ank {item.total}, Fam {item.familyKey}) — {item.matchPct}%
                    </div>
                    {item.reasons.map((r, i) => (
                      <div key={i} className="text-slate-300 text-[10px]">+ {r.label}</div>
                    ))}
                  </div>
                ))}

              {(auditFilter === 'ALL' || auditFilter === 'CLOSE') &&
                predictionResult.topClosePanas.slice(0, 4).map((item) => (
                  <div key={`a_c_${item.pana}`} className="border-l-2 border-blue-400/60 pl-2.5 space-y-0.5">
                    <div className="text-blue-300 font-bold">
                      CLOSE {item.pana} ({item.type}, Ank {item.total}, Fam {item.familyKey}) — {item.matchPct}%
                    </div>
                    {item.reasons.map((r, i) => (
                      <div key={i} className="text-slate-300 text-[10px]">+ {r.label}</div>
                    ))}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
