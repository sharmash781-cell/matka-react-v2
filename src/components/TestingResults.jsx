import React, { useState, useEffect, useMemo } from 'react';
import { useChart, useActiveTab, sortChartsByMarketTime, getChartDisplayName } from '../context/ChartContext';
import {
  evaluateJodiChartLastNDaysAsync,
  evaluatePanaChartLastNDaysAsync,
  evaluateSingleCell,
  aggregateJodiSummaries,
  aggregatePanaSummaries,
  clearTestingCache
} from '../ai/testingResultsEngine';
import {
  ClipboardCheck,
  RefreshCw,
  ArrowLeft,
  ChevronRight,
  Loader2,
  CheckCircle2,
  XCircle,
  ArrowUpDown,
  Target,
  Layers,
  Flame,
  TrendingUp
} from 'lucide-react';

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

const pctTone = (val, good = 65, mid = 50) => {
  if (val >= good) return 'text-emerald-300';
  if (val >= mid) return 'text-amber-300';
  return 'text-rose-300';
};

const KpiCard = ({ label, value, sub, accent = 'border-slate-700/80', valueClass = 'text-white' }) => (
  <div className={`glass-panel rounded-2xl border ${accent} bg-slate-950/65 p-3.5 sm:p-4 space-y-1`}>
    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</p>
    <p className={`text-xl sm:text-2xl font-black font-mono leading-tight ${valueClass}`}>{value}</p>
    <p className="text-[10px] font-mono text-slate-400 leading-snug">{sub}</p>
  </div>
);

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];

