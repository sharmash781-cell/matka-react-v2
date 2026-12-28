import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useChart, sortChartsByMarketTime, getChartDisplayName } from '../context/ChartContext';
import {
  computePositionStrictJodiPrediction,
  cutDigit,
  isRedJodi
} from '../ai/jodiPositionEngine';
import {
  Sparkles,
  RefreshCw,
  ArrowUpRight,
  ShieldCheck,
  AlertTriangle,
  Eye,
  CheckCircle2,
  XCircle,
  Clock
} from 'lucide-react';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'C8'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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

const getTodayIST = () => {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const colIdx = (ist.getUTCDay() + 6) % 7; // 0=Mon ... 6=Sun
  const iso = ist.toISOString().slice(0, 10);
  const dayNum = String(ist.getUTCDate()).padStart(2, '0');
  const mon = MONTHS_SHORT[ist.getUTCMonth()] || '';
  return {
    colIdx,
    iso,
    dayShort: DAY_NAMES[colIdx] || 'Day',
    label: `${DAY_NAMES[colIdx] || 'Day'} ${dayNum} ${mon}`
  };
};

const isSundayOffMarket = (grid, cols) => {
  if (cols < 7) return true;
  let checked = 0;
  let holidays = 0;
  for (let r = grid.length - 1; r >= 0 && checked < 4; r--) {
    const v = (grid[r]?.[6]?.val || '').toString().trim();
    if (!v) continue;
    checked++;
    if (v === '**' || v === '*' || v === '-') holidays++;
  }
  return checked >= 3 && holidays === checked;
};

const classifyMarketForToday = (grid, cols, updatedAt, today) => {
  let lastR = -1;
  let lastC = -1;
  let lastVal = '';
  for (let r = 0; r < grid.length; r++) {
    if (!Array.isArray(grid[r])) continue;
    for (let c = 0; c < Math.min(cols, grid[r].length); c++) {
      const v = (grid[r][c]?.val || '').toString().trim();
      if (v !== '') {
        lastR = r;
        lastC = c;
        lastVal = v;
      }
    }
  }

  // Market does not play on today's weekday (e.g., 5-day market on Sat/Sun, 6-day or Sun-off market on Sun)
  if (today.colIdx >= cols) {
    return { status: 'OFF_TODAY' };
  }
  if (today.colIdx === 6 && isSundayOffMarket(grid, cols)) {
    return { status: 'OFF_TODAY' };
  }

  if (lastR === -1 || lastC === -1) {
    return { status: 'UPCOMING_TODAY', targetRow: 1, targetCol: 1, lastVal: '', isLiveOpen: false };
  }

  // Check freshness of chart update so a 7+ day stale chart with matching weekday col is never misclassified as today's result
  const updatedMs = updatedAt ? (typeof updatedAt === 'number' ? updatedAt : Date.parse(updatedAt)) : NaN;
  const ageDays = Number.isFinite(updatedMs) ? (Date.now() - updatedMs) / (24 * 3600 * 1000) : 0;
  const isRecentThisWeek = !Number.isFinite(updatedMs) || ageDays < 5;

  // Same weekday column as today
  if (lastC === today.colIdx && isRecentThisWeek) {
    if (/^\d{2}$/.test(lastVal)) {
      return {
        status: 'COMPLETED_TODAY',
        targetRow: lastR + 1,
        targetCol: lastC + 1,
        actualJodi: lastVal,
        lastVal
      };
    }
    if (/^\d$/.test(lastVal)) {
      return {
        status: 'UPCOMING_TODAY',
        targetRow: lastR + 1,
        targetCol: lastC + 1,
        lastVal,
        isLiveOpen: true,
        liveOpenDigit: lastVal
      };
    }
    if (lastVal === '**' || lastVal === '*' || lastVal === '-') {
      return { status: 'OFF_TODAY' };
    }
  }

  // Live open on a non-today col or pending next slot
  if (/^\d$/.test(lastVal)) {
    return {
      status: 'UPCOMING_TODAY',
      targetRow: lastR + 1,
      targetCol: lastC + 1,
      lastVal,
      isLiveOpen: true,
      liveOpenDigit: lastVal
    };
  }

  const nextRow = lastC >= cols - 1 ? lastR + 2 : lastR + 1;
  const nextCol = lastC >= cols - 1 ? 1 : lastC + 2;

  return {
    status: 'UPCOMING_TODAY',
    targetRow: nextRow,
    targetCol: nextCol,
    lastVal,
    isLiveOpen: false
  };
};

