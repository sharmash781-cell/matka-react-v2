import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useChart, sortChartsByMarketTime, getChartDisplayName } from '../context/ChartContext';
import { computePositionStrictJodiPrediction } from '../ai/jodiPositionEngine';
import { Sparkles, RefreshCw, ArrowUpRight, ShieldCheck, AlertTriangle, Eye } from 'lucide-react';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'C8'];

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

const getNextTargetCell = (grid, cols) => {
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
  if (lastR === -1 || lastC === -1) return { nextRow: 1, nextCol: 1, lastVal: '' };
  if (/^\d$/.test(lastVal)) return { nextRow: lastR + 1, nextCol: lastC + 1, lastVal };
  if (lastC >= cols - 1) return { nextRow: lastR + 2, nextCol: 1, lastVal };
  return { nextRow: lastR + 1, nextCol: lastC + 2, lastVal };
};

export const BestMarketsPanel = ({ onSelectMarket }) => {
  const { charts = {} } = useChart();
  const [filterGrade, setFilterGrade] = useState('ALL');
  const [results, setResults] = useState([]);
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
    if (jodiKeys.length === 0) {
      setResults([]);
      setIsScanning(false);
      return;
    }
    setIsScanning(true);
    setProgress({ done: 0, total: jodiKeys.length });
    const collected = [];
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
        const { nextRow, nextCol, lastVal } = getNextTargetCell(ch.data, cols);
        try {
          const pred = computePositionStrictJodiPrediction({
            grid: ch.data,
            cols,
            chartName: key,
            targetRow: nextRow,
            targetCol: nextCol,
            useLiveOpen: true
          });
          if (!pred || pred.empty || !pred.confidenceInfo) continue;
          const ci = pred.confidenceInfo;
          collected.push({
            key,
            displayName: getChartDisplayName(key, ch),
            nextRow,
            nextCol,
            dayLabel: DAY_NAMES[nextCol - 1] || `C${nextCol}`,
            lastVal,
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
          });
        } catch (err) {
          console.error(`BestMarkets scan error for ${key}:`, err);
        }
      }
      setProgress({ done: idx, total: jodiKeys.length });
      if (idx < jodiKeys.length) {
        rafId = requestAnimationFrame(processChunk);
      } else {
        collected.sort((a, b) => b.mlZ - a.mlZ);
        setResults(collected);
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
    for (const r of results) {
      if (r.mlGrade === 'PLAY') play++;
      else if (r.mlGrade === 'WATCH') watch++;
      else skip++;
    }
    return { play, watch, skip };
  }, [results]);

  const visible = useMemo(() => {
    if (filterGrade === 'ALL') return results;
    return results.filter((r) => r.mlGrade === filterGrade);
  }, [results, filterGrade]);

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div className="glass-panel rounded-3xl p-4 sm:p-5 border border-emerald-500/35 bg-gradient-to-br from-slate-950/95 via-slate-900/95 to-emerald-950/35 shadow-2xl space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
                Today&apos;s Best Markets (ML Signal Scanner)
              </h2>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Ranked by 5-feature causal ML Quality Score (Model Agreement, Regime Stability, 100d Log-Loss Edge &amp; Sharpness). Tap any market to open full predictions.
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

        {/* Summary & Filter Pills */}
        <div className="grid grid-cols-3 gap-2">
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
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black">
          {['ALL', 'PLAY', 'WATCH', 'SKIP'].map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setFilterGrade(g)}
              className={`px-2.5 py-1 rounded-lg border uppercase transition ${
                filterGrade === g
                  ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                  : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {g === 'ALL' ? `All (${results.length})` : `${g} (${g === 'PLAY' ? counts.play : g === 'WATCH' ? counts.watch : counts.skip})`}
            </button>
          ))}
        </div>
      </div>

      {/* Ranked Market Cards */}
      {isScanning && results.length === 0 ? (
        <div className="glass-panel rounded-2xl p-8 text-center border border-slate-800 space-y-2">
          <RefreshCw className="w-7 h-7 text-emerald-400 animate-spin mx-auto" />
          <p className="text-sm font-bold text-slate-200">
            Scanning {progress.done} / {progress.total} markets with ML Quality Classifier...
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visible.map((m, i) => {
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