const StatusPill = ({ status, text }) => {
  const cls =
    status === 'BOTH' || status === 'TOP1' || status === 'EXACT' || status === 'DIRECT' || status === 'OPEN_PASS'
      ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
      : status === 'OTC_PASS'
      ? 'bg-teal-500/20 border-teal-400/55 text-teal-200'
      : status === 'PASS' || status === 'CUT'
      ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
      : status === 'REV' || status === 'FAM'
      ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
      : status === 'PENDING'
      ? 'bg-slate-800/80 border-slate-700 text-slate-400'
      : 'bg-rose-950/60 border-rose-500/35 text-rose-300/90';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-mono font-black whitespace-nowrap ${cls}`}>
      {text}
    </span>
  );
};

export const TestingResults = ({ initialMode = 'jodi', initialChartKey = null, isActive = true }) => {
  const { charts = {}, customAIPatterns = [], lastEditedCell = null } = useChart();
  const { registerBackHandler, unregisterBackHandler } = useActiveTab();

  const allSortedKeys = useMemo(() => sortChartsByMarketTime(Object.keys(charts)), [charts]);
  const jodiKeys = useMemo(
    () => allSortedKeys.filter((k) => !isPanaChartEntry(k, charts[k])),
    [allSortedKeys, charts]
  );
  const panaKeys = useMemo(
    () => allSortedKeys.filter((k) => isPanaChartEntry(k, charts[k])),
    [allSortedKeys, charts]
  );

  const [mode, setMode] = useState(initialMode === 'pana' && panaKeys.length > 0 ? 'pana' : 'jodi');
  const [windowDays, setWindowDays] = useState(50);
  const [viewScope, setViewScope] = useState('all'); // 'all' | 'individual'
  const [selectedChartKey, setSelectedChartKey] = useState(null);
  const [resultsMap, setResultsMap] = useState({});
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState({ currentName: '', done: 0, total: 0 });
  const [rowFilter, setRowFilter] = useState('ALL');
  const [latestFirst, setLatestFirst] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [cellCheckRow, setCellCheckRow] = useState('');
  const [cellCheckCol, setCellCheckCol] = useState(1);

  useEffect(() => {
    if (isActive && selectedChartKey) {
      registerBackHandler('testing-detail', () => {
        setSelectedChartKey(null);
        setViewScope('all');
      });
      return () => unregisterBackHandler('testing-detail');
    }
    unregisterBackHandler('testing-detail');
  }, [isActive, selectedChartKey, registerBackHandler, unregisterBackHandler]);
  const [cellCheckResult, setCellCheckResult] = useState(null);

  const panaKeySet = useMemo(() => new Set(panaKeys), [panaKeys]);
  const allCombinedKeys = useMemo(() => [...jodiKeys, ...panaKeys], [jodiKeys, panaKeys]);
  const activeKeys = mode === 'all' ? allCombinedKeys : mode === 'pana' ? panaKeys : jodiKeys;
  const selectedMode = selectedChartKey
    ? (panaKeySet.has(selectedChartKey) ? 'pana' : 'jodi')
    : (mode === 'pana' ? 'pana' : 'jodi');

  useEffect(() => {
    const nextMode = initialMode === 'pana' && panaKeys.length > 0 ? 'pana' : 'jodi';
    setMode((prev) => (prev === nextMode ? prev : nextMode));
  }, [initialMode, panaKeys.length]);

  useEffect(() => {
    if (selectedChartKey && !activeKeys.includes(selectedChartKey)) {
      setSelectedChartKey(null);
      setViewScope('all');
    }
  }, [activeKeys, selectedChartKey]);

  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    const isCancelled = () => cancelled;

    const runBatch = async () => {
      if (activeKeys.length === 0) {
        setResultsMap({});
        setIsRunning(false);
        return;
      }

      // In Individual view, run ONLY the selected chart instantly (zero wait for other charts!)
      const orderedKeys =
        viewScope === 'individual' && selectedChartKey && activeKeys.includes(selectedChartKey)
          ? [selectedChartKey]
          : selectedChartKey && activeKeys.includes(selectedChartKey)
          ? [selectedChartKey, ...activeKeys.filter((k) => k !== selectedChartKey)]
          : activeKeys;

      setIsRunning(true);
      setProgress({ currentName: getChartDisplayName(orderedKeys[0], charts[orderedKeys[0]]), done: 0, total: orderedKeys.length });

      // Smooth 60fps frame-aligned batch flushing (zero UI freeze on mobile WebView)
      const yieldFrame = () =>
        new Promise((resolve) =>
          typeof requestAnimationFrame === 'function'
            ? requestAnimationFrame(() => resolve())
            : setTimeout(resolve, 0)
        );
      // Let the browser paint the tab switch & progress bar BEFORE heavy computation starts
      await yieldFrame();
      if (cancelled) return;

      let pendingUpdates = {};
      let lastFlush = typeof performance !== 'undefined' ? performance.now() : Date.now();
      for (let idx = 0; idx < orderedKeys.length; idx++) {
        if (cancelled) return;
        const key = orderedKeys[idx];
        const ch = charts[key];
        const disp = getChartDisplayName(key, ch);

        const isKeyPana = mode === 'pana' || (mode === 'all' && panaKeySet.has(key));
        const res =
          isKeyPana
            ? await evaluatePanaChartLastNDaysAsync({
                chart: ch,
                chartName: key,
                days: windowDays,
                isCancelled
              })
            : await evaluateJodiChartLastNDaysAsync({
                chart: ch,
                chartName: key,
                days: windowDays,
                customAIPatterns,
                isCancelled
              });

        if (cancelled || !res) return;
        pendingUpdates[key] = res;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (idx === orderedKeys.length - 1 || idx === 0 || now - lastFlush >= 32) {
          const flush = pendingUpdates;
          pendingUpdates = {};
          lastFlush = now;
          setResultsMap((prev) => ({ ...prev, ...flush }));
          setProgress({ currentName: disp, done: idx + 1, total: orderedKeys.length });
          await yieldFrame();
        }
      }

      if (!cancelled) {
        setProgress({ currentName: '', done: orderedKeys.length, total: orderedKeys.length });
        setIsRunning(false);
      }
    };

    runBatch();
    return () => {
      cancelled = true;
    };
  }, [mode, windowDays, viewScope, selectedChartKey, charts, customAIPatterns, refreshTick, isActive]);

  const handleSwitchMode = (nextMode) => {
    if (nextMode === mode) return;
    if (nextMode === 'pana' && panaKeys.length === 0) return;
    // Keep already-computed resultsMap intact (Jodi & Pana keys are disjoint -> instant tab switching!)
    setSelectedChartKey(null);
    setViewScope('all');
    setRowFilter('ALL');
    setMode(nextMode);
  };

  const handleSwitchScope = (nextScope) => {
    if (nextScope === 'all') {
      setViewScope('all');
      setSelectedChartKey(null);
      setRowFilter('ALL');
    } else {
      const target =
        (selectedChartKey && activeKeys.includes(selectedChartKey) && selectedChartKey) ||
        (initialChartKey && activeKeys.includes(initialChartKey) && initialChartKey) ||
        activeKeys[0] ||
        null;
      setViewScope('individual');
      setSelectedChartKey(target);
      setRowFilter('ALL');
    }
  };

  const handleWindowChange = (days) => {
    if (days === windowDays) return;
    setResultsMap({});
    setRowFilter('ALL');
    setWindowDays(days);
  };

  const handleReTest = () => {
    clearTestingCache();
    setResultsMap({});
    setRefreshTick((t) => t + 1);
  };

  const jodiSummaries = useMemo(
    () => jodiKeys.map((k) => (resultsMap[k]?.mode === 'jodi' ? resultsMap[k].summary : null)).filter(Boolean),
    [jodiKeys, resultsMap]
  );
  const panaSummaries = useMemo(
    () => panaKeys.map((k) => (resultsMap[k]?.mode === 'pana' ? resultsMap[k].summary : null)).filter(Boolean),
    [panaKeys, resultsMap]
  );

  const aggJodi = useMemo(() => aggregateJodiSummaries(mode !== 'pana' ? jodiSummaries : []), [mode, jodiSummaries]);
  const aggPana = useMemo(() => aggregatePanaSummaries(mode !== 'jodi' ? panaSummaries : []), [mode, panaSummaries]);
  const aggCombined = useMemo(() => {
    const totalN = (aggJodi.n || 0) + (aggPana.n || 0);
    const totalPass = (aggJodi.dayPass || 0) + (aggPana.panaDayPass || 0);
    const totalFail = totalN - totalPass;
    const totalPct = totalN > 0 ? parseFloat(((100 * totalPass) / totalN).toFixed(2)) : 0;
    return { totalN, totalPass, totalFail, totalPct };
  }, [aggJodi, aggPana]);

  const selectedResult = selectedChartKey ? resultsMap[selectedChartKey] || null : null;
  const selectedChart = selectedChartKey ? charts[selectedChartKey] || null : null;
  const selectedCols = Math.max(1, Math.min(8, parseInt(selectedChart?.cols, 10) || (selectedChart?.data?.[0]?.length || 7)));

  useEffect(() => {
    if (!selectedChartKey || !selectedChart) {
      setCellCheckResult(null);
      return;
    }
    if (lastEditedCell && lastEditedCell.chartKey === selectedChartKey) {
      setCellCheckRow(String(lastEditedCell.rowNum));
      setCellCheckCol(lastEditedCell.colNum);
      setCellCheckResult(
        evaluateSingleCell({
          chart: selectedChart,
          chartName: selectedChartKey,
          mode: selectedMode,
          rowNum: lastEditedCell.rowNum,
          colNum: lastEditedCell.colNum,
          customAIPatterns
        })
      );
    } else if (selectedResult?.summary?.latestRow) {
      setCellCheckRow(String(selectedResult.summary.latestRow.rowNum));
      setCellCheckCol(selectedResult.summary.latestRow.colNum);
      setCellCheckResult(null);
    } else {
      setCellCheckResult(null);
    }
  }, [selectedChartKey, selectedChart, selectedMode, customAIPatterns, lastEditedCell, selectedResult?.summary?.latestRow?.rowNum, selectedResult?.summary?.latestRow?.colNum]);

  const handleRunCellCheck = (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (!selectedChartKey || !selectedChart) return;
    setCellCheckResult(
      evaluateSingleCell({
        chart: selectedChart,
        chartName: selectedChartKey,
        mode: selectedMode,
        rowNum: cellCheckRow,
        colNum: cellCheckCol,
        customAIPatterns
      })
    );
  };

  const filteredRows = useMemo(() => {
    if (!selectedResult) return [];
    const base = selectedResult.rows.filter((r) => {
      if (rowFilter === 'ALL') return true;
      if (selectedMode === 'jodi') {
        if (rowFilter === 'DAY_PASS') return r.dayPass;
        if (rowFilter === 'DAY_FAIL') return !r.dayPass;
        if (rowFilter === 'BOTH') return r.dayBoth;
        if (rowFilter === 'OPEN_HIT') return r.openPass;
        if (rowFilter === 'CLOSE_HIT') return r.closePass;
        if (rowFilter === 'TOTAL_HIT') return r.totalPassWithCut;
        if (rowFilter === 'JODI_HIT') return r.jodiExactPass;
        if (rowFilter === 'JODI_SHARP') return r.jodiSharp;
        if (rowFilter === 'ML_PLAY') return r.mlGrade === 'PLAY';
        if (rowFilter === 'ML_SKIP') return r.mlGrade === 'SKIP';
      } else {
        if (rowFilter === 'DAY_PASS') return r.panaDayPass;
        if (rowFilter === 'DAY_FAIL') return !r.panaDayPass;
        if (rowFilter === 'OC_HIT') return r.ocPanaPass;
        if (rowFilter === 'OTC_HIT') return r.otcPanaHit;
        if (rowFilter === 'BOTH') return r.panaBothPass;
        if (rowFilter === 'OPEN_HIT') return r.openPanaHit;
        if (rowFilter === 'CLOSE_HIT') return r.closePanaHit;
        if (rowFilter === 'TOTAL_HIT') return r.totalPassWithCut;
        if (rowFilter === 'PANA_HIT') return r.anyPanaExact || r.anyPanaFam;
        if (rowFilter === 'JODI_HIT') return r.bracketExactPass;
      }
      return true;
    });
    return latestFirst ? [...base].reverse() : base;
  }, [selectedResult, rowFilter, selectedMode, latestFirst]);

  const progressPct = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  const filterPills =
    selectedMode === 'jodi'
      ? [
          ['ALL', 'All'],
          ['DAY_PASS', 'Pass'],
          ['DAY_FAIL', 'Fail'],
          ['BOTH', 'Both'],
          ['OPEN_HIT', 'Open Hit'],
          ['CLOSE_HIT', 'Close Hit'],
          ['TOTAL_HIT', 'Total Hit'],
          ['JODI_HIT', 'Jodi Hit'],
          ['JODI_SHARP', '🎯 Jodi Sharp'],
          ['ML_PLAY', 'ML Play'],
          ['ML_SKIP', 'ML Skip']
        ]
      : [
          ['ALL', 'All'],
          ['DAY_PASS', 'Pass (O/C+OTC)'],
          ['DAY_FAIL', 'Fail'],
          ['OC_HIT', 'O/C Hit'],
          ['OTC_HIT', 'OTC Backup'],
          ['BOTH', 'Both O&C'],
          ['OPEN_HIT', 'Open Hit'],
          ['CLOSE_HIT', 'Close Hit'],
          ['TOTAL_HIT', 'Total Hit'],
          ['JODI_HIT', 'Bracket Hit']
        ];

  return (
    <div className="space-y-4 max-w-6xl mx-auto pb-8 font-poppins">
      {/* HEADER CONTROL PANEL */}
      <div className="glass-panel p-4 sm:p-6 rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-slate-900 via-slate-900/95 to-emerald-950/25 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-emerald-500/25 to-blue-500/25 border border-emerald-400/40 rounded-2xl text-emerald-300 shadow-lg">
              <ClipboardCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-2xl font-black text-white tracking-wide uppercase leading-tight">
                Testing Results
              </h2>
              <p className="text-[11px] text-emerald-300/90 font-bold tracking-wide mt-0.5">
                Past Verification • Live Chart Database • Top-2 Totals Only
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleReTest}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black border bg-slate-900 border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/15 hover:text-emerald-200 transition active:scale-95"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRunning ? 'animate-spin' : ''}`} />
              <span>Re-Test</span>
            </button>
          </div>
        </div>

        {/* Mode & Window Controls */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="inline-flex items-center gap-1.5 bg-slate-950/90 border border-slate-800 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => handleSwitchMode('jodi')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition active:scale-95 ${
                mode === 'jodi'
                  ? 'bg-gradient-to-r from-blue-600 to-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>Jodi Charts</span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${mode === 'jodi' ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'}`}>
                {jodiKeys.length}
              </span>
            </button>
            <button
              type="button"
              disabled={panaKeys.length === 0}
              onClick={() => handleSwitchMode('pana')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
                mode === 'pana'
                  ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>Pana Charts</span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${mode === 'pana' ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'}`}>
                {panaKeys.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition active:scale-95 ${
                mode === 'all'
                  ? 'bg-gradient-to-r from-amber-500 to-emerald-500 text-slate-950 shadow'
                  : 'text-amber-300/90 hover:text-white'
              }`}
            >
              <span>All (J+P)</span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${mode === 'all' ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-amber-300'}`}>
                {allCombinedKeys.length}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="inline-flex items-center gap-1 bg-slate-950/90 border border-slate-800 p-0.5 rounded-xl mr-1">
              <button
                type="button"
                onClick={() => handleSwitchScope('all')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wide transition active:scale-95 ${
                  viewScope === 'all' && !selectedChartKey
                    ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                All Charts
              </button>
              <button
                type="button"
                onClick={() => handleSwitchScope('individual')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wide transition active:scale-95 ${
                  viewScope === 'individual' || selectedChartKey
                    ? 'bg-blue-500/25 text-blue-200 border border-blue-400/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Individual
              </button>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">Window:</span>
            {[50, 25, 10].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleWindowChange(d)}
                className={`px-3 py-1 rounded-xl text-[11px] font-mono font-black border transition active:scale-95 ${
                  windowDays === d
                    ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>
        </div>

        {/* Live Batch Progress Bar */}
        {isRunning && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-emerald-300 flex items-center gap-1.5 font-bold">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Testing {progress.currentName || '...'} ({Math.min(progress.done + 1, progress.total)}/{progress.total})
              </span>
              <span className="text-slate-400">{progressPct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 via-blue-500 to-purple-500 transition-all duration-300"
                style={{ width: `${Math.max(8, progressPct)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* VIEW A: ALL CHARTS OVERVIEW */}
      {!selectedChartKey && (
        <div className="space-y-4 animate-fadeIn">
          {/* Aggregate KPI Cards */}
          {mode === 'all' ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <KpiCard
                label="Total All Charts (J+P)"
                value={`${aggCombined.totalPass}P / ${aggCombined.totalFail}F`}
                sub={`${aggCombined.totalPct}% across ${aggCombined.totalN} draws (${jodiKeys.length}J + ${panaKeys.length}P)`}
                accent="border-amber-500/45"
                valueClass={pctTone(aggCombined.totalPct, 55, 42)}
              />
              <KpiCard
                label={`Jodi Charts (${jodiKeys.length})`}
                value={`${aggJodi.dayPass}P / ${aggJodi.dayFail}F`}
                sub={`${aggJodi.dayPassPct}% (2-Fam) • Both: ${aggJodi.dayBoth} • Jodi-10: ${aggJodi.jodiExactPass}`}
                accent="border-emerald-500/35"
                valueClass={pctTone(aggJodi.dayPassPct)}
              />
              <KpiCard
                label={`Pana Charts (${panaKeys.length})`}
                value={`${aggPana.panaDayPass}P / ${aggPana.panaDayFail}F`}
                sub={`${aggPana.panaDayPct}% (O/C:${aggPana.ocPanaPass} + OTC:${aggPana.otcRescuePass} • Ex/Fam ONLY)`}
                accent="border-pink-500/35"
                valueClass={pctTone(aggPana.panaDayPct, 50, 40)}
              />
              <KpiCard
                label="ML PLAY Signal (Jodi)"
                value={aggJodi.mlPlayTotal ? `${aggJodi.mlPlayPass}/${aggJodi.mlPlayTotal}` : '—'}
                sub={aggJodi.mlPlayTotal ? `PLAY ${aggJodi.mlPlayPct}% • SP ${aggJodi.mlStrongPass}/${aggJodi.mlStrongTotal} • SKIP ✓ ${aggJodi.mlSkipAvoidedFail}` : 'Scanning...'}
                accent="border-sky-500/35"
                valueClass={pctTone(aggJodi.mlPlayPct)}
              />
            </div>
          ) : mode === 'jodi' ? (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <KpiCard
                label="Days Passed (2-Fam)"
                value={`${aggJodi.dayPass}P / ${aggJodi.dayFail}F`}
                sub={`${aggJodi.dayPassPct}% • Direct-3: ${aggJodi.dayDirectPass} (${aggJodi.dayDirectPct}%) • Both: ${aggJodi.dayBoth}`}
                accent="border-emerald-500/35"
                valueClass={pctTone(aggJodi.dayPassPct)}
              />
              <KpiCard
                label="Open Passed"
                value={`${aggJodi.openPass}/${aggJodi.n}`}
                sub={`${aggJodi.openPct}% • Direct: ${aggJodi.openDirect} • Cut: ${aggJodi.openCut}`}
                accent="border-emerald-500/25"
                valueClass="text-emerald-300"
              />
              <KpiCard
                label="Close Passed"
                value={`${aggJodi.closePass}/${aggJodi.n}`}
                sub={`${aggJodi.closePct}% • Direct: ${aggJodi.closeDirect} • Cut: ${aggJodi.closeCut}`}
                accent="border-blue-500/30"
                valueClass="text-blue-300"
              />
              <KpiCard
                label="Top-2 +Totals"
                value={`${aggJodi.totalExactPass}/${aggJodi.n}`}
                sub={`Exact ${aggJodi.totalExactPct}% • w/Cut: ${aggJodi.totalWithCutPass} (${aggJodi.totalWithCutPct}%)`}
                accent="border-amber-500/35"
                valueClass="text-amber-300"
              />
              <KpiCard
                label="Top-6 Brackets"
                value={`${aggJodi.jodiExactPass}/${aggJodi.n}`}
                sub={`Exact ${aggJodi.jodiExactPct}% • #1: ${aggJodi.jodiTop1Pass} • Fam: ${aggJodi.jodiFamPass}${aggJodi.jodiSharpTotal ? ` • Sharp: ${aggJodi.jodiSharpPass}/${aggJodi.jodiSharpTotal} (${aggJodi.jodiSharpPct}%)` : ''}`}
                accent="border-purple-500/35"
                valueClass="text-purple-300"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <KpiCard
                label="Pana Pass (O/C + OTC)"
                value={`${aggPana.panaDayPass}P / ${aggPana.panaDayFail}F`}
                sub={`${aggPana.panaDayPct}% • O/C:${aggPana.ocPanaPass} (${aggPana.ocPanaPct}%) • OTC Saves:+${aggPana.otcRescuePass}`}
                accent="border-pink-500/40"
                valueClass={pctTone(aggPana.panaDayPct, 50, 40)}
              />
              <KpiCard
                label="All Pana Exact & Fam"
                value={`${aggPana.anyPanaExact} Ex`}
                sub={`O/C:${aggPana.openPanaExact + aggPana.closePanaExact}Ex • OTC:${aggPana.otcExactPass}Ex/${aggPana.otcFamPass}Fm`}
                accent="border-amber-500/35"
                valueClass="text-amber-300"
              />
              <KpiCard
                label="Singles Info (Not Pass)"
                value={`${aggPana.singleDayPass}/${aggPana.n}`}
                sub={`${aggPana.singleDayPct}% • O:${aggPana.openSinglePass} • C:${aggPana.closeSinglePass} (info only)`}
                accent="border-slate-600/50"
                valueClass="text-slate-300"
              />
              <KpiCard
                label="Top-2 +Totals"
                value={`${aggPana.totalExactPass}/${aggPana.n}`}
                sub={`Exact ${aggPana.totalExactPct}% • w/Cut: ${aggPana.totalWithCutPass} (${aggPana.totalWithCutPct}%)`}
                accent="border-emerald-500/25"
                valueClass="text-emerald-300"
              />
              <KpiCard
                label="Brackets & Sangams"
                value={`${aggPana.bracketExactPass} Br`}
                sub={`Fam:${aggPana.bracketFamPass} • HSA:${aggPana.hsaHit} HSB:${aggPana.hsbHit} FS:${aggPana.fsHit}`}
                accent="border-purple-500/35"
                valueClass="text-purple-300"
              />
            </div>
          )}

          {/* ML Signal Accuracy Overview Strip (All Jodi Charts) */}
          {mode !== 'pana' && aggJodi.mlCheckedTotal > 0 && (
            <div className="glass-panel px-4 py-2.5 rounded-2xl border border-emerald-500/30 bg-slate-950/75 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">ML Audit ({aggJodi.mlCheckedTotal}d):</span>
                {aggJodi.mlStrongTotal > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-950/70 border border-emerald-400/55 text-emerald-200 font-black">
                    STRONG PLAY: {aggJodi.mlStrongPass}/{aggJodi.mlStrongTotal} ({aggJodi.mlStrongPct}%)
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-lg bg-emerald-950/45 border border-emerald-500/35 text-emerald-300 font-bold">
                  PLAY: {aggJodi.mlPlayPass}/{aggJodi.mlPlayTotal} ({aggJodi.mlPlayPct}%)
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-amber-950/40 border border-amber-500/30 text-amber-200 font-bold">
                  WATCH: {aggJodi.mlWatchPass}/{aggJodi.mlWatchTotal} ({aggJodi.mlWatchPct}%)
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200 font-bold">
                  SKIP: {aggJodi.mlSkipPass}/{aggJodi.mlSkipTotal} ({aggJodi.mlSkipPassPct}% • {aggJodi.mlSkipAvoidedFail} fails avoided ✓)
                </span>
              </div>
            </div>
          )}

          {/* Desktop Overview Table */}
          <div className="hidden md:block glass-panel rounded-3xl border border-slate-800 overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-800/90 flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                All {activeKeys.length} {mode === 'all' ? 'Jodi + Pana' : mode === 'jodi' ? 'Jodi' : 'Pana'} Charts — Last {windowDays} Days
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Click any chart to inspect day-by-day results</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead className="bg-slate-950/90 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  {mode === 'all' ? (
                    <tr>
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">Chart (Type)</th>
                      <th className="py-3 px-4">Pass / Fail</th>
                      <th className="py-3 px-3 text-center">Open / Close Hit</th>
                      <th className="py-3 px-3 text-center">Both</th>
                      <th className="py-3 px-3 text-center">Top-2 +Total</th>
                      <th className="py-3 px-3 text-center">ML Play / Pana Ex</th>
                      <th className="py-3 px-4 text-right">Details</th>
                    </tr>
                  ) : mode === 'jodi' ? (
                    <tr>
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">Chart</th>
                      <th className="py-3 px-4">Days Pass / Fail</th>
                      <th className="py-3 px-3 text-center">Open</th>
                      <th className="py-3 px-3 text-center">Close</th>
                      <th className="py-3 px-3 text-center">Both</th>
                      <th className="py-3 px-3 text-center">Top-2 +Total</th>
                      <th className="py-3 px-3 text-center">Top-6 Jodi</th>
                      <th className="py-3 px-3 text-center">ML Play</th>
                      <th className="py-3 px-4 text-right">Details</th>
                    </tr>
                  ) : (
                    <tr>
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">Pana Chart</th>
                      <th className="py-3 px-4">Pana Pass (O/C + OTC)</th>
                      <th className="py-3 px-3 text-center">O/C + OTC Hit</th>
                      <th className="py-3 px-3 text-center">Singles (Info)</th>
                      <th className="py-3 px-3 text-center">Top-2 +Total</th>
                      <th className="py-3 px-3 text-center">Top-2 Bracket</th>
                      <th className="py-3 px-3 text-center">Sangams</th>
                      <th className="py-3 px-4 text-right">Details</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {activeKeys.map((key, idx) => {
                    const ch = charts[key];
                    const disp = getChartDisplayName(key, ch);
                    const s = resultsMap[key]?.summary;

                    if (!s) {
                      return (
                        <tr key={key} className="bg-slate-950/30">
                          <td className="py-3 px-4 text-slate-500">{idx + 1}</td>
                          <td className="py-3 px-4 font-bold text-slate-300 font-poppins">{disp}</td>
                          <td colSpan={8} className="py-3 px-4 text-slate-500">
                            <span className="inline-flex items-center gap-1.5">
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" /> Scanning last {windowDays} days...
                            </span>
                          </td>
                        </tr>
                      );
                    }

                    if (mode === 'all') {
                      const rowIsPana = resultsMap[key]?.mode === 'pana' || panaKeySet.has(key);
                      const pCount = rowIsPana ? s.panaDayPass : s.dayPass;
                      const fCount = rowIsPana ? s.panaDayFail : s.dayFail;
                      const pPct = rowIsPana ? s.panaDayPct : s.dayPassPct;
                      const bCount = rowIsPana ? s.panaBothPass : s.dayBoth;
                      return (
                        <tr
                          key={key}
                          onClick={() => {
                            setRowFilter('ALL');
                            setViewScope('individual');
                            setSelectedChartKey(key);
                          }}
                          className="cursor-pointer hover:bg-slate-900/80 transition group"
                        >
                          <td className="py-3 px-4 text-slate-500">{idx + 1}</td>
                          <td className="py-3 px-4 font-poppins font-black text-white group-hover:text-emerald-300 transition whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-black border ${
                                rowIsPana
                                  ? 'bg-pink-500/20 border-pink-400/50 text-pink-200'
                                  : 'bg-blue-500/20 border-blue-400/50 text-blue-200'
                              }`}>
                                {rowIsPana ? 'PANA' : 'JODI'}
                              </span>
                              <span>{disp}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 min-w-[180px]">
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <span className={`font-black ${pctTone(pPct, rowIsPana ? 50 : 65, rowIsPana ? 40 : 50)}`}>
                                {pCount}P / {fCount}F ({pPct}%)
                              </span>
                              <span className="text-[9px] text-slate-500">{rowIsPana ? `O/C:${s.ocPanaPass} +OTC:${s.otcRescuePass}` : `D3:${s.dayDirectPass}`}</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-rose-950/80 overflow-hidden">
                              <div className={`h-full rounded-full ${rowIsPana ? 'bg-pink-400' : 'bg-emerald-400'}`} style={{ width: `${pPct}%` }} />
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            {rowIsPana ? (
                              <>
                                <span className="text-emerald-300 font-black">O:{s.openPanaHit}</span>{' '}
                                <span className="text-blue-300 font-black">C:{s.closePanaHit}</span>
                              </>
                            ) : (
                              <>
                                <span className="text-emerald-300 font-black">O:{s.openPass}</span>{' '}
                                <span className="text-blue-300 font-black">C:{s.closePass}</span>
                              </>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center text-amber-300 font-black">{bCount}</td>
                          <td className="py-3 px-3 text-center">
                            <span className="text-amber-300 font-black">{s.totalExactPass}</span>/{s.n}
                            <span className="block text-[9px] text-slate-400">Cut:{s.totalWithCutPass}</span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            {rowIsPana ? (
                              <>
                                <span className="text-pink-300 font-black">Ex:{s.openPanaExact + s.closePanaExact}</span>
                                <span className="block text-[9px] text-slate-400">Fm:{s.openPanaFam + s.closePanaFam}</span>
                              </>
                            ) : s.mlPlayTotal > 0 ? (
                              <>
                                <span className={`font-black ${pctTone(s.mlPlayPct)}`}>{s.mlPlayPass}/{s.mlPlayTotal}</span>
                                <span className="block text-[9px] text-slate-400">PLAY {s.mlPlayPct}%</span>
                              </>
                            ) : (
                              <span className="text-[10px] text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-700 group-hover:border-emerald-400/60 text-emerald-300 text-[10px] font-black transition">
                              View {windowDays}D <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      );
                    }

                    if (mode === 'jodi') {
                      return (
                        <tr
                          key={key}
                          onClick={() => {
                            setRowFilter('ALL');
                            setViewScope('individual');
                            setSelectedChartKey(key);
                          }}
                          className="cursor-pointer hover:bg-slate-900/80 transition group"
                        >
                          <td className="py-3 px-4 text-slate-500">{idx + 1}</td>
                          <td className="py-3 px-4 font-poppins font-black text-white group-hover:text-emerald-300 transition whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span>{disp}</span>
                              {lastEditedCell?.chartKey === key && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[9px] font-mono font-black">
                                  EDITED
                                </span>
                              )}
                            </div>
                            {s.latestRow && (
                              <span className="block text-[9px] font-mono font-normal text-slate-400 mt-0.5">
                                {s.latestRow.isOpenOnly ? 'Live Open' : 'Latest'}: Wk #{s.latestRow.rowNum} {s.latestRow.dayLabel} ({s.latestRow.actualJodi})
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 min-w-[180px]">
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <span className={`font-black ${pctTone(s.dayPassPct)}`}>
                                {s.dayPass}P / {s.dayFail}F ({s.dayPassPct}%)
                              </span>
                              <span className="text-[9px] text-slate-500">D3:{s.dayDirectPass}</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-rose-950/80 overflow-hidden">
                              <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${s.dayPassPct}%` }} />
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center text-emerald-300">
                            <span className="font-black">{s.openPass}</span>/{s.n}
                            <span className="block text-[9px] text-slate-500">{s.openDirect}D+{s.openCut}C</span>
                          </td>
                          <td className="py-3 px-3 text-center text-blue-300">
                            <span className="font-black">{s.closePass}</span>/{s.n}
                            <span className="block text-[9px] text-slate-500">{s.closeDirect}D+{s.closeCut}C</span>
                          </td>
                          <td className="py-3 px-3 text-center text-amber-300 font-black">{s.dayBoth}</td>
                          <td className="py-3 px-3 text-center">
                            <span className="text-amber-300 font-black">{s.totalExactPass}</span>/{s.n}
                            <span className="block text-[9px] text-slate-400">Cut:{s.totalWithCutPass}</span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="text-purple-300 font-black">{s.jodiExactPass}</span>/{s.n}
                            <span className="block text-[9px] text-slate-400">F6:{s.jodiFamPass} R:{s.jodiRevPass}</span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            {s.mlPlayTotal > 0 ? (
                              <>
                                <span className={`font-black ${pctTone(s.mlPlayPct)}`}>{s.mlPlayPass}/{s.mlPlayTotal}</span>
                                <span className="block text-[9px] text-slate-400">{s.mlPlayPct}%</span>
                              </>
                            ) : (
                              <span className="text-[10px] text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-700 group-hover:border-emerald-400/60 text-emerald-300 text-[10px] font-black transition">
                              View {windowDays}D <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr
                        key={key}
                        onClick={() => {
                          setRowFilter('ALL');
                          setViewScope('individual');
                          setSelectedChartKey(key);
                        }}
                        className="cursor-pointer hover:bg-slate-900/80 transition group"
                      >
                        <td className="py-3 px-4 text-slate-500">{idx + 1}</td>
                        <td className="py-3 px-4 font-poppins font-black text-white group-hover:text-pink-300 transition whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span>{disp}</span>
                            {lastEditedCell?.chartKey === key && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[9px] font-mono font-black">
                                EDITED
                              </span>
                            )}
                          </div>
                          {s.latestRow && (
                            <span className="block text-[9px] font-mono font-normal text-slate-400 mt-0.5">
                              {s.latestRow.isOpenOnly ? 'Live Open' : 'Latest'}: Wk #{s.latestRow.rowNum} {s.latestRow.dayLabel} ({s.latestRow.actualOpenPana}-{s.latestRow.actualJodi}-{s.latestRow.actualClosePana})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 min-w-[195px]">
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className={`font-black ${pctTone(s.panaDayPct, 50, 40)}`}>
                              {s.panaDayPass}P / {s.panaDayFail}F ({s.panaDayPct}%)
                            </span>
                            <span className="text-[9px] text-teal-300/90">O/C:{s.ocPanaPass} +OTC:{s.otcRescuePass}</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-rose-950/80 overflow-hidden">
                            <div className="h-full bg-pink-400 rounded-full" style={{ width: `${s.panaDayPct}%` }} />
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="text-emerald-300 font-black">O:{s.openPanaHit}</span>{' '}
                          <span className="text-blue-300 font-black">C:{s.closePanaHit}</span>{' '}
                          <span className="text-teal-300 font-black">OTC:{s.otcPanaHit}</span>
                          <span className="block text-[9px] text-slate-400">Ex:{s.anyPanaExact} • O/C Ex:{s.openPanaExact + s.closePanaExact}</span>
                        </td>
                        <td className="py-3 px-3 text-center text-slate-400">
                          <span className="font-bold">O:{s.openSinglePass} C:{s.closeSinglePass}</span>
                          <span className="block text-[9px] text-slate-500">{s.singleDayPct}% (info)</span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="text-emerald-300 font-black">{s.totalExactPass}</span>/{s.n}
                          <span className="block text-[9px] text-slate-400">Cut:{s.totalWithCutPass}</span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="text-purple-300 font-black">{s.bracketExactPass}</span>/{s.n}
                          <span className="block text-[9px] text-slate-400">F:{s.bracketFamPass} R:{s.bracketRevPass}</span>
                        </td>
                        <td className="py-3 px-3 text-center text-[10px] text-slate-300">
                          A:{s.hsaHit} B:{s.hsbHit} F:{s.fsHit}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-700 group-hover:border-pink-400/60 text-pink-300 text-[10px] font-black transition">
                            View {windowDays}D <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Overview Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden">
            {activeKeys.map((key) => {
              const ch = charts[key];
              const disp = getChartDisplayName(key, ch);
              const s = resultsMap[key]?.summary;
              if (!s) {
                return (
                  <div key={key} className="glass-panel rounded-2xl border border-slate-800 p-4 space-y-2">
                    <div className="font-black text-white text-sm">{disp}</div>
                    <div className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" /> Scanning {windowDays}D...
                    </div>
                  </div>
                );
              }
              const cardIsPana = mode === 'pana' || (mode === 'all' && (resultsMap[key]?.mode === 'pana' || panaKeySet.has(key)));
              const passPct = cardIsPana ? s.panaDayPct : s.dayPassPct;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setRowFilter('ALL');
                    setViewScope('individual');
                    setSelectedChartKey(key);
                  }}
                  className="text-left glass-panel rounded-2xl border border-slate-800 hover:border-emerald-400/50 p-4 space-y-2.5 transition active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {mode === 'all' && (
                          <span className={`px-1.5 py-0.5 rounded text-[8px] font-mono font-black border ${
                            cardIsPana ? 'bg-pink-500/20 border-pink-400/50 text-pink-200' : 'bg-blue-500/20 border-blue-400/50 text-blue-200'
                          }`}>
                            {cardIsPana ? 'PANA' : 'JODI'}
                          </span>
                        )}
                        <span className="font-black text-white text-sm">{disp}</span>
                        {lastEditedCell?.chartKey === key && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[8px] font-mono font-black">
                            EDITED
                          </span>
                        )}
                      </div>
                      {s.latestRow && (
                        <span className="block text-[9px] font-mono text-slate-400 truncate mt-0.5">
                          {s.latestRow.isOpenOnly ? 'Live Open' : 'Latest'}: Wk #{s.latestRow.rowNum} {s.latestRow.dayLabel} ({cardIsPana ? `${s.latestRow.actualOpenPana}-${s.latestRow.actualJodi}-${s.latestRow.actualClosePana}` : s.latestRow.actualJodi})
                        </span>
                      )}
                    </div>
                    <span className={`font-mono text-xs font-black shrink-0 ${pctTone(passPct, cardIsPana ? 50 : 65, cardIsPana ? 40 : 50)}`}>
                      {cardIsPana ? `${s.panaDayPass}P/${s.panaDayFail}F` : `${s.dayPass}P/${s.dayFail}F`} ({passPct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-rose-950/80 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${cardIsPana ? 'bg-pink-400' : 'bg-emerald-400'}`}
                      style={{ width: `${passPct}%` }}
                    />
                  </div>
                  {!cardIsPana ? (
                    <div className="grid grid-cols-4 gap-1.5 font-mono text-[10px] text-center">
                      <div className="bg-slate-950/70 rounded-lg py-1 border border-slate-800">
                        <span className="text-slate-500 block text-[8px]">OPEN</span>
                        <span className="text-emerald-300 font-black">{s.openPass}</span>
                      </div>
                      <div className="bg-slate-950/70 rounded-lg py-1 border border-slate-800">
                        <span className="text-slate-500 block text-[8px]">CLOSE</span>
                        <span className="text-blue-300 font-black">{s.closePass}</span>
                      </div>
                      <div className="bg-slate-950/70 rounded-lg py-1 border border-slate-800">
                        <span className="text-slate-500 block text-[8px]">ML PLAY</span>
                        <span className="text-amber-300 font-black">{s.mlPlayTotal ? `${s.mlPlayPass}/${s.mlPlayTotal}` : '—'}</span>
                      </div>
                      <div className="bg-slate-950/70 rounded-lg py-1 border border-slate-800">
                        <span className="text-slate-500 block text-[8px]">JODI</span>
                        <span className="text-purple-300 font-black">{s.jodiExactPass}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-1.5 font-mono text-[10px] text-center">
                      <div className="bg-slate-950/70 rounded-lg py-1 border border-slate-800">
                        <span className="text-slate-500 block text-[8px]">O/C +OTC</span>
                        <span className="text-pink-300 font-black">{s.ocPanaPass}/+{s.otcRescuePass}</span>
                      </div>
                      <div className="bg-slate-950/70 rounded-lg py-1 border border-slate-800">
                        <span className="text-slate-500 block text-[8px]">EX/OTC</span>
                        <span className="text-amber-300 font-black">{s.anyPanaExact}/{s.otcPanaHit}</span>
                      </div>
                      <div className="bg-slate-950/70 rounded-lg py-1 border border-slate-800">
                        <span className="text-slate-500 block text-[8px]">+T2</span>
                        <span className="text-blue-300 font-black">{s.totalExactPass}/{s.totalWithCutPass}</span>
                      </div>
                      <div className="bg-slate-950/70 rounded-lg py-1 border border-slate-800">
                        <span className="text-slate-500 block text-[8px]">BR</span>
                        <span className="text-purple-300 font-black">{s.bracketExactPass}</span>
                      </div>
                    </div>
                  )}
                  <div className="text-[10px] font-black text-emerald-300 flex items-center justify-end gap-1">
                    View {windowDays}D Breakdown <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW B: INDIVIDUAL CHART DETAIL */}
      {selectedChartKey && (
        <div className="space-y-4 animate-fadeIn">
          {/* Back & Quick Switcher */}
          <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setViewScope('all');
                  setSelectedChartKey(null);
                  setRowFilter('ALL');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-slate-900 border border-slate-700 text-slate-200 hover:text-white hover:border-emerald-400/60 transition active:scale-95"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> All Charts
              </button>

              <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
                {getChartDisplayName(selectedChartKey, charts[selectedChartKey])} • Last {selectedResult?.summary?.n || windowDays} Days
              </h3>

              <button
                type="button"
                onClick={() => setLatestFirst((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono font-black bg-slate-900 border border-slate-700 text-slate-300 hover:text-white transition active:scale-95"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                {latestFirst ? 'Latest First' : '1 → ' + (selectedResult?.summary?.n || windowDays)}
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {activeKeys.map((k) => {
                const isSel = k === selectedChartKey;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setSelectedChartKey(k);
                      setRowFilter('ALL');
                    }}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide border transition active:scale-95 ${
                      isSel
                        ? mode === 'pana'
                          ? 'bg-gradient-to-r from-purple-600 to-pink-600 border-pink-400/70 text-white'
                          : 'bg-gradient-to-r from-blue-600 to-emerald-600 border-emerald-400/70 text-white'
                        : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
                    }`}
                  >
                    {getChartDisplayName(k, charts[k])}
                  </button>
                );
              })}
            </div>
          </div>

          {!selectedResult ? (
            <div className="glass-panel p-10 rounded-3xl border border-slate-800 text-center space-y-2">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-400 mx-auto" />
              <p className="text-sm font-black text-white">
                Running {windowDays}-day verification for {getChartDisplayName(selectedChartKey, charts[selectedChartKey])}...
              </p>
            </div>
          ) : (
            <>
              {/* Individual KPI Summary Strip */}
              {selectedMode === 'jodi' ? (
                <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5">
                  <KpiCard
                    label="Days Passed"
                    value={`${selectedResult.summary.dayPass}P / ${selectedResult.summary.dayFail}F`}
                    sub={`${selectedResult.summary.dayPassPct}% (D3: ${selectedResult.summary.dayDirectPass})`}
                    accent="border-emerald-500/35"
                    valueClass={pctTone(selectedResult.summary.dayPassPct)}
                  />
                  <KpiCard
                    label="Open (2-Fam)"
                    value={`${selectedResult.summary.openPass}/${selectedResult.summary.n}`}
                    sub={`${selectedResult.summary.openPct}% • ${selectedResult.summary.openDirect}D + ${selectedResult.summary.openCut}C`}
                    accent="border-emerald-500/25"
                    valueClass="text-emerald-300"
                  />
                  <KpiCard
                    label="Close (2-Fam)"
                    value={`${selectedResult.summary.closePass}/${selectedResult.summary.n}`}
                    sub={`${selectedResult.summary.closePct}% • ${selectedResult.summary.closeDirect}D + ${selectedResult.summary.closeCut}C`}
                    accent="border-blue-500/30"
                    valueClass="text-blue-300"
                  />
                  <KpiCard
                    label="Both Passed"
                    value={`${selectedResult.summary.dayBoth}`}
                    sub={`Open & Close hit together`}
                    accent="border-sky-500/30"
                    valueClass="text-sky-300"
                  />
                  <KpiCard
                    label="Top-2 +Total"
                    value={`${selectedResult.summary.totalExactPass}/${selectedResult.summary.n}`}
                    sub={`Exact ${selectedResult.summary.totalExactPct}% • w/Cut: ${selectedResult.summary.totalWithCutPass}`}
                    accent="border-amber-500/35"
                    valueClass="text-amber-300"
                  />
                  <KpiCard
                    label="Top-6 Jodis"
                    value={`${selectedResult.summary.jodiExactPass}/${selectedResult.summary.n}`}
                    sub={`#1:${selectedResult.summary.jodiTop1Pass} • F6:${selectedResult.summary.jodiFamPass}${selectedResult.summary.jodiSharpTotal ? ` • 🎯${selectedResult.summary.jodiSharpPass}/${selectedResult.summary.jodiSharpTotal}` : ''}`}
                    accent="border-purple-500/35"
                    valueClass="text-purple-300"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5">
                  <KpiCard
                    label="Pana Pass (O/C+OTC)"
                    value={`${selectedResult.summary.panaDayPass}P / ${selectedResult.summary.panaDayFail}F`}
                    sub={`${selectedResult.summary.panaDayPct}% • O/C:${selectedResult.summary.ocPanaPass} + OTC:${selectedResult.summary.otcRescuePass}`}
                    accent="border-pink-500/40"
                    valueClass={pctTone(selectedResult.summary.panaDayPct, 50, 40)}
                  />
                  <KpiCard
                    label="O / C Pana Hit"
                    value={`${selectedResult.summary.openPanaHit} / ${selectedResult.summary.closePanaHit}`}
                    sub={`Ex O:${selectedResult.summary.openPanaExact} C:${selectedResult.summary.closePanaExact} • Both:${selectedResult.summary.panaBothPass}`}
                    accent="border-amber-500/35"
                    valueClass="text-amber-300"
                  />
                  <KpiCard
                    label="Fresh OTC Backup (3)"
                    value={`${selectedResult.summary.otcPanaHit}/${selectedResult.summary.n}`}
                    sub={`Saves:+${selectedResult.summary.otcRescuePass} • Exact:${selectedResult.summary.otcExactPass} • Fam:${selectedResult.summary.otcFamPass}`}
                    accent="border-teal-500/35"
                    valueClass="text-teal-300"
                  />
                  <KpiCard
                    label="Singles (Info Only)"
                    value={`${selectedResult.summary.openSinglePass} / ${selectedResult.summary.closeSinglePass}`}
                    sub={`${selectedResult.summary.singleDayPct}% day (NOT counted as Pass)`}
                    accent="border-slate-600/50"
                    valueClass="text-slate-300"
                  />
                  <KpiCard
                    label="Top-2 +Total"
                    value={`${selectedResult.summary.totalExactPass}/${selectedResult.summary.n}`}
                    sub={`Exact ${selectedResult.summary.totalExactPct}% • w/Cut: ${selectedResult.summary.totalWithCutPass}`}
                    accent="border-emerald-500/25"
                    valueClass="text-emerald-300"
                  />
                  <KpiCard
                    label="Bracket & Sangam"
                    value={`${selectedResult.summary.bracketExactPass} Br`}
                    sub={`HSA:${selectedResult.summary.hsaHit} HSB:${selectedResult.summary.hsbHit} FS:${selectedResult.summary.fsHit}`}
                    accent="border-purple-500/35"
                    valueClass="text-purple-300"
                  />
                </div>
              )}

              {/* Passed Exact Jodis Strip */}
              {selectedMode === 'jodi' && selectedResult.summary.mlCheckedTotal > 0 && (
                <div className="glass-panel px-4 py-2.5 rounded-2xl border border-emerald-500/30 bg-slate-950/75 flex items-center gap-2 flex-wrap text-[11px] font-mono">
                  <span className="text-emerald-300 font-black uppercase text-[10px]">
                    ML Signal Check:
                  </span>
                  {selectedResult.summary.mlStrongTotal > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-950/70 border border-emerald-400/55 text-emerald-200 font-black">
                      SP {selectedResult.summary.mlStrongPass}/{selectedResult.summary.mlStrongTotal} ({selectedResult.summary.mlStrongPct}%)
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-950/45 border border-emerald-500/35 text-emerald-300 font-bold">
                    PLAY {selectedResult.summary.mlPlayPass}/{selectedResult.summary.mlPlayTotal} ({selectedResult.summary.mlPlayTotal ? `${selectedResult.summary.mlPlayPct}%` : '—'})
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-amber-950/40 border border-amber-500/30 text-amber-200 font-bold">
                    WATCH {selectedResult.summary.mlWatchPass}/{selectedResult.summary.mlWatchTotal} ({selectedResult.summary.mlWatchTotal ? `${selectedResult.summary.mlWatchPct}%` : '—'})
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200 font-bold">
                    SKIP {selectedResult.summary.mlSkipPass}/{selectedResult.summary.mlSkipTotal} ({selectedResult.summary.mlSkipTotal ? `${selectedResult.summary.mlSkipPassPct}%` : '—'} • {selectedResult.summary.mlSkipAvoidedFail} ✓)
                  </span>
                  <span className="text-[9.5px] text-slate-400">
                    (✓ = PLAY passed or SKIP avoided fail · ✕ = miss)
                  </span>
                </div>
              )}

              {selectedMode === 'jodi' && selectedResult.summary.passedJodis.length > 0 && (
                <div className="glass-panel px-4 py-2.5 rounded-2xl border border-purple-500/30 flex items-center gap-2 flex-wrap text-xs font-mono">
                  <span className="text-purple-300 font-black uppercase text-[10px] flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-amber-400" /> Exact Jodis Hit ({selectedResult.summary.passedJodis.length}):
                  </span>
                  {selectedResult.summary.passedJodis.map((j, i) => (
                    <span key={`${j}_${i}`} className="px-2 py-0.5 rounded-lg bg-purple-950/60 border border-purple-400/50 text-purple-200 font-black text-[11px]">
                      {j}
                    </span>
                  ))}
                </div>
              )}

              {/* Check Any Manual Cell (Row & Col) */}
              <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-amber-500/35 bg-slate-950/70 space-y-3">
                <form onSubmit={handleRunCellCheck} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-200">
                      Check Any Manual Cell (Row / Col)
                    </span>
                    {lastEditedCell?.chartKey === selectedChartKey && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[9px] font-mono font-black">
                        LAST EDITED: R{lastEditedCell.rowNum} C{lastEditedCell.colNum}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400">
                      Row
                      <input
                        type="number"
                        min={1}
                        max={selectedChart?.data?.length || 9999}
                        value={cellCheckRow}
                        onChange={(e) => setCellCheckRow(e.target.value)}
                        placeholder="e.g. 452"
                        className="w-20 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-amber-400"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400">
                      Col
                      <select
                        value={cellCheckCol}
                        onChange={(e) => setCellCheckCol(parseInt(e.target.value, 10))}
                        className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-amber-400"
                      >
                        {Array.from({ length: selectedCols }, (_, i) => (
                          <option key={i + 1} value={i + 1}>
                            {i + 1} ({COL_HEADERS[i] || `Col ${i + 1}`})
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="submit"
                      className="px-3 py-1 rounded-lg bg-amber-500/20 border border-amber-400/60 text-amber-200 hover:bg-amber-500/30 text-[11px] font-black uppercase tracking-wide transition active:scale-95"
                    >
                      Check Cell
                    </button>
                  </div>
                </form>

                {cellCheckResult && (
                  cellCheckResult.empty ? (
                    <div className="px-3 py-2 rounded-xl bg-amber-950/35 border border-amber-500/35 text-xs font-mono text-amber-200">
                      {cellCheckResult.reason}
                    </div>
                  ) : (() => {
                    const rec = cellCheckResult.record;
                    const isEditedMatch =
                      lastEditedCell?.chartKey === selectedChartKey &&
                      lastEditedCell.rowNum === rec.rowNum &&
                      lastEditedCell.colNum === rec.colNum;
                    const openStatusVal = selectedMode === 'jodi' ? rec.openStatus : (rec.openPanaExact ? 'EXACT' : rec.openPanaFam ? 'FAM' : 'FAIL');
                    const closeStatusVal = selectedMode === 'jodi'
                      ? rec.closeStatus
                      : (rec.isOpenOnly ? 'PENDING' : (rec.closePanaExact ? 'EXACT' : rec.closePanaFam ? 'FAM' : 'FAIL'));
                    const dayStatusText = rec.isOpenOnly
                      ? (rec.dayResult === 'OPEN_PASS' ? (selectedMode === 'pana' ? '✓ OPEN PANA' : '✓ OPEN PASS') : '✕ OPEN FAIL')
                      : rec.dayResult === 'BOTH'
                      ? (selectedMode === 'pana' ? '✓ BOTH PANA' : '✓ BOTH')
                      : rec.dayResult === 'OTC_PASS'
                      ? '✓ OTC BACKUP'
                      : rec.dayResult === 'PASS'
                      ? (selectedMode === 'pana' ? '✓ O/C PANA' : '✓ PASS')
                      : '✕ FAIL';
                    return (
                      <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[11px] font-mono">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-white">
                              Wk #{rec.rowNum} {rec.dayLabel}
                            </span>
                            <span className="text-slate-300">
                              Actual:{' '}
                              <span className="font-black text-amber-300">
                                {selectedMode === 'pana' ? `${rec.actualOpenPana}-${rec.actualJodi}-${rec.actualClosePana}` : rec.actualJodi}
                              </span>
                            </span>
                            {rec.isOpenOnly && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-200 text-[9px] font-black">
                                LIVE OPEN
                              </span>
                            )}
                            {isEditedMatch && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/60 text-amber-100 text-[9px] font-black">
                                EDITED CELL
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap text-[10px]">
                            <StatusPill
                              status={openStatusVal}
                              text={
                                selectedMode === 'jodi'
                                  ? `O: ${rec.openDirect ? '✓ Dir' : rec.openCut ? '✓ Cut' : '✕'}`
                                  : `O-Pana: ${rec.openPanaExact ? '✓ Exact' : rec.openPanaFam ? '✓ Fam' : '✕'}`
                              }
                            />
                            <StatusPill
                              status={closeStatusVal}
                              text={
                                rec.isOpenOnly
                                  ? 'C: ⏳ Wait Close'
                                  : selectedMode === 'jodi'
                                  ? `C: ${rec.closeDirect ? '✓ Dir' : rec.closeCut ? '✓ Cut' : '✕'}`
                                  : `C-Pana: ${rec.closePanaExact ? '✓ Exact' : rec.closePanaFam ? '✓ Fam' : '✕'}`
                              }
                            />
                            <StatusPill
                              status={rec.totalStatus}
                              text={
                                rec.isOpenOnly
                                  ? `+T2 (${rec.top2Totals.join(',')}): ⏳ Wait`
                                  : `+T2 (${rec.top2Totals.join(',')}): ${rec.totalExactPass ? '✓ Exact' : rec.totalCutPass ? '✓ Cut' : '✕'}`
                              }
                            />
                            {selectedMode === 'jodi' ? (
                              <StatusPill
                                status={rec.jodiStatus}
                                text={
                                  rec.isOpenOnly
                                    ? `Top-6 (${(rec.top6Jodis || rec.top10Jodis || rec.top8Jodis || rec.top3Jodis || []).join(',')}): ⏳ Wait`
                                    : `Top-6 (${(rec.top6Jodis || rec.top10Jodis || rec.top8Jodis || rec.top3Jodis || []).join(',')}): ${rec.jodiExactPass ? '✓ Hit' : rec.jodiRevPass ? '↺ Rev' : rec.jodiFamPass ? 'Fam' : '✕'}`
                                }
                              />
                            ) : (
                              <StatusPill
                                status={rec.bracketStatus}
                                text={
                                  rec.isOpenOnly
                                    ? `Br (${rec.top2Brackets.join(',')}): ⏳ Wait`
                                    : `Br (${rec.top2Brackets.join(',')}): ${rec.bracketExactPass ? '✓ Exact' : rec.bracketRevPass ? '↺ Rev' : rec.bracketFamPass ? 'Fam' : '✕'}`
                                }
                              />
                            )}
                          </div>
                        </div>
                        <div className="shrink-0">
                          <StatusPill status={rec.dayResult} text={dayStatusText} />
                        </div>
                      </div>
                    );
                  })()
                )}
              </div>

              {/* Filter Pills */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {filterPills.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRowFilter(key)}
                      className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider border transition active:scale-95 ${
                        rowFilter === key
                          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                          : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  Showing {filteredRows.length} of {selectedResult.summary.n} days
                  {selectedResult.summary.liveOpenRows > 0 ? ` + ${selectedResult.summary.liveOpenRows} live open` : ''}
                </span>
              </div>

              {/* Day-by-Day Table */}
              <div className="glass-panel rounded-3xl border border-slate-800 overflow-hidden shadow-xl">
                <div className="overflow-x-auto max-h-[65vh]">
                  <table className="w-full text-left font-mono text-[11px] border-collapse">
                    <thead className="sticky top-0 z-10 bg-slate-950 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                      {selectedMode === 'jodi' ? (
                        <tr>
                          <th className="py-2.5 px-3">#</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Week / Day</th>
                          <th className="py-2.5 px-3 text-center">Actual</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Open Top 3 (+Cut)</th>
                          <th className="py-2.5 px-2 text-center">Open</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Close Top 3 (+Cut)</th>
                          <th className="py-2.5 px-2 text-center">Close</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Top-2 +Total</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Top-6 Brackets</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Day Result</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">ML Result</th>
                        </tr>
                      ) : (
                        <tr>
                          <th className="py-2.5 px-3">#</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Week / Day</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Actual Result</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Singles (Info)</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Open / Close Pana (3)</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">OTC Panas (3)</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Top-2 +Total</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Top-2 Bracket</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Pana Result</th>
                        </tr>
                      )}
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="py-8 text-center text-slate-400">
                            No days match this filter.
                          </td>
                        </tr>
                      ) : selectedMode === 'jodi' ? (
                        filteredRows.map((row) => {
                          const isManualRow =
                            lastEditedCell?.chartKey === selectedChartKey &&
                            lastEditedCell.rowNum === row.rowNum &&
                            lastEditedCell.colNum === row.colNum;
                          return (
                          <tr
                            key={`${row.rowNum}_${row.colNum}`}
                            className={`hover:bg-slate-900/75 transition ${
                              isManualRow
                                ? 'ring-1 ring-inset ring-amber-400/50 bg-amber-500/10'
                                : row.dayBoth
                                ? 'bg-emerald-950/15'
                                : !row.dayPass
                                ? 'bg-rose-950/10'
                                : ''
                            }`}
                          >
                            <td className="py-2 px-3 text-slate-500">{row.index}</td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-1">
                                <span className="text-slate-200 font-bold">Wk #{row.rowNum} {row.dayLabel}</span>
                                {isManualRow && (
                                  <span className="px-1 py-0.5 rounded bg-amber-500/25 border border-amber-400/60 text-amber-200 text-[8px] font-black">
                                    MANUAL
                                  </span>
                                )}
                              </div>
                              {row.dateLabel && <span className="block text-[9px] text-slate-500">{row.dateLabel}</span>}
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <span className={`text-sm font-black ${row.isRed ? 'red-pair-text' : 'text-white'}`}>{row.actualJodi}</span>
                              {row.isOpenOnly ? (
                                <span className="block text-[9px] font-black text-sky-300">LIVE OPEN</span>
                              ) : (
                                <span className="block text-[9px] text-slate-400">
                                  {row.actualO}/{row.actualC} • +T {row.actualPlusTotal}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                {row.openDigits.map((d) => (
                                  <span
                                    key={`od_${d}`}
                                    className={`px-1 rounded ${
                                      d === row.actualO
                                        ? 'bg-emerald-500/30 text-emerald-200 font-black ring-1 ring-emerald-400/60'
                                        : 'text-slate-300'
                                    }`}
                                  >
                                    {d}
                                  </span>
                                ))}
                                <span
                                  className={`text-[9px] px-1 rounded ${
                                    row.openCut
                                      ? 'bg-amber-500/30 text-amber-200 font-black ring-1 ring-amber-400/60'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  (+{row.openExtraCut})
                                </span>
                              </span>
                            </td>
                            <td className="py-2 px-2 text-center">
                              <StatusPill
                                status={row.openStatus}
                                text={row.openDirect ? '✓ Dir' : row.openCut ? '✓ Cut' : '✕'}
                              />
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                {row.closeDigits.map((d) => (
                                  <span
                                    key={`cd_${d}`}
                                    className={`px-1 rounded ${
                                      !row.isOpenOnly && d === row.actualC
                                        ? 'bg-blue-500/30 text-blue-200 font-black ring-1 ring-blue-400/60'
                                        : 'text-slate-300'
                                    }`}
                                  >
                                    {d}
                                  </span>
                                ))}
                                <span
                                  className={`text-[9px] px-1 rounded ${
                                    row.closeCut
                                      ? 'bg-amber-500/30 text-amber-200 font-black ring-1 ring-amber-400/60'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  (+{row.closeExtraCut})
                                </span>
                              </span>
                            </td>
                            <td className="py-2 px-2 text-center">
                              <StatusPill
                                status={row.closeStatus}
                                text={row.isOpenOnly ? '⏳ Wait' : row.closeDirect ? '✓ Dir' : row.closeCut ? '✓ Cut' : '✕'}
                              />
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1 mb-0.5">
                                {row.top2Totals.map((t) => (
                                  <span
                                    key={`pt_${t}`}
                                    className={`px-1.5 rounded ${
                                      !row.isOpenOnly && t === row.actualPlusTotal
                                        ? 'bg-emerald-500/30 text-emerald-200 font-black ring-1 ring-emerald-400/60'
                                        : 'bg-slate-900 text-amber-300'
                                    }`}
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                              <div>
                                <StatusPill
                                  status={row.totalStatus}
                                  text={row.isOpenOnly ? '⏳ Wait' : row.totalExactPass ? '✓ Exact' : row.totalCutPass ? '✓ Cut' : '✕'}
                                />
                              </div>
                            </td>
                            <td className="py-2 px-3 text-center">
                              <div className="inline-flex flex-wrap justify-center items-center gap-1 mb-0.5 max-w-[130px]">
                                {(row.top6Jodis || row.top10Jodis || row.top8Jodis || row.top3Jodis || []).map((j) => (
                                  <span
                                    key={`bj_${j}`}
                                    className={`px-1 rounded ${
                                      !row.isOpenOnly && j === row.actualJodi
                                        ? 'bg-purple-500/35 text-purple-100 font-black ring-1 ring-purple-400'
                                        : 'text-slate-300'
                                    }`}
                                  >
                                    {j}
                                  </span>
                                ))}
                              </div>
                              <div className="inline-flex items-center justify-center gap-1">
                                <StatusPill
                                  status={row.jodiStatus}
                                  text={
                                    row.isOpenOnly
                                      ? '⏳ Wait'
                                      : row.jodiTop1Pass
                                      ? '★ #1 Hit'
                                      : row.jodiExactPass
                                      ? '✓ Exact'
                                      : row.jodiRevPass
                                      ? '↺ Rev'
                                      : row.jodiFamPass
                                      ? 'Fam'
                                      : '✕'
                                  }
                                />
                                {row.jodiSharp && (
                                  <span title={`Top-6 O×C Sharp (${row.jodiMassPct}%)`} className="text-[9px] px-1 rounded bg-fuchsia-500/20 border border-fuchsia-400/50 text-fuchsia-200 font-black">
                                    🎯
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-center">
                              <StatusPill
                                status={row.dayResult}
                                text={
                                  row.isOpenOnly
                                    ? row.dayResult === 'OPEN_PASS'
                                      ? '✓ OPEN PASS'
                                      : '✕ OPEN FAIL'
                                    : row.dayBoth
                                    ? '✓ BOTH'
                                    : row.dayPass
                                    ? '✓ PASS'
                                    : '✕ FAIL'
                                }
                              />
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              {row.mlGrade ? (
                                <div
                                  title={`${row.mlLabel} (${row.mlScore}/99) • ${row.mlSummary || ''} • ${row.mlGrade === 'SKIP' ? (row.mlRight ? 'Correctly warned to skip a fail' : 'Passed despite skip warning') : (row.mlRight ? 'Signal passed' : 'Signal missed')}`}
                                  className="inline-flex flex-col items-center gap-0.5"
                                >
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-black tracking-wide ${
                                      row.isOpenOnly
                                        ? 'bg-sky-950/60 border-sky-400/50 text-sky-200'
                                        : row.mlGrade === 'PLAY'
                                        ? row.mlRight
                                          ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200'
                                          : 'bg-rose-500/25 border-rose-400/65 text-rose-200'
                                        : row.mlGrade === 'SKIP'
                                        ? row.mlRight
                                          ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                                          : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                        : row.mlRight
                                        ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-300'
                                        : 'bg-rose-950/55 border-rose-500/45 text-rose-300'
                                    }`}
                                  >
                                    <span>{row.mlStrong ? 'SP' : row.mlGrade}</span>
                                    <span className="text-[11px] font-black">
                                      {row.isOpenOnly ? '⏳' : row.mlRight ? '✓' : '✕'}
                                    </span>
                                  </span>
                                  {row.mlScore !== null && (
                                    <span className="text-[8.5px] text-slate-500">{row.mlScore}/99</span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-600">—</span>
                              )}
                            </td>
                          </tr>
                          );
                        })
                      ) : (
                        filteredRows.map((row) => {
                          const isManualRow =
                            lastEditedCell?.chartKey === selectedChartKey &&
                            lastEditedCell.rowNum === row.rowNum &&
                            lastEditedCell.colNum === row.colNum;
                          return (
                          <tr
                            key={`${row.rowNum}_${row.colNum}`}
                            className={`hover:bg-slate-900/75 transition ${
                              isManualRow
                                ? 'ring-1 ring-inset ring-amber-400/50 bg-amber-500/10'
                                : row.panaBothPass
                                ? 'bg-emerald-950/15'
                                : !row.panaDayPass
                                ? 'bg-rose-950/10'
                                : ''
                            }`}
                          >
                            <td className="py-2 px-3 text-slate-500">{row.index}</td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-1">
                                <span className="text-slate-200 font-bold">Wk #{row.rowNum} {row.dayLabel}</span>
                                {isManualRow && (
                                  <span className="px-1 py-0.5 rounded bg-amber-500/25 border border-amber-400/60 text-amber-200 text-[8px] font-black">
                                    MANUAL
                                  </span>
                                )}
                              </div>
                              {row.dateLabel && <span className="block text-[9px] text-slate-500">{row.dateLabel}</span>}
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <span className="text-emerald-300 font-bold">{row.actualOpenPana}</span>
                              <span className={`mx-1 font-black ${row.isRed ? 'red-pair-text' : 'text-white'}`}>-{row.actualJodi}-</span>
                              <span className="text-blue-300 font-bold">{row.actualClosePana}</span>
                              {row.isOpenOnly ? (
                                <span className="block text-[9px] font-black text-sky-300">LIVE OPEN</span>
                              ) : (
                                <span className="block text-[9px] text-slate-400">+T {row.actualPlusTotal}</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <div className="space-y-0.5">
                                <div>
                                  <span className="text-slate-500 mr-1">O:</span>
                                  {row.openSingles.map((d) => (
                                    <span key={`os_${d}`} className={`px-1 rounded ${d === row.actualO ? 'bg-emerald-500/30 text-emerald-200 font-black' : 'text-slate-300'}`}>{d}</span>
                                  ))}
                                </div>
                                <div>
                                  <span className="text-slate-500 mr-1">C:</span>
                                  {row.closeSingles.map((d) => (
                                    <span key={`cs_${d}`} className={`px-1 rounded ${!row.isOpenOnly && d === row.actualC ? 'bg-blue-500/30 text-blue-200 font-black' : 'text-slate-300'}`}>{d}</span>
                                  ))}
                                </div>
                              </div>
                            </td>
                            <td className="py-2 px-3 text-center">
                              <div className="space-y-1 text-[10px] min-w-[205px]">
                                <div className="flex flex-wrap items-center justify-center gap-0.5">
                                  <span className="text-emerald-400 mr-1 font-bold">O:</span>
                                  {row.top2OpenPanas.map((p) => (
                                    <span key={`op_${p}`} className={`px-1 rounded ${p === row.actualOpenPana ? 'bg-emerald-500/35 text-emerald-100 font-black ring-1 ring-emerald-400' : 'text-slate-300'}`}>{p}</span>
                                  ))}
                                  {row.openPanaExact ? <span className="text-emerald-300 font-black ml-0.5">✓</span> : row.openPanaFam ? <span className="text-sky-300 font-bold ml-0.5">Fam</span> : null}
                                </div>
                                <div className="flex flex-wrap items-center justify-center gap-0.5">
                                  <span className="text-blue-400 mr-1 font-bold">C:</span>
                                  {row.top2ClosePanas.map((p) => (
                                    <span key={`cp_${p}`} className={`px-1 rounded ${!row.isOpenOnly && p === row.actualClosePana ? 'bg-blue-500/35 text-blue-100 font-black ring-1 ring-blue-400' : 'text-slate-300'}`}>{p}</span>
                                  ))}
                                  {!row.isOpenOnly && (row.closePanaExact ? <span className="text-blue-300 font-black ml-0.5">✓</span> : row.closePanaFam ? <span className="text-sky-300 font-bold ml-0.5">Fam</span> : null)}
                                </div>
                              </div>
                            </td>
                            <td className="py-2 px-3 text-center">
                              <div className="flex flex-wrap items-center justify-center gap-1 mb-0.5 min-w-[120px]">
                                {row.top2OtcPanas.map((p) => (
                                  <span
                                    key={`ot_${p}`}
                                    className={`px-1 rounded ${
                                      p === row.actualOpenPana || (!row.isOpenOnly && p === row.actualClosePana)
                                        ? 'bg-amber-500/35 text-amber-100 font-black ring-1 ring-amber-400'
                                        : 'text-amber-300/90'
                                    }`}
                                  >
                                    {p}
                                  </span>
                                ))}
                              </div>
                              <div>
                                <StatusPill
                                  status={row.otcExactPass ? 'EXACT' : row.otcFamPass ? 'FAM' : 'FAIL'}
                                  text={row.otcExactPass ? '✓ Exact' : row.otcFamPass ? 'Fam' : '✕'}
                                />
                              </div>
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1 mb-0.5">
                                {row.top2Totals.map((t) => (
                                  <span
                                    key={`pt_${t}`}
                                    className={`px-1.5 rounded ${
                                      !row.isOpenOnly && t === row.actualPlusTotal
                                        ? 'bg-emerald-500/30 text-emerald-200 font-black ring-1 ring-emerald-400/60'
                                        : 'bg-slate-900 text-amber-300'
                                    }`}
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                              <div>
                                <StatusPill
                                  status={row.totalStatus}
                                  text={row.isOpenOnly ? '⏳ Wait' : row.totalExactPass ? '✓ Exact' : row.totalCutPass ? '✓ Cut' : '✕'}
                                />
                              </div>
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1 mb-0.5">
                                {row.top2Brackets.map((j) => (
                                  <span key={`br_${j}`} className={`px-1 rounded ${!row.isOpenOnly && j === row.actualJodi ? 'bg-purple-500/35 text-purple-100 font-black' : 'text-slate-300'}`}>{j}</span>
                                ))}
                              </div>
                              <div>
                                <StatusPill
                                  status={row.bracketStatus}
                                  text={row.isOpenOnly ? '⏳ Wait' : row.bracketExactPass ? '✓ Exact' : row.bracketRevPass ? '↺ Rev' : row.bracketFamPass ? 'Fam' : '✕'}
                                />
                              </div>
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap space-y-0.5">
                              <div>
                                <StatusPill
                                  status={row.dayResult}
                                  text={
                                    row.isOpenOnly
                                      ? row.dayResult === 'OPEN_PASS'
                                        ? '✓ OPEN PANA'
                                        : '✕ OPEN FAIL'
                                      : row.panaBothPass
                                      ? '✓ BOTH PANA'
                                      : row.ocPanaPass
                                      ? '✓ O/C PANA'
                                      : row.otcRescuePass
                                      ? '✓ OTC BACKUP'
                                      : '✕ FAIL'
                                  }
                                />
                              </div>
                              {!row.isOpenOnly && (row.fsHit || row.hsaHit || row.hsbHit) && (
                                <div className="text-[9px] text-amber-300 font-black">
                                  {row.fsHit ? 'FS HIT!' : row.hsaHit ? 'HSA HIT' : 'HSB HIT'}
                                </div>
                              )}
                            </td>
                          </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