const evalSide2Fam = (top3Items = [], actualDigit) => {
  const digits = top3Items.map((x) => x.digit);
  const standalone = top3Items.find((x) => x.pairWith === null || x.pairWith === undefined) || null;
  const extraCut = standalone ? cutDigit(standalone.digit) : null;
  const direct = digits.includes(actualDigit);
  const cut = !direct && extraCut !== null && actualDigit === extraCut;
  return {
    digits,
    extraCut,
    direct,
    cut,
    pass: direct || cut,
    status: direct ? 'DIRECT' : cut ? 'CUT' : 'FAIL'
  };
};

export const BestMarketsPanel = ({ onSelectMarket }) => {
  const { charts = {} } = useChart();
  const [filterGrade, setFilterGrade] = useState('ALL');
  const [upcomingResults, setUpcomingResults] = useState([]);
  const [completedResults, setCompletedResults] = useState([]);
  const [offTodayCount, setOffTodayCount] = useState(0);
  const [todayInfo, setTodayInfo] = useState(() => getTodayIST());
  const [isScanning, setIsScanning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [scanTick, setScanTick] = useState(0);
  const runIdRef = useRef(0);

  const jodiKeys = useMemo(() => {
    const allSorted = sortChartsByMarketTime(Object.keys(charts || {}));
    return allSorted.filter((k) => !isPanaEntry(k, charts[k]) && Array.isArray(charts[k]?.data) && charts[k].data.length > 0);
  }, [charts]);

  useEffect(() => {
    const myRun = ++runIdRef.current;
    const today = getTodayIST();
    setTodayInfo(today);

    if (jodiKeys.length === 0) {
      setUpcomingResults([]);
      setCompletedResults([]);
      setOffTodayCount(0);
      setIsScanning(false);
      return;
    }

    setIsScanning(true);
    setProgress({ done: 0, total: jodiKeys.length });
    const upcoming = [];
    const completed = [];
    let offCount = 0;
    let idx = 0;
    let rafId = null;

    const processChunk = () => {
      if (runIdRef.current !== myRun) return;
      const chunkEnd = Math.min(jodiKeys.length, idx + 4);
      for (; idx < chunkEnd; idx++) {
        const key = jodiKeys[idx];
        const ch = charts[key];
        if (!ch || !Array.isArray(ch.data)) continue;
        const cols = ch.cols || 7;
        const cls = classifyMarketForToday(ch.data, cols, ch.updatedAt, today);
        if (cls.status === 'OFF_TODAY') {
          offCount++;
          continue;
        }
        try {
          const pred = computePositionStrictJodiPrediction({
            grid: ch.data,
            cols,
            chartName: key,
            targetRow: cls.targetRow,
            targetCol: cls.targetCol,
            useLiveOpen: false
          });
          if (!pred || pred.empty || !pred.confidenceInfo) continue;
          const ci = pred.confidenceInfo;

          const baseItem = {
            key,
            displayName: getChartDisplayName(key, ch),
            nextRow: cls.targetRow,
            nextCol: cls.targetCol,
            dayLabel: DAY_NAMES[cls.targetCol - 1] || `C${cls.targetCol}`,
            lastVal: cls.lastVal || '',
            isLiveOpen: Boolean(cls.isLiveOpen),
            liveOpenDigit: cls.liveOpenDigit || null,
            mlGrade: ci.mlGrade,
            mlStrong: ci.mlStrong,
            mlLabel: ci.label,
            mlScore: ci.mlScore,
            mlZ: ci.mlZ,
            mlSummary: ci.mlSummary,
            agreeCount: ci.agreeCount,
            regimeShift: ci.regimeShift,
            regimeStatus: ci.regimeStatus,
            logLossAvg: ci.logLossAvg,
            any2FamPct: ci.any2FamPct,
            maxFailStreak: ci.maxFailStreak,
            dayPct: ci.dayPct,
            openML: ci.openML || null,
            closeML: ci.closeML || null,
            topOpens: (pred.topOpens || []).map((x) => x.digit).join(' '),
            topCloses: (pred.topCloses || []).map((x) => x.digit).join(' '),
            top3Jodis: (pred.top3 || []).map((x) => x.jodi).join(' · ')
          };

          if (cls.status === 'COMPLETED_TODAY') {
            const actualJodi = cls.actualJodi;
            const actualO = parseInt(actualJodi[0], 10);
            const actualC = parseInt(actualJodi[1], 10);
            const openEval = evalSide2Fam(pred.topOpens || [], actualO);
            const closeEval = evalSide2Fam(pred.topCloses || [], actualC);
            const dayPass = openEval.pass || closeEval.pass;
            const dayBoth = openEval.pass && closeEval.pass;
            const dayResult = dayBoth ? 'BOTH' : dayPass ? 'PASS' : 'FAIL';
            const mlRight = ci.mlGrade === 'SKIP' ? !dayPass : dayPass;
            const top3List = (pred.top3 || []).map((x) => x.jodi);
            const jodiExactPass = top3List.includes(actualJodi);
            completed.push({
              ...baseItem,
              actualJodi,
              actualO,
              actualC,
              isRed: isRedJodi(actualJodi),
              openEval,
              closeEval,
              dayPass,
              dayBoth,
              dayResult,
              mlRight,
              jodiExactPass
            });
          } else {
            upcoming.push(baseItem);
          }
        } catch (err) {
          console.error(`BestMarkets scan error for ${key}:`, err);
        }
      }
      setProgress({ done: idx, total: jodiKeys.length });
      if (idx < jodiKeys.length) {
        rafId = requestAnimationFrame(processChunk);
      } else {
        upcoming.sort((a, b) => b.mlZ - a.mlZ);
        completed.sort((a, b) => b.mlZ - a.mlZ);
        setUpcomingResults(upcoming);
        setCompletedResults(completed);
        setOffTodayCount(offCount);
        setIsScanning(false);
      }
    };

    rafId = requestAnimationFrame(processChunk);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [jodiKeys, charts, scanTick]);

  const counts = useMemo(() => {
    let play = 0, watch = 0, skip = 0;
    for (const r of upcomingResults) {
      if (r.mlGrade === 'PLAY') play++;
      else if (r.mlGrade === 'WATCH') watch++;
      else skip++;
    }
    return { play, watch, skip };
  }, [upcomingResults]);

  const completedStats = useMemo(() => {
    const total = completedResults.length;
    let pass = 0, both = 0;
    let playPass = 0, playTotal = 0;
    let strongPass = 0, strongTotal = 0;
    let watchPass = 0, watchTotal = 0;
    let skipPass = 0, skipTotal = 0;
    let mlRight = 0;
    for (const r of completedResults) {
      if (r.dayPass) pass++;
      if (r.dayBoth) both++;
      if (r.mlRight) mlRight++;
      if (r.mlGrade === 'PLAY') {
        playTotal++;
        if (r.dayPass) playPass++;
        if (r.mlStrong) {
          strongTotal++;
          if (r.dayPass) strongPass++;
        }
      } else if (r.mlGrade === 'WATCH') {
        watchTotal++;
        if (r.dayPass) watchPass++;
      } else {
        skipTotal++;
        if (r.dayPass) skipPass++;
      }
    }
    const fail = total - pass;
    const pct = total > 0 ? Math.round((100 * pass) / total) : 0;
    return {
      total,
      pass,
      fail,
      both,
      pct,
      playPass,
      playTotal,
      strongPass,
      strongTotal,
      watchPass,
      watchTotal,
      skipPass,
      skipTotal,
      skipAvoided: skipTotal - skipPass,
      mlRight
    };
  }, [completedResults]);

  const visibleUpcoming = useMemo(() => {
    if (filterGrade === 'ALL') return upcomingResults;
    if (filterGrade === 'RESULTS') return [];
    return upcomingResults.filter((r) => r.mlGrade === filterGrade);
  }, [upcomingResults, filterGrade]);

  const isResultsView = filterGrade === 'RESULTS';

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div className="glass-panel rounded-3xl p-4 sm:p-5 border border-emerald-500/35 bg-gradient-to-br from-slate-950/95 via-slate-900/95 to-emerald-950/35 shadow-2xl space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
                Today&apos;s Best Markets (ML Signal Scanner)
              </h2>
              <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-200 text-[10px] font-mono font-black">
                {todayInfo.label}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Only today&apos;s remaining markets stay in Play/Watch/Skip. Markets already completed today move automatically into <span className="text-sky-300 font-bold">Results</span> (never jumping to tomorrow).
            </p>
          </div>
          <button
            type="button"
            disabled={isScanning}
            onClick={() => setScanTick((t) => t + 1)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-black text-slate-200 hover:border-emerald-400/60 hover:text-white active:scale-95 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin text-emerald-400' : ''}`} />
            {isScanning ? `Scanning ${progress.done}/${progress.total}...` : 'Rescan All'}
          </button>
        </div>

        {/* Summary & Filter Cards (PLAY / WATCH / SKIP / RESULTS) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => setFilterGrade(filterGrade === 'PLAY' ? 'ALL' : 'PLAY')}
            className={`rounded-2xl p-2.5 sm:p-3 border text-left transition active:scale-98 ${
              filterGrade === 'PLAY'
                ? 'bg-emerald-900/50 border-emerald-400 shadow-lg shadow-emerald-950/50'
                : 'bg-emerald-950/35 border-emerald-500/35 hover:border-emerald-400/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> PLAY
              </span>
              <span className="text-[9px] font-mono text-emerald-200/80">68.6% bench</span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono mt-0.5">{counts.play}</div>
          </button>

          <button
            type="button"
            onClick={() => setFilterGrade(filterGrade === 'WATCH' ? 'ALL' : 'WATCH')}
            className={`rounded-2xl p-2.5 sm:p-3 border text-left transition active:scale-98 ${
              filterGrade === 'WATCH'
                ? 'bg-amber-900/45 border-amber-400 shadow-lg shadow-amber-950/50'
                : 'bg-amber-950/30 border-amber-500/35 hover:border-amber-400/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" /> WATCH
              </span>
              <span className="text-[9px] font-mono text-amber-200/80">64.7% bench</span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono mt-0.5">{counts.watch}</div>
          </button>

          <button
            type="button"
            onClick={() => setFilterGrade(filterGrade === 'SKIP' ? 'ALL' : 'SKIP')}
            className={`rounded-2xl p-2.5 sm:p-3 border text-left transition active:scale-98 ${
              filterGrade === 'SKIP'
                ? 'bg-rose-900/45 border-rose-400 shadow-lg shadow-rose-950/50'
                : 'bg-rose-950/30 border-rose-500/35 hover:border-rose-400/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-300 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> SKIP
              </span>
              <span className="text-[9px] font-mono text-rose-200/80">Noisy / Flip</span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono mt-0.5">{counts.skip}</div>
          </button>

          <button
            type="button"
            onClick={() => setFilterGrade(filterGrade === 'RESULTS' ? 'ALL' : 'RESULTS')}
            className={`rounded-2xl p-2.5 sm:p-3 border text-left transition active:scale-98 ${
              filterGrade === 'RESULTS'
                ? 'bg-sky-900/50 border-sky-400 shadow-lg shadow-sky-950/50'
                : 'bg-sky-950/35 border-sky-500/35 hover:border-sky-400/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-sky-300 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> RESULTS
              </span>
              <span className="text-[9px] font-mono text-sky-200/85">
                {completedStats.total > 0 ? `${completedStats.pass}P/${completedStats.fail}F` : 'Done Today'}
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono mt-0.5">{completedStats.total}</div>
          </button>
        </div>

        {/* Filter Bar: All | Play | Watch | Skip | Results */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black">
            {[
              ['ALL', `All (${upcomingResults.length})`],
              ['PLAY', `PLAY (${counts.play})`],
              ['WATCH', `WATCH (${counts.watch})`],
              ['SKIP', `SKIP (${counts.skip})`],
              ['RESULTS', `Results (${completedResults.length})`]
            ].map(([g, label]) => (
              <button
                key={g}
                type="button"
                onClick={() => setFilterGrade(g)}
                className={`px-2.5 py-1 rounded-lg border uppercase transition ${
                  filterGrade === g
                    ? g === 'RESULTS'
                      ? 'bg-sky-500/30 border-sky-400 text-sky-100 shadow'
                      : 'bg-sky-500/25 border-sky-400 text-sky-100'
                    : g === 'RESULTS'
                    ? 'bg-sky-950/40 border-sky-500/40 text-sky-300 hover:text-white'
                    : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {offTodayCount > 0 && (
            <span className="text-[10px] font-mono text-slate-500">
              {offTodayCount} market{offTodayCount > 1 ? 's' : ''} closed today ({todayInfo.dayShort})
            </span>
          )}
        </div>
      </div>

      {/* BODY */}
      {isScanning && upcomingResults.length === 0 && completedResults.length === 0 ? (
        <div className="glass-panel rounded-2xl p-8 text-center border border-slate-800 space-y-2">
          <RefreshCw className="w-7 h-7 text-emerald-400 animate-spin mx-auto" />
          <p className="text-sm font-bold text-slate-200">
            Scanning {progress.done} / {progress.total} markets with ML Quality Classifier...
          </p>
        </div>
      ) : isResultsView ? (
        /* TODAY'S COMPLETED RESULTS VIEW */
        <div className="space-y-3">
          {completedResults.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center border border-slate-800 space-y-2">
              <Clock className="w-7 h-7 text-sky-400 mx-auto" />
              <p className="text-sm font-black text-white">No completed results yet for {todayInfo.label}</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                As each market posts its full 2-digit result today, it will automatically move out of Play/Watch/Skip and appear here with its Pass/Fail &amp; ML check.
              </p>
            </div>
          ) : (
            <>
              {/* Today's Completed Scoreboard Strip */}
              <div className="glass-panel px-4 py-3 rounded-2xl border border-sky-500/35 bg-slate-950/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                    {todayInfo.label} Done ({completedStats.total}):
                  </span>
                  <span className={`px-2 py-0.5 rounded-lg border font-black ${
                    completedStats.pct >= 65
                      ? 'bg-emerald-950/70 border-emerald-400/55 text-emerald-200'
                      : completedStats.pct >= 50
                      ? 'bg-amber-950/60 border-amber-400/50 text-amber-200'
                      : 'bg-rose-950/60 border-rose-400/50 text-rose-200'
                  }`}>
                    {completedStats.pass}P / {completedStats.fail}F ({completedStats.pct}%)
                  </span>
                  {completedStats.playTotal > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 font-bold">
                      PLAY: {completedStats.playPass}/{completedStats.playTotal}
                    </span>
                  )}
                  {completedStats.watchTotal > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-amber-950/45 border border-amber-500/35 text-amber-200 font-bold">
                      WATCH: {completedStats.watchPass}/{completedStats.watchTotal}
                    </span>
                  )}
                  {completedStats.skipTotal > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-rose-950/45 border border-rose-500/35 text-rose-200 font-bold">
                      SKIP: {completedStats.skipPass}/{completedStats.skipTotal} ({completedStats.skipAvoided} avoided ✓)
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-slate-400">
                  ML Accuracy: <strong className="text-white">{completedStats.mlRight}/{completedStats.total}</strong>
                </span>
              </div>

              {/* Completed Market Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {completedResults.map((m, i) => {
                  const mlBadgeLabel = m.mlStrong ? 'STRONG PLAY' : m.mlGrade;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => onSelectMarket && onSelectMarket(m.key)}
                      className={`text-left rounded-2xl p-3.5 border transition active:scale-[0.99] hover:brightness-110 ${
                        m.dayBoth
                          ? 'bg-gradient-to-br from-emerald-950/60 via-slate-950/90 to-slate-900/90 border-emerald-400/55'
                          : m.dayPass
                          ? 'bg-gradient-to-br from-emerald-950/35 via-slate-950/90 to-slate-900/90 border-emerald-500/35'
                          : 'bg-gradient-to-br from-rose-950/35 via-slate-950/90 to-slate-900/90 border-rose-500/35'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                              #{i + 1}
                            </span>
                            <span className="text-sm font-black text-white truncate">{m.displayName}</span>
                            <span className="text-[10px] font-mono text-slate-400">
                              W{m.nextRow}·{m.dayLabel}
                            </span>
                            <span className={`px-2 py-0.5 rounded-lg border text-xs font-mono font-black ${
                              m.isRed
                                ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                                : 'bg-slate-800 border-slate-600 text-white'
                            }`}>
                              {m.actualJodi}
                            </span>
                          </div>
                          <p className="text-[10px] font-mono text-slate-400 mt-1 leading-snug break-words">
                            {m.mlSummary}
                          </p>
                        </div>

                        <div className="flex flex-col items-end shrink-0 gap-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-mono font-black uppercase ${
                              m.dayBoth
                                ? 'bg-emerald-500/25 border-emerald-400/75 text-emerald-100'
                                : m.dayPass
                                ? 'bg-amber-500/20 border-amber-400/65 text-amber-200'
                                : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                            }`}
                          >
                            {m.dayPass ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                            {m.dayBoth ? 'BOTH PASS' : m.dayPass ? 'PASS' : 'FAIL'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-lg border text-[9.5px] font-mono font-black ${
                              m.mlRight
                                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                                : 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                            }`}
                          >
                            {mlBadgeLabel} {m.mlRight ? '✓' : '✕'} • {m.mlScore}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 mt-2.5 pt-2 border-t border-slate-800/80 font-mono text-[10px]">
                        <div className={`rounded-lg px-2 py-1 border ${
                          m.openEval.pass ? 'bg-emerald-950/45 border-emerald-500/40' : 'bg-slate-900/80 border-slate-800/80'
                        }`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[8.5px] text-emerald-400 font-bold uppercase">Open ({m.actualO})</span>
                            <span className={`text-[8px] font-black ${m.openEval.pass ? 'text-emerald-300' : 'text-rose-400'}`}>
                              {m.openEval.direct ? '✓ Dir' : m.openEval.cut ? '✓ Cut' : '✕'}
                            </span>
                          </div>
                          <span className="text-white font-black text-xs block mt-0.5">
                            {m.topOpens}
                            {m.openEval.extraCut !== null && (
                              <span className="text-[9px] text-slate-400 font-normal"> (+{m.openEval.extraCut})</span>
                            )}
                          </span>
                        </div>
                        <div className={`rounded-lg px-2 py-1 border ${
                          m.closeEval.pass ? 'bg-blue-950/45 border-blue-500/40' : 'bg-slate-900/80 border-slate-800/80'
                        }`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[8.5px] text-blue-400 font-bold uppercase">Close ({m.actualC})</span>
                            <span className={`text-[8px] font-black ${m.closeEval.pass ? 'text-emerald-300' : 'text-rose-400'}`}>
                              {m.closeEval.direct ? '✓ Dir' : m.closeEval.cut ? '✓ Cut' : '✕'}
                            </span>
                          </div>
                          <span className="text-white font-black text-xs block mt-0.5">
                            {m.topCloses}
                            {m.closeEval.extraCut !== null && (
                              <span className="text-[9px] text-slate-400 font-normal"> (+{m.closeEval.extraCut})</span>
                            )}
                          </span>
                        </div>
                        <div className={`rounded-lg px-2 py-1 border ${
                          m.jodiExactPass ? 'bg-purple-950/45 border-purple-400/50' : 'bg-slate-900/80 border-slate-800/80'
                        }`}>
                          <span className="block text-[8.5px] text-purple-300 font-bold uppercase">
                            Top-3 Jodi {m.jodiExactPass ? '★ HIT' : ''}
                          </span>
                          <span className="text-slate-200 font-bold text-[10px] block mt-0.5 truncate">
                            {m.top3Jodis}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : visibleUpcoming.length === 0 ? (
        <div className="glass-panel rounded-2xl p-8 text-center border border-slate-800 space-y-2.5">
          <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
          <p className="text-sm font-black text-white">
            {upcomingResults.length === 0
              ? `All markets for ${todayInfo.label} are completed!`
              : `No remaining ${filterGrade} markets left for ${todayInfo.label}.`}
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {upcomingResults.length === 0
              ? 'Next day markets will appear here automatically tomorrow.'
              : 'Completed markets are in Results so tomorrow’s draws never mix into today.'}
          </p>
          {completedResults.length > 0 && (
            <button
              type="button"
              onClick={() => setFilterGrade('RESULTS')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/60 text-sky-200 text-xs font-black hover:bg-sky-500/30 transition active:scale-95"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> View Today&apos;s Results ({completedResults.length})
            </button>
          )}
        </div>
      ) : (
        /* UPCOMING MARKETS FOR TODAY */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleUpcoming.map((m, i) => {
            const isPlay = m.mlGrade === 'PLAY';
            const isSkip = m.mlGrade === 'SKIP';
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => onSelectMarket && onSelectMarket(m.key)}
                className={`text-left rounded-2xl p-3.5 border transition active:scale-[0.99] hover:brightness-110 ${
                  isPlay
                    ? 'bg-gradient-to-br from-emerald-950/55 via-slate-950/90 to-slate-900/90 border-emerald-500/45'
                    : isSkip
                    ? 'bg-slate-950/75 border-rose-500/30 opacity-75 hover:opacity-100'
                    : 'bg-slate-950/85 border-amber-500/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        #{i + 1}
                      </span>
                      <span className="text-sm font-black text-white truncate">{m.displayName}</span>
                      <span className="text-[10px] font-mono text-slate-400">
                        W{m.nextRow}·{m.dayLabel}
                      </span>
                      {m.isLiveOpen && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/60 text-sky-200 text-[9px] font-mono font-black">
                          LIVE OPEN: {m.liveOpenDigit}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] font-mono text-slate-400 mt-1 leading-snug break-words">
                      {m.mlSummary}
                    </p>
                  </div>

                  <div className="flex flex-col items-end shrink-0 gap-1">
                    <span
                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase tracking-wide ${
                        isPlay
                          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                          : isSkip
                          ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                          : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      }`}
                    >
                      {m.mlLabel} • {m.mlScore}
                    </span>
                    <span className="text-[9px] font-mono text-slate-400 flex items-center gap-0.5">
                      Open <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 mt-2.5 pt-2 border-t border-slate-800/80 font-mono text-[10px]">
                  <div className="bg-slate-900/80 rounded-lg px-2 py-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[8.5px] text-emerald-400 font-bold uppercase">Open</span>
                      {m.openML && (
                        <span className={`text-[7.5px] font-black px-1 rounded ${
                          m.openML.grade === 'PLAY' ? 'bg-emerald-500/25 text-emerald-200' : m.openML.grade === 'SKIP' ? 'bg-rose-500/25 text-rose-200' : 'bg-amber-500/20 text-amber-200'
                        }`}>
                          {m.openML.strong ? 'STRONG' : m.openML.grade}
                        </span>
                      )}
                    </div>
                    <span className="text-white font-black text-xs block mt-0.5">{m.topOpens}</span>
                  </div>
                  <div className="bg-slate-900/80 rounded-lg px-2 py-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[8.5px] text-blue-400 font-bold uppercase">Close</span>
                      {m.closeML && (
                        <span className={`text-[7.5px] font-black px-1 rounded ${
                          m.closeML.grade === 'PLAY' ? 'bg-emerald-500/25 text-emerald-200' : m.closeML.grade === 'SKIP' ? 'bg-rose-500/25 text-rose-200' : 'bg-amber-500/20 text-amber-200'
                        }`}>
                          {m.closeML.strong ? 'STRONG' : m.closeML.grade}
                        </span>
                      )}
                    </div>
                    <span className="text-white font-black text-xs block mt-0.5">{m.topCloses}</span>
                  </div>
                  <div className="bg-slate-900/80 rounded-lg px-2 py-1">
                    <span className="block text-[8.5px] text-slate-400 font-bold uppercase">Health</span>
                    <span className="text-slate-200 font-bold text-[10px] block mt-0.5">
                      {m.agreeCount}/8 • LL {m.logLossAvg}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
