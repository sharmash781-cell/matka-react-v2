import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useChart, sortChartsByMarketTime, getChartDisplayName } from '../context/ChartContext';
import { computePanaPrediction, getPanaMarketProfile, getPanaTotal } from '../ai/panaPredictorEngine';
import { Zap, Trophy, Brain, Sparkles, Play, Flame, Lock, Unlock, Layers, Target, ChevronDown, ChevronUp, Copy, Check, Loader2, CheckCircle2, Search } from 'lucide-react';

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];

const getTypeBadgeClass = (type) => {
  if (type === 'TP') return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  if (type === 'DP') return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
};

const isPanaChartEntry = (key, ch) => {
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

const FamilyChips = ({ family = [], activePana = '' }) => (
  <div className="flex flex-wrap justify-center gap-1 pt-2 mt-1 border-t border-slate-800/80">
    {family.map((fp) => (
      <span
        key={fp}
        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
          fp === activePana
            ? 'bg-amber-400/25 border-amber-400/70 text-amber-200'
            : 'bg-slate-950/90 border-slate-800 text-slate-300'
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
  const allSortedKeys = sortChartsByMarketTime(Object.keys(charts));
  const panaChartKeys = allSortedKeys.filter(
    (key) => isPanaChartEntry(key, charts[key]) || key === activeChartName
  );

  const [targetRow, setTargetRow] = useState(1);
  const [targetCol, setTargetCol] = useState(1);
  const [useLiveOpen, setUseLiveOpen] = useState(true);
  const [predictionResult, setPredictionResult] = useState(null);
  const [auditFilter, setAuditFilter] = useState('ALL');
  const [showAudit, setShowAudit] = useState(false);
  const [openFamilyCard, setOpenFamilyCard] = useState({});
  const [copied, setCopied] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const scanTimersRef = useRef([]);

  const clearScanTimers = useCallback(() => {
    scanTimersRef.current.forEach((id) => clearTimeout(id));
    scanTimersRef.current = [];
  }, []);

  useEffect(() => () => clearScanTimers(), [clearScanTimers]);

  const pendingLiveOpen = useMemo(() => {
    const cell = activeChart?.data?.[targetRow - 1]?.[targetCol - 1];
    if (!cell) return null;
    const op = typeof cell.openPana === 'string' ? cell.openPana.trim() : '';
    const cp = typeof cell.closePana === 'string' ? cell.closePana.trim() : '';
    if (/^\d{3}$/.test(op) && !/^\d{3}$/.test(cp)) {
      return { openPana: op, openSingle: getPanaTotal(op) };
    }
    return null;
  }, [activeChart?.data, targetRow, targetCol]);

  const activeLiveOpen = predictionResult?.detectedLiveOpen || pendingLiveOpen;

  const handleCopyPredictions = async () => {
    const r = predictionResult;
    if (!r || r.empty) return;
    const lines = [
      `${r.profile.title.toUpperCase()}`,
      `Week #${r.targetRowDisplay} • ${r.colHeaderDisplay}`,
      '',
      `TOP 2 PANAS: ${r.top4OTCPanas.slice(0, 2).map((x) => x.pana).join(', ')}`,
      `OPEN PANAS: ${r.topOpenPanas.slice(0, 2).map((x) => x.pana).join(', ')}`,
      `CLOSE PANAS: ${r.topClosePanas.slice(0, 2).map((x) => x.pana).join(', ')}`,
      `BRACKETS: ${r.topBrackets.slice(0, 2).map((x) => x.jodi).join(', ')}`,
      `HALF SANGAM A: ${r.halfSangamA.slice(0, 2).map((x) => x.display).join(', ')}`,
      `HALF SANGAM B: ${r.halfSangamB.slice(0, 2).map((x) => x.display).join(', ')}`,
      `FULL SANGAM: ${r.fullSangam.slice(0, 2).map((x) => `${x.openPana}-${x.jodi}-${x.closePana}`).join(', ')}`
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (e) { }
  };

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

  // Auto-detect next target cell (or open-only live cell) & auto-run on chart switch / hydration
  useEffect(() => {
    if (!activeChart || !Array.isArray(activeChart.data)) return;
    const grid = activeChart.data;
    const cols = activeChart.cols || 7;
    const chartHasPanas = grid.some(
      (row) =>
        Array.isArray(row) &&
        row.some(
          (c) =>
            c &&
            ((typeof c.openPana === 'string' && /^\d{3}$/.test(c.openPana.trim())) ||
              (typeof c.closePana === 'string' && /^\d{3}$/.test(c.closePana.trim())))
        )
    );
    let lastR = -1;
    let lastC = -1;
    let lastCell = null;

    for (let r = 0; r < grid.length; r++) {
      if (!Array.isArray(grid[r])) continue;
      for (let c = 0; c < Math.min(cols, grid[r].length); c++) {
        const cell = grid[r][c];
        if (!cell) continue;
        const op = typeof cell.openPana === 'string' ? cell.openPana.trim() : '';
        const cp = typeof cell.closePana === 'string' ? cell.closePana.trim() : '';
        const v = typeof cell.val === 'string' ? cell.val.trim() : '';
        const isHoliday = v === '**' || v === '*' || v.toUpperCase() === 'XX';
        const hasAny = chartHasPanas ? (op !== '' || cp !== '' || isHoliday) : (v !== '');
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
    clearScanTimers();
    setIsScanning(false);
    setScanStep(0);
    setPredictionResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChartName, activeChart?.data, activeChart?.updatedAt]);

  const runWithScan = useCallback((rowNum, colNum, liveOpenFlag) => {
    clearScanTimers();
    setOpenFamilyCard({});
    setPredictionResult(null);
    setIsScanning(true);
    setScanStep(0);

    const t1 = setTimeout(() => setScanStep(1), 300);
    const t2 = setTimeout(() => setScanStep(2), 600);
    const t3 = setTimeout(() => {
      runForTarget(rowNum, colNum, liveOpenFlag);
      setIsScanning(false);
    }, 900);
    scanTimersRef.current = [t1, t2, t3];
  }, [clearScanTimers, runForTarget]);

  const handleRunClick = () => {
    runWithScan(targetRow, targetCol, useLiveOpen);
  };

  const handleToggleLiveOpen = () => {
    const nextVal = !useLiveOpen;
    setUseLiveOpen(nextVal);
    if (predictionResult || isScanning) {
      runWithScan(targetRow, targetCol, nextVal);
    }
  };

  const topFS = predictionResult?.fullSangam?.[0] || null;
  const maxCols = activeChart?.cols || 7;
  const colLabel = COL_HEADERS[Math.max(0, Math.min(COL_HEADERS.length - 1, (parseInt(targetCol, 10) || 1) - 1))];

  return (
    <div className="space-y-4 max-w-6xl mx-auto pb-8 font-poppins">
      {/* CLEAN CONTROL HEADER */}
      <div className="glass-panel p-4 sm:p-6 rounded-3xl border border-purple-500/35 bg-gradient-to-br from-slate-900 via-slate-900/95 to-purple-950/35 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-purple-500/25 to-pink-500/25 border border-purple-400/40 rounded-2xl text-purple-300 shadow-lg">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-2xl font-black text-white tracking-wide uppercase leading-tight">
                {profile.title}
              </h2>
              <p className="text-[11px] text-amber-300/90 font-bold tracking-wide mt-0.5">
                {profile.badge} • 220 Panas &amp; 35 Families
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {activeLiveOpen && (
              <button
                type="button"
                onClick={handleToggleLiveOpen}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black border transition active:scale-95 ${
                  useLiveOpen
                    ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                {useLiveOpen ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                <span>
                  {useLiveOpen
                    ? `Live Open: ${activeLiveOpen.openPana} (${activeLiveOpen.openSingle})`
                    : `Lock Open ${activeLiveOpen.openPana}`}
                </span>
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 px-3 py-1.5 rounded-full text-[11px] font-mono text-purple-200">
              <Brain className="w-3.5 h-3.5 text-purple-400" />
              {predictionResult?.panaCellCount || 0} records • {predictionResult?.executionTime || '0.00'}ms
            </span>
          </div>
        </div>

        {/* Pana Charts Quick-Switch Pill Strip */}
        {panaChartKeys.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-0.5">
              Pana Charts:
            </span>
            {panaChartKeys.map((key) => {
              const isSelected = key === activeChartName;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveChartName(key)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-black tracking-wide uppercase border transition active:scale-95 ${
                    isSelected
                      ? 'bg-gradient-to-r from-purple-600 to-pink-600 border-pink-400/70 text-white shadow-lg shadow-purple-900/50'
                      : 'bg-slate-950/80 border-slate-700/80 text-slate-300 hover:border-purple-400/60 hover:text-white'
                  }`}
                >
                  {getChartDisplayName(key, charts[key])}
                </button>
              );
            })}
          </div>
        )}

        {/* Clean 3-Column Target Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              1. Select Pana Chart
            </label>
            <select
              value={activeChartName}
              onChange={(e) => setActiveChartName(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700/90 text-white rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-purple-400"
            >
              {panaChartKeys.map((key) => (
                <option key={key} value={key}>
                  {getChartDisplayName(key, charts[key])}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              2. Target Week (Row)
            </label>
            <input
              type="number"
              min="1"
              max={Math.max(1, (activeChart?.data?.length || 1) + 1)}
              value={targetRow}
              onChange={(e) => {
                setTargetRow(Math.max(1, parseInt(e.target.value, 10) || 1));
                clearScanTimers();
                setIsScanning(false);
                setScanStep(0);
                setPredictionResult(null);
              }}
              className="w-full bg-slate-950 border border-slate-700/90 text-white rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold outline-none focus:border-purple-400 text-center"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              3. Target Day ({colLabel})
            </label>
            <input
              type="number"
              min="1"
              max={maxCols}
              value={targetCol}
              onChange={(e) => {
                setTargetCol(Math.max(1, Math.min(maxCols, parseInt(e.target.value, 10) || 1)));
                clearScanTimers();
                setIsScanning(false);
                setScanStep(0);
                setPredictionResult(null);
              }}
              className="w-full bg-slate-950 border border-slate-700/90 text-white rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold outline-none focus:border-purple-400 text-center"
            />
          </div>
        </div>

        <button
          onClick={handleRunClick}
          disabled={isScanning}
          className={`w-full bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 text-white font-black py-3 rounded-xl shadow-lg shadow-purple-950/60 transition transform flex items-center justify-center gap-2 text-sm uppercase tracking-wider ${
            isScanning ? 'opacity-80 cursor-wait' : 'hover:brightness-110 active:scale-[0.99]'
          }`}
        >
          {isScanning ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> SCANNING PATTERNS...
            </>
          ) : (
            <>
              <Play className="w-4 h-4 fill-current" /> RUN {profile.marketKey} PANA PREDICTOR
            </>
          )}
        </button>
      </div>

      {/* Live Pre-Run Pattern Scanning Card */}
      {isScanning && (
        <div className="glass-panel p-6 sm:p-8 rounded-3xl border border-purple-500/45 bg-gradient-to-br from-slate-900 via-slate-900/95 to-purple-950/40 shadow-2xl space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-purple-500/20 border border-purple-400/40 text-purple-300">
                <Search className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
                  Scanning {profile.marketKey} Patterns • Week #{targetRow}, {colLabel}
                </h3>
                <p className="text-[11px] text-slate-400 font-mono">
                  {pendingLiveOpen && useLiveOpen
                    ? `Live Open ${pendingLiveOpen.openPana} (${pendingLiveOpen.openSingle}) locked for Close scan`
                    : 'Running fresh full-history pattern analysis...'}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-black text-purple-300">
              {scanStep === 0 ? '33%' : scanStep === 1 ? '68%' : '96%'}
            </span>
          </div>

          <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-pink-500 via-purple-500 to-indigo-400 transition-all duration-300 ease-out"
              style={{ width: scanStep === 0 ? '33%' : scanStep === 1 ? '68%' : '96%' }}
            />
          </div>

          <div className="space-y-2 pt-1 font-mono text-xs">
            {[
              `Scanning ${activeChart?.data?.length || 0} weeks of ${profile.marketKey} history...`,
              `Checking Adaptive Cooldown, O→O, DP→DP & ${colLabel} shifts...`,
              `Finding today's Open & Close Panas, Brackets & Sangams...`
            ].map((label, idx) => {
              const done = scanStep > idx;
              const active = scanStep === idx;
              return (
                <div
                  key={idx}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border transition ${
                    done
                      ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-300'
                      : active
                      ? 'bg-purple-950/45 border-purple-400/50 text-white'
                      : 'bg-slate-950/50 border-slate-800/80 text-slate-500'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : active ? (
                    <Loader2 className="w-4 h-4 text-purple-300 animate-spin shrink-0" />
                  ) : (
                    <div className="w-4 h-4 rounded-full border border-slate-700 shrink-0" />
                  )}
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Ready-to-Run Card */}
      {!isScanning && !predictionResult && (
        <div className="glass-panel p-8 sm:p-10 rounded-3xl border border-dashed border-purple-500/35 bg-slate-900/50 text-center space-y-3">
          <div className="inline-flex items-center gap-2 bg-purple-500/15 border border-purple-400/40 text-purple-200 px-3.5 py-1.5 rounded-full text-xs font-black uppercase tracking-wider">
            <Target className="w-3.5 h-3.5 text-purple-300" />
            Ready to Run • {profile.marketKey} • Week #{targetRow} • {colLabel}
          </div>

          {pendingLiveOpen && (
            <div>
              <span className="inline-flex items-center gap-1.5 bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 px-3.5 py-1 rounded-full text-[11px] font-bold font-mono">
                <Lock className="w-3.5 h-3.5 text-emerald-300" />
                Live Open Detected: {pendingLiveOpen.openPana} (Single {pendingLiveOpen.openSingle}) — Ready to scan Close
              </span>
            </div>
          )}

          <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
            Click <strong className="text-white">RUN {profile.marketKey} PANA PREDICTOR</strong> to scan patterns and find today&apos;s Open &amp; Close.
          </p>
        </div>
      )}

      {/* Empty State */}
      {predictionResult?.empty && (
        <div className="glass-panel p-10 rounded-3xl border border-dashed border-slate-700 text-center space-y-2">
          <p className="text-base font-black text-amber-300">
            No Pana data before Week #{predictionResult.targetRowDisplay}, {predictionResult.colHeaderDisplay}
          </p>
          <p className="text-xs text-slate-400">Paste or add Pana rows in the Chart tab, or pick a later week.</p>
        </div>
      )}

      {/* Results Output */}
      {predictionResult && !predictionResult.empty && (
        <div className="space-y-4 animate-fadeIn">
          {/* HERO: #1 FULL SANGAM */}
          {topFS && (
            <div className="glass-panel p-5 sm:p-6 rounded-3xl border border-pink-500/40 relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900/95 to-purple-950/45 shadow-2xl">
              <div className="absolute top-0 right-0 bg-gradient-to-l from-pink-500 to-purple-600 text-white font-black text-[10px] uppercase tracking-widest px-4 py-1.5 rounded-bl-2xl shadow-lg flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 fill-current text-amber-300" /> TOP #1 FULL SANGAM
              </div>

              <div className="flex flex-col md:flex-row justify-between items-center gap-5 pt-2 md:pt-0">
                <div className="space-y-2.5 text-center md:text-left">
                  <span className="text-[11px] font-extrabold uppercase tracking-widest text-pink-300 flex items-center justify-center md:justify-start gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> {predictionResult.displayName} • Week #{predictionResult.targetRowDisplay}, {predictionResult.colHeaderDisplay}
                  </span>

                  <div className="flex items-center justify-center md:justify-start gap-2.5 sm:gap-4 flex-wrap">
                    <div className="bg-emerald-950/40 border border-emerald-500/35 rounded-2xl px-4 py-2 text-center min-w-[92px]">
                      <span className="block text-[9px] font-mono uppercase text-emerald-400 font-bold">Open Pana</span>
                      <span className="text-3xl sm:text-4xl font-black font-mono text-emerald-300 tracking-wider">{topFS.openPana}</span>
                    </div>
                    <span className="text-slate-600 text-2xl font-black">—</span>
                    <div className="bg-slate-950/70 border border-pink-500/40 rounded-2xl px-5 py-2 text-center min-w-[96px]">
                      <span className="block text-[9px] font-mono uppercase text-pink-400 font-bold">Bracket</span>
                      <span className={`text-4xl sm:text-5xl font-black font-mono tracking-wider ${topFS.isRed ? 'red-pair-text' : 'text-white'}`}>
                        {topFS.jodi}
                      </span>
                    </div>
                    <span className="text-slate-600 text-2xl font-black">—</span>
                    <div className="bg-blue-950/40 border border-blue-500/35 rounded-2xl px-4 py-2 text-center min-w-[92px]">
                      <span className="block text-[9px] font-mono uppercase text-blue-400 font-bold">Close Pana</span>
                      <span className="text-3xl sm:text-4xl font-black font-mono text-blue-300 tracking-wider">{topFS.closePana}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 text-[11px] text-slate-300 font-mono">
                    <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">Open: <strong className="text-emerald-300">{topFS.openSingle}</strong> ({topFS.openType})</span>
                    <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">Close: <strong className="text-blue-300">{topFS.closeSingle}</strong> ({topFS.closeType})</span>
                    <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">Total: <strong className="text-amber-300">{topFS.total}</strong></span>
                    <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">Diff: <strong className="text-rose-300">{topFS.diff}</strong></span>
                    {topFS.isRed && (
                      <span className="bg-rose-950/80 border border-rose-500/60 text-rose-300 text-[10px] font-black px-2.5 py-1 rounded-lg uppercase">
                        Red Pair
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-center md:text-right bg-slate-950/75 px-6 py-4 rounded-2xl border border-purple-500/30 min-w-[160px]">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-purple-300">Match Score</p>
                  <p className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-purple-300 mt-0.5">
                    {topFS.matchPct}%
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono mt-1">{predictionResult.cellCountScanned} draws scanned</p>
                  <button
                    type="button"
                    onClick={handleCopyPredictions}
                    className={`mt-2.5 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black border transition active:scale-95 ${
                      copied
                        ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-purple-400/60 hover:text-white'
                    }`}
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied!' : 'Copy All'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TOP 2 PANAS (OPEN OR CLOSE) */}
          <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-amber-500/35 space-y-3">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <h3 className="text-sm font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" /> Top 2 Panas (Open or Close)
              </h3>
              <span className="text-[10px] text-slate-400 font-mono">
                {predictionResult.usedLiveOpen ? 'Close-sharpened after Live Open' : 'Combined Open + Close rank'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {predictionResult.top4OTCPanas.slice(0, 2).map((item, idx) => {
                const famKey = `otc_${item.pana}`;
                const showFam = !!openFamilyCard[famKey];
                return (
                  <div
                    key={item.pana}
                    className={`p-4 rounded-2xl border transition flex flex-col justify-between ${
                      idx === 0
                        ? 'bg-gradient-to-b from-amber-950/45 to-slate-900/95 border-amber-400/65 shadow-lg shadow-amber-950/30'
                        : 'bg-slate-950/65 border-slate-800 hover:border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${idx === 0 ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                        #{idx + 1}
                      </span>
                      <span className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border ${
                        item.side === 'OPEN'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : item.side === 'CLOSE'
                          ? 'bg-blue-500/15 text-blue-300 border-blue-500/40'
                          : 'bg-purple-500/15 text-purple-300 border-purple-500/40'
                      }`}>
                        {item.side}
                      </span>
                    </div>

                    <div className="text-center py-2.5">
                      <div className="text-3xl sm:text-4xl font-black font-mono text-amber-200 tracking-wider">{item.pana}</div>
                      <div className="flex items-center justify-center gap-1.5 mt-1.5 text-[10px] font-mono">
                        <span className="text-slate-400">Ank <strong className="text-white">{item.total}</strong></span>
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black ${getTypeBadgeClass(item.type)}`}>{item.type}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono pt-2 border-t border-slate-800/80">
                      <span className="text-emerald-400 font-bold">{item.matchPct}%</span>
                      <button
                        type="button"
                        onClick={() => toggleFamily(famKey)}
                        className="text-purple-300 hover:text-white font-bold flex items-center gap-1 transition"
                      >
                        <Layers className="w-3 h-3" /> {showFam ? 'Hide' : `Fam ${item.familyKey}`}
                      </button>
                    </div>

                    {showFam && <FamilyChips family={item.family} activePana={item.pana} />}
                  </div>
                );
              })}
            </div>
          </div>

          {/* OPEN PANAS (2) & CLOSE PANAS (2) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* OPEN PANAS */}
            <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-emerald-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-wider text-emerald-400">Open Panas (Top 2)</h3>
                <span className="text-[10px] font-mono text-slate-400">Top 3 Open Singles</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topOpenSingles.map((s) => (
                  <div key={`os_${s.digit}`} className="bg-emerald-950/35 border border-emerald-500/30 rounded-xl py-2 text-center">
                    <span className="block text-2xl font-black text-emerald-300 font-mono leading-tight">{s.digit}</span>
                    <span className="block text-[9px] font-mono text-slate-400">{s.prob}%</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {predictionResult.topOpenPanas.slice(0, 2).map((item, idx) => {
                  const famKey = `op_${item.pana}`;
                  const showFam = !!openFamilyCard[famKey];
                  return (
                    <div key={`open_${item.pana}`} className="bg-slate-950/65 border border-slate-800 hover:border-emerald-500/50 rounded-2xl p-3 space-y-1.5 transition">
                      <div className="flex items-center justify-between text-[9px] font-mono">
                        <span className="text-emerald-400 font-black">#{idx + 1}</span>
                        <span className={`px-1.5 py-0.5 rounded border font-black ${getTypeBadgeClass(item.type)}`}>{item.type}</span>
                      </div>
                      <div className="text-center py-1">
                        <span className="text-3xl font-black font-mono text-white tracking-wider">{item.pana}</span>
                        <span className="block text-[10px] font-mono text-slate-400 mt-0.5">Open <strong className="text-emerald-300">{item.total}</strong> • {item.matchPct}%</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFamily(famKey)}
                        className="w-full text-[9px] font-mono text-purple-300 hover:text-white border-t border-slate-800/80 pt-1.5 transition"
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
            <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-blue-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-wider text-blue-400">Close Panas (Top 2)</h3>
                <span className="text-[10px] font-mono text-slate-400">Top 3 Close Singles</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topCloseSingles.map((s) => (
                  <div key={`cs_${s.digit}`} className="bg-blue-950/35 border border-blue-500/30 rounded-xl py-2 text-center">
                    <span className="block text-2xl font-black text-blue-300 font-mono leading-tight">{s.digit}</span>
                    <span className="block text-[9px] font-mono text-slate-400">{s.prob}%</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {predictionResult.topClosePanas.slice(0, 2).map((item, idx) => {
                  const famKey = `cl_${item.pana}`;
                  const showFam = !!openFamilyCard[famKey];
                  return (
                    <div key={`close_${item.pana}`} className="bg-slate-950/65 border border-slate-800 hover:border-blue-500/50 rounded-2xl p-3 space-y-1.5 transition">
                      <div className="flex items-center justify-between text-[9px] font-mono">
                        <span className="text-blue-400 font-black">#{idx + 1}</span>
                        <span className={`px-1.5 py-0.5 rounded border font-black ${getTypeBadgeClass(item.type)}`}>{item.type}</span>
                      </div>
                      <div className="text-center py-1">
                        <span className="text-3xl font-black font-mono text-white tracking-wider">{item.pana}</span>
                        <span className="block text-[10px] font-mono text-slate-400 mt-0.5">Close <strong className="text-blue-300">{item.total}</strong> • {item.matchPct}%</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFamily(famKey)}
                        className="w-full text-[9px] font-mono text-purple-300 hover:text-white border-t border-slate-800/80 pt-1.5 transition"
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

          {/* BRACKETS / JODIS (TOP 2) */}
          <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-pink-500/30 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-wider text-pink-400 flex items-center gap-2">
                <Target className="w-4 h-4 text-pink-400" /> Brackets / Jodis (Top 2)
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Paired Open &amp; Close Panas</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {predictionResult.topBrackets.slice(0, 2).map((b, idx) => (
                <div
                  key={`br_${b.jodi}`}
                  className={`p-3 rounded-2xl border text-center space-y-1 transition ${
                    idx === 0
                      ? 'bg-gradient-to-b from-pink-950/55 to-purple-950/45 border-pink-400/65 shadow-md'
                      : 'bg-slate-950/65 border-slate-800 hover:border-pink-500/40'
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
                  <div className="text-[9px] font-mono text-slate-300 bg-slate-900/90 border border-slate-800 rounded-lg px-1 py-0.5">
                    <span className="text-emerald-300">{b.bestOpenPana}</span>-<span className="text-blue-300">{b.bestClosePana}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* HALF SANGAM A & HALF SANGAM B */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-teal-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-wider text-teal-300">Half Sangam A (Top 2)</h3>
                <span className="text-[10px] font-mono text-slate-400">Open Pana × Close Single</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {predictionResult.halfSangamA.slice(0, 2).map((item, idx) => (
                  <div key={`hsa_${item.openPana}_${item.closeSingle}`} className="bg-slate-950/65 border border-slate-800 hover:border-teal-500/50 rounded-2xl p-3 text-center space-y-1 transition">
                    <div className="flex items-center justify-between text-[9px] font-mono">
                      <span className="text-teal-400 font-black">#{idx + 1}</span>
                      <span className={`px-1.5 rounded border font-black ${getTypeBadgeClass(item.openType)}`}>{item.openType}</span>
                    </div>
                    <div className="text-lg font-black font-mono text-white tracking-wide py-0.5">
                      <span className="text-emerald-300">{item.openPana}</span>
                      <span className="text-slate-500 mx-1">×</span>
                      <span className="text-blue-300">{item.closeSingle}</span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      <strong className={item.isRed ? 'red-pair-text' : 'text-amber-300'}>{item.jodi}</strong> • {item.matchPct}%
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-indigo-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-wider text-indigo-300">Half Sangam B (Top 2)</h3>
                <span className="text-[10px] font-mono text-slate-400">Open Single × Close Pana</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {predictionResult.halfSangamB.slice(0, 2).map((item, idx) => (
                  <div key={`hsb_${item.openSingle}_${item.closePana}`} className="bg-slate-950/65 border border-slate-800 hover:border-indigo-500/50 rounded-2xl p-3 text-center space-y-1 transition">
                    <div className="flex items-center justify-between text-[9px] font-mono">
                      <span className="text-indigo-400 font-black">#{idx + 1}</span>
                      <span className={`px-1.5 rounded border font-black ${getTypeBadgeClass(item.closeType)}`}>{item.closeType}</span>
                    </div>
                    <div className="text-lg font-black font-mono text-white tracking-wide py-0.5">
                      <span className="text-emerald-300">{item.openSingle}</span>
                      <span className="text-slate-500 mx-1">×</span>
                      <span className="text-blue-300">{item.closePana}</span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      <strong className={item.isRed ? 'red-pair-text' : 'text-amber-300'}>{item.jodi}</strong> • {item.matchPct}%
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* FULL SANGAM TOP 2 */}
          <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-purple-500/35 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-wider text-purple-300 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-400" /> Full Sangam (Top 2)
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Open Pana — Bracket — Close Pana</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {predictionResult.fullSangam.slice(0, 2).map((item, idx) => (
                <div
                  key={`fs_${item.openPana}_${item.closePana}`}
                  className={`p-3.5 rounded-2xl border space-y-2 text-center transition ${
                    idx === 0
                      ? 'bg-gradient-to-b from-pink-950/55 to-purple-950/55 border-pink-400/65 shadow-md'
                      : 'bg-slate-950/65 border-slate-800 hover:border-purple-500/40'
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
                    <span className="text-slate-600">-</span>
                    <span className={item.isRed ? 'red-pair-text' : 'text-white'}>{item.jodi}</span>
                    <span className="text-slate-600">-</span>
                    <span className="text-blue-300">{item.closePana}</span>
                  </div>

                  <div className="flex items-center justify-center gap-1 text-[9px] font-mono">
                    <span className={`px-1.5 py-0.5 rounded border font-bold ${getTypeBadgeClass(item.openType)}`}>{item.openType}</span>
                    <span className="text-slate-600">/</span>
                    <span className={`px-1.5 py-0.5 rounded border font-bold ${getTypeBadgeClass(item.closeType)}`}>{item.closeType}</span>
                    <span className="text-slate-400 ml-1">Sum {item.total}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* COLLAPSIBLE PATTERN AUDIT */}
          <div className="glass-panel rounded-3xl border border-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAudit((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-900/60 transition"
            >
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                  {predictionResult.displayName} Pattern Audit
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  ({predictionResult.cellCountScanned} draws • {predictionResult.executionTime}ms)
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1">
                {showAudit ? 'Hide' : 'Show'} {showAudit ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </button>

            {showAudit && (
              <div className="px-5 pb-5 space-y-3 border-t border-slate-800/80 pt-3">
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                  {['ALL', 'TOP 2 OTC', 'OPEN', 'CLOSE'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setAuditFilter(f)}
                      className={`px-2.5 py-1 rounded-lg border font-bold transition ${
                        auditFilter === f
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 max-h-72 overflow-y-auto font-mono text-[11px]">
                  {predictionResult.auditNotes.length > 0 && (
                    <div className="bg-slate-900/90 border border-purple-500/30 rounded-xl p-2.5 space-y-0.5 text-purple-200">
                      {predictionResult.auditNotes.map((note, idx) => (
                        <p key={idx}>• {note}</p>
                      ))}
                    </div>
                  )}

                  {(auditFilter === 'ALL' || auditFilter === 'TOP 2 OTC') &&
                    predictionResult.top4OTCPanas.slice(0, 2).map((item) => (
                      <div key={`a_otc_${item.pana}`} className="border-l-2 border-amber-400/60 pl-2.5 space-y-0.5">
                        <div className="text-amber-300 font-bold">
                          OTC {item.pana} ({item.type}, Ank {item.total}, {item.side}) — {item.matchPct}%
                        </div>
                        {item.reasons.map((r, i) => (
                          <div key={i} className="text-slate-300 text-[10px]">+ {r.label}</div>
                        ))}
                      </div>
                    ))}

                  {(auditFilter === 'ALL' || auditFilter === 'OPEN') &&
                    predictionResult.topOpenPanas.slice(0, 2).map((item) => (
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
                    predictionResult.topClosePanas.slice(0, 2).map((item) => (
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
            )}
          </div>
        </div>
      )}
    </div>
  );
};
