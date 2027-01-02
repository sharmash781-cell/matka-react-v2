import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useChart, sortChartsByMarketTime, getChartDisplayName } from '../context/ChartContext';
import {
  computePositionStrictJodiPrediction,
  getJodiMarketProfile,
  calculatePlusTotal,
  calculateMinusTotal,
  calculateCN,
  calculateCloseCond
} from '../ai/jodiPositionEngine';
import {
  Zap,
  Trophy,
  Brain,
  Sparkles,
  Play,
  Flame,
  Lock,
  Unlock,
  Target,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Loader2,
  CheckCircle2,
  Search,
  Edit3,
  Save,
  X,
  ArrowRight,
  ShieldCheck,
  ClipboardCheck,
  RefreshCw,
  AlertTriangle
} from 'lucide-react';

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];

// App-only display cards (NOT sent to Telegram, NOT affecting main engine predictions)
const DIGIT_SUM_MARKETS = new Set(['SRIDEVI', 'TIME BAZAR', 'SRIDEVI NIGHT']);
const MILAN_DAY_TOTAL_STEP_MARKETS = new Set(['MILAN DAYY', 'MILAN DAY']);
const DOUBLE_TOTAL_STEP_MARKETS = new Set([
  'KALYAN',
  'KALYAN NIGHT',
  'MAIN BAZAR',
  'MAIN BAZAAR',
  'MILAN NIGHTT',
  'MILAN NIGHT'
]);

const findPrevCompletedJodi = (grid, cols, targetRowIdx, targetColIdx) => {
  if (!Array.isArray(grid) || grid.length === 0) return null;
  const safeCols = Math.max(1, Math.min(8, parseInt(cols, 10) || (grid[0]?.length || 7)));
  const maxR = Math.min(grid.length - 1, Math.max(0, targetRowIdx));

  // Walk backwards strictly before (targetRowIdx, targetColIdx), skipping holidays/leaves (**) & blanks
  for (let r = maxR; r >= 0; r--) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const rowMaxC = Math.min(safeCols, row.length) - 1;
    const startC = r === targetRowIdx ? Math.min(targetColIdx - 1, rowMaxC) : rowMaxC;
    for (let c = startC; c >= 0; c--) {
      const v = (row[c]?.val || '').toString().trim();
      if (/^\d{2}$/.test(v)) {
        return { prevVal: v, prevRow: r, prevCol: c };
      }
    }
  }
  return null;
};

const computeDigitSumTop2 = (grid, cols, targetRowIdx, targetColIdx, chartName) => {
  const rawKey = (chartName || '')
    .trim()
    .toUpperCase()
    .replace(/\s*\(PANA\)$/i, '')
    .replace(/\s+(?:PANA|PANEL)$/i, '')
    .trim();
  const normKey = rawKey === 'TIME BAZAAR' ? 'TIME BAZAR' : rawKey;
  if (!DIGIT_SUM_MARKETS.has(normKey)) return null;

  const prev = findPrevCompletedJodi(grid, cols, targetRowIdx, targetColIdx);
  if (!prev) return null;

  const num = parseInt(prev.prevVal, 10);
  const total = (Math.floor(num / 10) + (num % 10)) % 10;
  const added = num + total;
  const doubled = added * 2;
  const digitSum = String(doubled)
    .split('')
    .reduce((sum, ch) => sum + parseInt(ch, 10), 0) % 10;
  const down = (digitSum + 9) % 10;
  const up = (digitSum + 1) % 10;

  return {
    prevVal: prev.prevVal,
    prevRowDisplay: prev.prevRow + 1,
    prevDay: COL_HEADERS[prev.prevCol] || `Col ${prev.prevCol + 1}`,
    total,
    added,
    doubled,
    digitSum,
    digits: [down, up],
    formula: `${prev.prevVal}+${total}=${added} → ${added}×2=${doubled} → sum ${digitSum}`
  };
};

// MILAN DAY app-only card: yesterday's Jodi total T → [+1, +2, -1, -2] (mod 10)
const computeMilanDayTotalStep = (grid, cols, targetRowIdx, targetColIdx, chartName) => {
  const rawKey = (chartName || '')
    .trim()
    .toUpperCase()
    .replace(/\s*\(PANA\)$/i, '')
    .replace(/\s+(?:PANA|PANEL)$/i, '')
    .trim();
  if (!MILAN_DAY_TOTAL_STEP_MARKETS.has(rawKey)) return null;

  const prev = findPrevCompletedJodi(grid, cols, targetRowIdx, targetColIdx);
  if (!prev) return null;

  const num = parseInt(prev.prevVal, 10);
  const total = (Math.floor(num / 10) + (num % 10)) % 10;
  const up1 = (total + 1) % 10;
  const up2 = (total + 2) % 10;
  const down1 = (total + 9) % 10;
  const down2 = (total + 8) % 10;

  return {
    prevVal: prev.prevVal,
    prevRowDisplay: prev.prevRow + 1,
    prevDay: COL_HEADERS[prev.prevCol] || `Col ${prev.prevCol + 1}`,
    total,
    items: [
      { digit: up1, step: '+1' },
      { digit: up2, step: '+2' },
      { digit: down1, step: '-1' },
      { digit: down2, step: '-2' }
    ],
    formula: `${prev.prevVal} → Total ${total} → +1,+2,-1,-2`
  };
};

// KALYAN / KALYAN NIGHT / MAIN BAZAR / MILAN NIGHT app-only card:
// Yesterday's Jodi → Total T → Double D = (T*2)%10 → One Up (D+1), Cut, One Down (D-1), Cut
const computeDoubleTotalStep = (grid, cols, targetRowIdx, targetColIdx, chartName) => {
  const rawKey = (chartName || '')
    .trim()
    .toUpperCase()
    .replace(/\s*\(PANA\)$/i, '')
    .replace(/\s+(?:PANA|PANEL)$/i, '')
    .trim();
  if (!DOUBLE_TOTAL_STEP_MARKETS.has(rawKey)) return null;

  const prev = findPrevCompletedJodi(grid, cols, targetRowIdx, targetColIdx);
  if (!prev) return null;

  const num = parseInt(prev.prevVal, 10);
  const total = (Math.floor(num / 10) + (num % 10)) % 10;
  const doubled = (total * 2) % 10;
  const up = (doubled + 1) % 10;
  const upCut = (up + 5) % 10;
  const down = (doubled + 9) % 10;
  const downCut = (down + 5) % 10;

  return {
    prevVal: prev.prevVal,
    prevRowDisplay: prev.prevRow + 1,
    prevDay: COL_HEADERS[prev.prevCol] || `Col ${prev.prevCol + 1}`,
    total,
    doubled,
    items: [
      { digit: up, step: '+1', isCut: false },
      { digit: upCut, step: 'CUT', isCut: true },
      { digit: down, step: '-1', isCut: false },
      { digit: downCut, step: 'CUT', isCut: true }
    ],
    formula: `${prev.prevVal} → +T ${total} → ×2 = ${doubled} → ${up},${down} + Cut (${upCut},${downCut})`
  };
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

export const JodiPredictor = ({ onOpenTesting } = {}) => {
  const {
    charts = {},
    activeChartName,
    setActiveChartName,
    activeChart,
    saveChart,
    syncLiveChart,
    lastAutoSyncAt,
    customAIPatterns = []
  } = useChart();

  const profile = getJodiMarketProfile(activeChartName);
  const allSortedKeys = sortChartsByMarketTime(Object.keys(charts));
  const jodiChartKeys = allSortedKeys.filter(
    (key) => !isPanaChartEntry(key, charts[key]) || key === activeChartName
  );

  const [targetRow, setTargetRow] = useState(1);
  const [targetCol, setTargetCol] = useState(1);
  const [useLiveOpen, setUseLiveOpen] = useState(true);
  const [predictionResult, setPredictionResult] = useState(null);
  const [selectedJodiFilter, setSelectedJodiFilter] = useState('ALL');
  const [showAudit, setShowAudit] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const scanTimersRef = useRef([]);
  const pendingAutoRunRef = useRef(false);

  const [showLogActual, setShowLogActual] = useState(false);
  const [actualJodiInput, setActualJodiInput] = useState('');
  const [logError, setLogError] = useState('');
  const [logNotice, setLogNotice] = useState('');
  const [isSyncingChart, setIsSyncingChart] = useState(false);

  const handleQuickSync = useCallback(async () => {
    if (!activeChartName || isSyncingChart) return;
    setIsSyncingChart(true);
    try {
      const updated = await syncLiveChart(activeChartName);
      if (updated) {
        setLogNotice(`Synced ${getChartDisplayName(activeChartName, updated)} live!`);
        setTimeout(() => setLogNotice(''), 3500);
      }
    } catch {
      setLogNotice(`Could not reach live feed for ${getChartDisplayName(activeChartName, activeChart)}`);
      setTimeout(() => setLogNotice(''), 3500);
    } finally {
      setIsSyncingChart(false);
    }
  }, [activeChartName, activeChart, isSyncingChart, syncLiveChart]);

  const clearScanTimers = useCallback(() => {
    scanTimersRef.current.forEach((id) => clearTimeout(id));
    scanTimersRef.current = [];
  }, []);

  useEffect(() => () => clearScanTimers(), [clearScanTimers]);

  const pendingLiveOpen = useMemo(() => {
    const rawVal = (activeChart?.data?.[targetRow - 1]?.[targetCol - 1]?.val || '').toString().trim();
    if (/^\d$/.test(rawVal)) {
      return { openDigit: parseInt(rawVal, 10) };
    }
    return null;
  }, [activeChart?.data, targetRow, targetCol]);

  const activeLiveOpen = predictionResult?.detectedLiveOpen || pendingLiveOpen;

  const runForTarget = useCallback((rowNum, colNum, liveOpenFlag) => {
    if (!activeChart || !Array.isArray(activeChart.data)) return;
    const res = computePositionStrictJodiPrediction({
      grid: activeChart.data,
      cols: activeChart.cols || 7,
      chartName: activeChartName,
      targetRow: rowNum,
      targetCol: colNum,
      useLiveOpen: liveOpenFlag,
      customAIPatterns
    });
    setPredictionResult(res);
  }, [activeChart, activeChartName, customAIPatterns]);

  const runWithScan = useCallback((rowNum, colNum, liveOpenFlag) => {
    clearScanTimers();
    setSelectedJodiFilter('ALL');
    setPredictionResult(null);
    setIsScanning(true);
    setScanStep(0);

    const t1 = setTimeout(() => setScanStep(1), 280);
    const t2 = setTimeout(() => setScanStep(2), 560);
    const t3 = setTimeout(() => {
      runForTarget(rowNum, colNum, liveOpenFlag);
      setIsScanning(false);
    }, 840);
    scanTimersRef.current = [t1, t2, t3];
  }, [clearScanTimers, runForTarget]);

  // Auto-sync target cell & clear stale results on ANY chart switch, edit, or deletion
  useEffect(() => {
    if (!activeChart || !Array.isArray(activeChart.data)) return;
    const grid = activeChart.data;
    const cols = activeChart.cols || 7;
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

    let nextRow = 1;
    let nextCol = 1;
    if (lastR !== -1 && lastC !== -1) {
      if (/^\d$/.test(lastVal)) {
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
    if (pendingAutoRunRef.current) {
      pendingAutoRunRef.current = false;
      runWithScan(nextRow, nextCol, true);
    } else {
      clearScanTimers();
      setIsScanning(false);
      setScanStep(0);
      setPredictionResult(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChartName, activeChart?.data, activeChart?.updatedAt]);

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

  const openLogActual = () => {
    if (showLogActual) {
      setShowLogActual(false);
      setLogError('');
      return;
    }
    setActualJodiInput(pendingLiveOpen ? String(pendingLiveOpen.openDigit) : '');
    setLogError('');
    setShowLogActual(true);
  };

  const actualPreview = useMemo(() => {
    const clean = actualJodiInput.trim();
    if (/^\d$/.test(clean)) {
      return { val: clean, open: parseInt(clean, 10), close: null };
    }
    if (/^\d{2}$/.test(clean)) {
      const o = parseInt(clean[0], 10);
      const c = parseInt(clean[1], 10);
      return {
        val: clean,
        open: o,
        close: c,
        plusTotal: calculatePlusTotal(o, c),
        minusTotal: calculateMinusTotal(o, c),
        condPair: `${calculateCN(o, c)}-${calculateCloseCond(o, c)}`
      };
    }
    return null;
  }, [actualJodiInput]);

  const handleSaveActualResult = (e) => {
    e.preventDefault();
    if (!activeChart || !Array.isArray(activeChart.data)) return;
    const clean = actualJodiInput.trim();
    if (!/^\d{1,2}$/.test(clean)) {
      setLogError('Enter 1 digit (Live Open, e.g. 9) or 2-digit Jodi (e.g. 49).');
      return;
    }
    const safeMaxCols = activeChart.cols || 7;
    const rIdx = Math.max(0, targetRow - 1);
    const cIdx = Math.max(0, Math.min(safeMaxCols - 1, targetCol - 1));

    const updatedGrid = activeChart.data.map((row) =>
      Array.isArray(row)
        ? row.map((cell) => (cell && typeof cell === 'object' ? { ...cell } : { val: '' }))
        : Array.from({ length: safeMaxCols }, () => ({ val: '' }))
    );
    while (updatedGrid.length <= rIdx) {
      updatedGrid.push(Array.from({ length: safeMaxCols }, () => ({ val: '' })));
    }
    while (updatedGrid[rIdx].length < safeMaxCols) {
      updatedGrid[rIdx].push({ val: '' });
    }
    updatedGrid[rIdx][cIdx] = { val: clean };

    setLogError('');
    setShowLogActual(false);
    setUseLiveOpen(true);
    pendingAutoRunRef.current = true;
    const dayLbl = COL_HEADERS[cIdx] || `Col ${cIdx + 1}`;
    setLogNotice(
      clean.length === 2
        ? `Saved Week #${rIdx + 1} ${dayLbl} (${clean}) → Re-calibrating & Scanning Next Day...`
        : `Saved Week #${rIdx + 1} ${dayLbl} Live Open (${clean}) — Original Close preserved`
    );
    setTimeout(() => setLogNotice(''), 4500);

    saveChart(
      activeChartName,
      updatedGrid.length,
      safeMaxCols,
      updatedGrid,
      'jodi',
      Array.isArray(activeChart.dates) ? [...activeChart.dates] : []
    );
  };

  const handleCopyPredictions = async () => {
    const r = predictionResult;
    if (!r || r.empty || !r.top1) return;
    const lines = [
      `${r.profile.title.toUpperCase()}`,
      `Week #${r.targetRowDisplay} • ${r.colHeaderDisplay}`,
      '',
      `TOP #1 JODI: ${r.top1.jodi} (O:${r.top1.open} C:${r.top1.close} | +T:${r.top1.plusTotal} -T:${r.top1.minusTotal} CN:${r.top1.condPair})`,
      `TOP 6 JODIS${r.jodiSharpInfo?.isSharp ? ` [JODI SHARP ${r.jodiSharpInfo.massPct}%]` : ''}: ${(r.top6 || (r.top10 || r.top8 || r.top5 || r.top3 || []).slice(0, 6)).map((x) => x.jodi).join(', ')}`,
      `OPEN (TOP 3 • 2 Mains + 1 Cut): ${r.topOpens.map((x) => x.role === 'CUT' ? `${x.digit}[cut ${x.pairWith}]` : x.digit).join(', ')}`,
      `CLOSE (TOP 3 • 2 Mains + 1 Cut): ${r.topCloses.map((x) => x.role === 'CUT' ? `${x.digit}[cut ${x.pairWith}]` : x.digit).join(', ')}`,
      `TOP TOTALS (+T): ${(r.topPlusTotals || []).slice(0, 2).map((x) => x.digit).join(', ')}`,
      `CONDITION (CN-C): ${(r.topConditionPairs || []).slice(0, 2).map((x) => `${x.condPair} (${x.jodis.join('/')})`).join(', ')}`,
      `PLUS TOTAL (+T): ${(r.topPlusTotals || []).slice(0, 2).map((x) => x.digit).join(', ')} | MINUS TOTAL (-T): ${(r.topMinusTotals || []).slice(0, 2).map((x) => x.digit).join(', ')}`
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (e) { }
  };

  const top1 = predictionResult?.top1 || null;
  const maxCols = activeChart?.cols || 7;
  const colLabel = COL_HEADERS[Math.max(0, Math.min(COL_HEADERS.length - 1, (parseInt(targetCol, 10) || 1) - 1))];
  const audit = predictionResult?.recentAudit || null;
  const directAnyPass = audit?.anyDirect || 0;
  const directAnyFail = Math.max(0, (audit?.n || 0) - directAnyPass);
  const directAnyPct = audit?.n ? Math.round((100 * directAnyPass) / audit.n) : 0;

  const digitSumInfo = useMemo(() => {
    if (!predictionResult || predictionResult.empty || !activeChart?.data) return null;
    const tRowIdx = (predictionResult.targetRowDisplay || parseInt(targetRow, 10) || 1) - 1;
    const tColIdx = (predictionResult.targetColDisplay || parseInt(targetCol, 10) || 1) - 1;
    return computeDigitSumTop2(activeChart.data, maxCols, tRowIdx, tColIdx, activeChartName);
  }, [predictionResult, activeChart?.data, maxCols, targetRow, targetCol, activeChartName]);

  const milanTotalStepInfo = useMemo(() => {
    if (!predictionResult || predictionResult.empty || !activeChart?.data) return null;
    const tRowIdx = (predictionResult.targetRowDisplay || parseInt(targetRow, 10) || 1) - 1;
    const tColIdx = (predictionResult.targetColDisplay || parseInt(targetCol, 10) || 1) - 1;
    return computeMilanDayTotalStep(activeChart.data, maxCols, tRowIdx, tColIdx, activeChartName);
  }, [predictionResult, activeChart?.data, maxCols, targetRow, targetCol, activeChartName]);

  const doubleTotalStepInfo = useMemo(() => {
    if (!predictionResult || predictionResult.empty || !activeChart?.data) return null;
    const tRowIdx = (predictionResult.targetRowDisplay || parseInt(targetRow, 10) || 1) - 1;
    const tColIdx = (predictionResult.targetColDisplay || parseInt(targetCol, 10) || 1) - 1;
    return computeDoubleTotalStep(activeChart.data, maxCols, tRowIdx, tColIdx, activeChartName);
  }, [predictionResult, activeChart?.data, maxCols, targetRow, targetCol, activeChartName]);

  const staleStatus = useMemo(() => {
    if (!activeChart?.data?.length) return { isBehind: false, istDayLabel: '' };
    const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
    const istDayIdx = (istNow.getUTCDay() + 6) % 7; // 0=Mon..6=Sun
    const istDayLabel = COL_HEADERS[istDayIdx] || 'Today';
    const updatedMs = new Date(activeChart?.updatedAt || lastAutoSyncAt || 0).getTime();
    const hoursOld = updatedMs > 0 ? (Date.now() - updatedMs) / 3600000 : 999;
    const targetColIdx = Math.max(0, Math.min(6, (parseInt(targetCol, 10) || 1) - 1));
    const isBehind = (hoursOld > 18 && istDayIdx <= 5 && targetColIdx < istDayIdx) || hoursOld > 36;
    return { isBehind, istDayLabel, hoursOld };
  }, [activeChart?.data?.length, activeChart?.updatedAt, lastAutoSyncAt, targetCol]);

  return (
    <div className="space-y-4 max-w-6xl mx-auto pb-8 font-poppins">
      {/* HEADER CONTROL PANEL */}
      <div className="glass-panel p-4 sm:p-6 rounded-3xl border border-blue-500/35 bg-gradient-to-br from-slate-900 via-slate-900/95 to-indigo-950/35 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-blue-500/25 to-pink-500/25 border border-blue-400/40 rounded-2xl text-blue-300 shadow-lg">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-2xl font-black text-white tracking-wide uppercase leading-tight">
                {profile.title}
              </h2>
              <p className="text-[11px] text-emerald-300/90 font-bold tracking-wide mt-0.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                {profile.badge} • Strict Open / Close Separation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {activeLiveOpen && (
              <span
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black border ${
                  predictionResult?.detectedLiveOpen && typeof predictionResult.liveOpenHit === 'boolean'
                    ? predictionResult.liveOpenHit
                      ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                      : 'bg-rose-500/20 border-rose-400/70 text-rose-200'
                    : 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {predictionResult?.detectedLiveOpen && typeof predictionResult.liveOpenHit === 'boolean'
                    ? `Live Open: ${activeLiveOpen.openDigit} • ${predictionResult.liveOpenHit ? 'PASS' : 'FAIL'}`
                    : `Live Open: ${activeLiveOpen.openDigit}`}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={handleQuickSync}
              disabled={isSyncingChart}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black border transition active:scale-95 bg-slate-900 border-sky-500/45 text-sky-300 hover:bg-sky-500/15 hover:text-sky-200 disabled:opacity-60"
              title="Sync live result for this chart"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingChart ? 'animate-spin' : ''}`} />
              <span>{isSyncingChart ? 'Syncing...' : 'Sync Live'}</span>
            </button>
            <button
              type="button"
              onClick={openLogActual}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black border transition active:scale-95 ${
                showLogActual
                  ? 'bg-amber-500/25 border-amber-400/80 text-amber-200'
                  : 'bg-slate-900 border-amber-500/40 text-amber-300 hover:bg-amber-500/15 hover:text-amber-200'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Log Actual Result</span>
            </button>
            {onOpenTesting && (
              <button
                type="button"
                onClick={onOpenTesting}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black border transition active:scale-95 bg-slate-900 border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/15 hover:text-emerald-200"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Testing Results</span>
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 px-3 py-1.5 rounded-full text-[11px] font-mono text-blue-200">
              <Brain className="w-3.5 h-3.5 text-blue-400" />
              {predictionResult?.cellCountScanned || 0} draws • {predictionResult?.executionTime || '0.00'}ms
            </span>
          </div>
        </div>

        {/* Save & Correction Notice */}
        {logNotice && (
          <div className="flex items-center gap-2 bg-emerald-950/60 border border-emerald-500/50 text-emerald-200 px-3.5 py-2 rounded-xl text-[11px] font-mono font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{logNotice}</span>
          </div>
        )}

        {/* Stale-Chart Warning Badge */}
        {staleStatus.isBehind && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-950/55 border border-amber-500/55 text-amber-200 px-3.5 py-2 rounded-xl text-[11px] font-mono">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Chart may be behind (Target: <strong>{colLabel}</strong>, Today IST: <strong>{staleStatus.istDayLabel}</strong>) — sync before predicting
              </span>
            </div>
            <button
              type="button"
              onClick={handleQuickSync}
              disabled={isSyncingChart}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/60 text-amber-100 font-black hover:bg-amber-500/30 transition active:scale-95 disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncingChart ? 'animate-spin' : ''}`} />
              <span>{isSyncingChart ? 'Syncing...' : 'Sync Live Now'}</span>
            </button>
          </div>
        )}

        {/* Inline Log Actual Result / Next-Day Auto-Correction Drawer */}
        {showLogActual && (
          <form
            onSubmit={handleSaveActualResult}
            className="bg-slate-950/85 border border-amber-500/45 rounded-2xl p-3.5 sm:p-4 space-y-3 animate-fadeIn"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Edit3 className="w-3.5 h-3.5" /> Log Actual Result • Week #{targetRow}, {colLabel}
                </h3>
                <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                  Enter 1 digit for Live Open scan, or 2-digit Jodi to correct &amp; re-calibrate the Hedge for Next Day.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setShowLogActual(false); setLogError(''); }}
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white transition"
                aria-label="Close actual result form"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-emerald-400 mb-1">
                  Actual Open (1 digit) or Full Jodi (2 digits)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  placeholder="e.g. 9 or 49"
                  value={actualJodiInput}
                  onChange={(e) => { setActualJodiInput(e.target.value.replace(/\D/g, '').slice(0, 2)); setLogError(''); }}
                  className="w-full bg-slate-900 border border-emerald-500/40 text-white rounded-xl px-3 py-2 text-base font-mono font-black outline-none focus:border-emerald-400 text-center tracking-widest"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-slate-950 font-black py-2 px-3 rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-lg transition active:scale-95 h-[42px]"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{actualJodiInput.trim().length === 2 ? 'Save & Predict Next Day' : 'Save & Scan Close'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {actualPreview && (
              <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-1.5 text-slate-300">
                <span className="text-slate-400">Preview:</span>
                <span className="text-emerald-300 font-black">Open {actualPreview.open}</span>
                {actualPreview.close !== null ? (
                  <>
                    <span className="text-blue-300 font-black">Close {actualPreview.close}</span>
                    <span className="text-amber-300 font-bold">+T {actualPreview.plusTotal}</span>
                    <span className="text-rose-300 font-bold">-T {actualPreview.minusTotal}</span>
                    <span className="text-indigo-300 font-bold">CN {actualPreview.condPair}</span>
                  </>
                ) : (
                  <span className="text-slate-400">(Live Open recorded — Close stays unchanged)</span>
                )}
              </div>
            )}

            {logError && <p className="text-[11px] font-mono font-bold text-rose-400">{logError}</p>}
          </form>
        )}

        {/* Quick-Switch Pills for Jodi Charts */}
        {jodiChartKeys.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-0.5">
              Jodi Charts:
            </span>
            {jodiChartKeys.map((key) => {
              const isSelected = key === activeChartName;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => { pendingAutoRunRef.current = false; setActiveChartName(key); }}
                  className={`px-3 py-1 rounded-full text-[11px] font-black tracking-wide uppercase border transition active:scale-95 ${
                    isSelected
                      ? 'bg-gradient-to-r from-blue-600 to-pink-600 border-pink-400/70 text-white shadow-lg'
                      : 'bg-slate-950/80 border-slate-700/80 text-slate-300 hover:border-blue-400/60 hover:text-white'
                  }`}
                >
                  {getChartDisplayName(key, charts[key])}
                </button>
              );
            })}
          </div>
        )}

        {/* 3-Column Target Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              1. Select Jodi Chart
            </label>
            <select
              value={activeChartName}
              onChange={(e) => { pendingAutoRunRef.current = false; setActiveChartName(e.target.value); }}
              className="w-full bg-slate-950 border border-slate-700/90 text-white rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-blue-400"
            >
              {jodiChartKeys.map((key) => (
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
              className="w-full bg-slate-950 border border-slate-700/90 text-white rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold outline-none focus:border-blue-400 text-center"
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
              className="w-full bg-slate-950 border border-slate-700/90 text-white rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold outline-none focus:border-blue-400 text-center"
            />
          </div>
        </div>

        <button
          onClick={handleRunClick}
          disabled={isScanning}
          className={`w-full bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 text-white font-black py-3 rounded-xl shadow-lg shadow-blue-950/60 transition transform flex items-center justify-center gap-2 text-sm uppercase tracking-wider ${
            isScanning ? 'opacity-80 cursor-wait' : 'hover:brightness-110 active:scale-[0.99]'
          }`}
        >
          {isScanning ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> SCANNING POSITION PATTERNS...
            </>
          ) : (
            <>
              <Play className="w-4 h-4 fill-current" /> RUN {profile.marketKey} PREDICTOR
            </>
          )}
        </button>
      </div>

      {/* Live Scanning Progress */}
      {isScanning && (
        <div className="glass-panel p-6 sm:p-8 rounded-3xl border border-blue-500/45 bg-gradient-to-br from-slate-900 via-slate-900/95 to-indigo-950/40 shadow-2xl space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-blue-500/20 border border-blue-400/40 text-blue-300">
                <Search className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
                  Running Anti-Reversal Scan • {profile.marketKey} • Week #{targetRow}, {colLabel}
                </h3>
                <p className="text-[11px] text-slate-400 font-mono">
                  {pendingLiveOpen
                    ? `Live Open ${pendingLiveOpen.openDigit} recorded — keeping original Open & Close predictions unchanged`
                    : 'Calibrating 5 position-strict sub-models (Full, Med150, Short35, DoW, Markov)...'}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-black text-blue-300">
              {scanStep === 0 ? '33%' : scanStep === 1 ? '68%' : '96%'}
            </span>
          </div>

          <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-blue-500 via-purple-500 to-pink-400 transition-all duration-300 ease-out"
              style={{ width: scanStep === 0 ? '33%' : scanStep === 1 ? '68%' : '96%' }}
            />
          </div>

          <div className="space-y-2 pt-1 font-mono text-xs">
            {[
              `Isolating Open vs Close history across ${activeChart?.data?.length || 0} weeks...`,
              profile.marketKey === 'SRIDEVI'
                ? 'Running SRIDEVI 50/50 Blend (Multi-L2 + 5-Model Hedge) + Jodi Engine...'
                : `Running ${profile.marketKey} 50/50 Blend (Multi-L2 + 5-Model Hedge) & 4-Expert Jodi...`,
              'Ranking Top 8 Jodis, +Total/-Total, Open/Close Singles & Condition pairs...'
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
                      ? 'bg-blue-950/45 border-blue-400/50 text-white'
                      : 'bg-slate-950/50 border-slate-800/80 text-slate-500'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : active ? (
                    <Loader2 className="w-4 h-4 text-blue-300 animate-spin shrink-0" />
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

      {/* Ready State */}
      {!isScanning && !predictionResult && (
        <div className="glass-panel p-8 sm:p-10 rounded-3xl border border-dashed border-blue-500/35 bg-slate-900/50 text-center space-y-3">
          <div className="inline-flex items-center gap-2 bg-blue-500/15 border border-blue-400/40 text-blue-200 px-3.5 py-1.5 rounded-full text-xs font-black uppercase tracking-wider">
            <Target className="w-3.5 h-3.5 text-blue-300" />
            Ready to Run • {profile.marketKey} • Week #{targetRow} • {colLabel}
          </div>
          {pendingLiveOpen && (
            <div>
              <span className="inline-flex items-center gap-1.5 bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 px-3.5 py-1 rounded-full text-[11px] font-bold font-mono">
                <Lock className="w-3.5 h-3.5 text-emerald-300" />
                Live Open Recorded: {pendingLiveOpen.openDigit} — Original Open &amp; Close predictions preserved
              </span>
            </div>
          )}
          <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
            Click <strong className="text-white">RUN {profile.marketKey} PREDICTOR</strong> for position-strict Open, Close, Jodi &amp; Condition predictions.
          </p>
        </div>
      )}

      {/* Empty State */}
      {predictionResult?.empty && (
        <div className="glass-panel p-10 rounded-3xl border border-dashed border-slate-700 text-center space-y-2">
          <p className="text-base font-black text-amber-300">
            No Jodi data before Week #{predictionResult.targetRowDisplay}, {predictionResult.colHeaderDisplay}
          </p>
          <p className="text-xs text-slate-400">Add or paste Jodi rows in the Chart tab, or select a later week.</p>
        </div>
      )}

      {/* Results Output */}
      {predictionResult && !predictionResult.empty && top1 && (
        <div className="space-y-4 animate-fadeIn">
          {/* HERO: TOP #1 FORECASTED JODI */}
          <div className="glass-panel p-5 sm:p-6 rounded-3xl border border-pink-500/40 relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900/95 to-purple-950/45 shadow-2xl">
            <div className="absolute top-0 right-0 bg-gradient-to-l from-pink-500 to-blue-600 text-white font-black text-[10px] uppercase tracking-widest px-4 py-1.5 rounded-bl-2xl shadow-lg flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 fill-current text-amber-300" /> TOP #1 FORECASTED JODI
            </div>

            <div className="flex flex-col md:flex-row justify-between items-center gap-5 pt-2 md:pt-0">
              <div className="space-y-2.5 text-center md:text-left">
                <span className="text-[11px] font-extrabold uppercase tracking-widest text-pink-300 flex items-center justify-center md:justify-start gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> {predictionResult.displayName} • Week #{predictionResult.targetRowDisplay}, {predictionResult.colHeaderDisplay}
                </span>

                <div className="flex items-baseline justify-center md:justify-start gap-4 flex-wrap">
                  <h2 className={`text-6xl sm:text-7xl font-black font-mono tracking-wider ${top1.isRed ? 'red-pair-text' : 'text-white'}`}>
                    {top1.jodi}
                  </h2>
                  {top1.isRed && (
                    <span className="bg-rose-950 border border-rose-500/50 text-rose-300 text-xs font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
                      Red Pair
                    </span>
                  )}
                  <span className="bg-emerald-950/70 border border-emerald-500/45 text-emerald-300 text-[10px] font-mono font-black px-2.5 py-1 rounded-full uppercase">
                    Dead {top1.dead} • Rev {top1.reverse}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 text-[11px] text-slate-300 font-mono">
                  <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">Open: <strong className="text-emerald-300">{top1.open}</strong></span>
                  <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">Close: <strong className="text-blue-300">{top1.close}</strong></span>
                  <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">+Total: <strong className="text-amber-300">{top1.plusTotal}</strong></span>
                  <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">-Total: <strong className="text-rose-300">{top1.minusTotal}</strong></span>
                  <span className="bg-indigo-950/70 px-2.5 py-1 rounded-lg border border-indigo-500/45">Cond (CN-C): <strong className="text-indigo-200">{top1.condPair}</strong></span>
                  {predictionResult.confidenceInfo && (
                    <span
                      title={`6.2k-draw unseen test avg: ${predictionResult.confidenceInfo.benchPct} • ${predictionResult.confidenceInfo.mlSummary} • Agree=${predictionResult.confidenceInfo.agreeCount}/8 • Regime=${predictionResult.confidenceInfo.regimeShift} • LL=${predictionResult.confidenceInfo.logLossAvg} (rand 2.3026)`}
                      className={`px-2.5 py-1 rounded-lg border font-black uppercase tracking-wide ${
                        predictionResult.confidenceInfo.mlGrade === 'PLAY'
                          ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200'
                          : predictionResult.confidenceInfo.mlGrade === 'WATCH'
                          ? 'bg-amber-950/75 border-amber-400/55 text-amber-200'
                          : 'bg-rose-950/85 border-rose-400/70 text-rose-200'
                      }`}
                    >
                      ML: {predictionResult.confidenceInfo.label} ({predictionResult.confidenceInfo.mlScore}/99)
                    </span>
                  )}
                  {predictionResult.jodiSharpInfo?.isSharp && (
                    <span
                      title="Top-20% sharpest O×C concentration (historically ~13.8% exact Top-6 pass on Last 50D — 2.3× random!)"
                      className="px-2.5 py-1 rounded-lg border bg-purple-950/85 border-purple-400/75 text-purple-200 font-black uppercase tracking-wide"
                    >
                      🎯 JODI SHARP ({predictionResult.jodiSharpInfo.massPct}%)
                    </span>
                  )}
                  {predictionResult.redRiskInfo?.isTrap && (
                    <span
                      title="2,400-draw backtest: when predicted Red prob >= 20.5%, actual Red Jodi rate jumps from 18.0% to 22.8%"
                      className="px-2.5 py-1 rounded-lg border bg-rose-950/80 border-rose-400/65 text-rose-200 font-black uppercase tracking-wide"
                    >
                      ⚠ {predictionResult.redRiskInfo.label} ({predictionResult.redRiskInfo.probPct}%)
                    </span>
                  )}
                  {predictionResult.cooldownInfo?.isCooldown && (
                    <span
                      title="3+ consecutive recent fails (historically rebounds ~66.7%, watch carefully)"
                      className="px-2.5 py-1 rounded-lg border bg-amber-950/75 border-amber-400/55 text-amber-200 font-black uppercase tracking-wide"
                    >
                      ⚡ {predictionResult.cooldownInfo.label}
                    </span>
                  )}
                </div>
                {predictionResult.confidenceInfo?.mlSummary && (
                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 text-[10px] font-mono text-slate-300">
                    <span className={`px-2 py-0.5 rounded-md border ${
                      predictionResult.confidenceInfo.mlGrade === 'PLAY'
                        ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                        : predictionResult.confidenceInfo.mlGrade === 'SKIP'
                        ? 'bg-rose-950/40 border-rose-500/35 text-rose-300'
                        : 'bg-amber-950/35 border-amber-500/30 text-amber-300'
                    }`}>
                      {predictionResult.confidenceInfo.mlSummary}
                    </span>
                    <span className="text-slate-400">
                      Agree {predictionResult.confidenceInfo.agreeCount}/8 • Regime {predictionResult.confidenceInfo.regimeStatus} ({predictionResult.confidenceInfo.regimeShift})
                    </span>
                  </div>
                )}
              </div>

              <div className="text-center md:text-right bg-slate-950/75 px-6 py-4 rounded-2xl border border-blue-500/30 min-w-[170px]">
                <p className="text-[10px] font-bold uppercase tracking-widest text-blue-300">Direct Probability</p>
                <p className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-pink-300 mt-0.5">
                  {top1.prob}%
                </p>
                <p className="text-[10px] text-slate-400 font-mono mt-1">{predictionResult.cellCountScanned} draws scanned</p>
                <button
                  type="button"
                  onClick={handleCopyPredictions}
                  className={`mt-2.5 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black border transition active:scale-95 ${
                    copied
                      ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                      : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-blue-400/60 hover:text-white'
                  }`}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied!' : 'Copy All'}
                </button>
              </div>
            </div>
          </div>

          {/* 4-CARD CONDITION, PLUS/MINUS TOTAL & POSITION HEALTH STRIP */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Condition (CN-C) */}
            <div className="glass-panel p-3.5 rounded-2xl border border-indigo-500/35 bg-slate-950/60 space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-300">Condition (CN-C)</span>
                <span className="text-[9px] font-mono text-slate-400">Top 2</span>
              </div>
              <div className="space-y-1.5">
                {(predictionResult.topConditionPairs || []).slice(0, 2).map((cp, idx) => (
                  <div
                    key={cp.condPair}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border font-mono ${
                      idx === 0 ? 'bg-indigo-950/55 border-indigo-400/55 text-indigo-100' : 'bg-slate-900/80 border-slate-800 text-slate-200'
                    }`}
                  >
                    <span className="text-sm font-black">{cp.condPair}</span>
                    <span className="text-[10px] text-amber-300 font-bold">{cp.jodis.join('/')}</span>
                    <span className="text-[9px] text-slate-400">{cp.matchPct}%</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Plus Total (+T) */}
            <div className="glass-panel p-3.5 rounded-2xl border border-emerald-500/30 bg-slate-950/60 space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">Plus Total (+T)</span>
                <span className="text-[9px] font-mono text-slate-400">(O+C)%10</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(predictionResult.topPlusTotals || []).slice(0, 2).map((t, idx) => (
                  <div
                    key={`pt_${t.digit}`}
                    className={`rounded-xl py-2 text-center border font-mono ${
                      idx === 0 ? 'bg-emerald-950/55 border-emerald-400/55' : 'bg-slate-900/80 border-slate-800'
                    }`}
                  >
                    <span className="block text-2xl font-black text-emerald-300 leading-none">{t.digit}</span>
                    <span className="block text-[9px] text-slate-400 mt-1">{t.prob}%</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Minus Total (-T) */}
            <div className="glass-panel p-3.5 rounded-2xl border border-rose-500/30 bg-slate-950/60 space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-300">Minus Total (-T)</span>
                <span className="text-[9px] font-mono text-slate-400">Diff</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(predictionResult.topMinusTotals || []).slice(0, 2).map((t, idx) => (
                  <div
                    key={`mt_${t.digit}`}
                    className={`rounded-xl py-2 text-center border font-mono ${
                      idx === 0 ? 'bg-rose-950/55 border-rose-400/55' : 'bg-slate-900/80 border-slate-800'
                    }`}
                  >
                    <span className="block text-2xl font-black text-rose-300 leading-none">{t.digit}</span>
                    <span className="block text-[9px] text-slate-400 mt-1">{t.prob}%</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Position Health (Last 100 Draws) */}
            <div className="glass-panel p-3.5 rounded-2xl border border-sky-500/35 bg-slate-950/60 space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-sky-300">Position Health</span>
                <span className="text-[9px] font-mono text-slate-400">Last {audit?.n || 0}</span>
              </div>
              <div className="space-y-1 font-mono text-[10px]">
                <div className="bg-slate-900/85 border border-slate-800 rounded-lg px-2 py-1 flex items-center justify-between">
                  <span className="text-slate-400">Strict-3:</span>
                  <span className={`font-black ${directAnyPct >= 55 ? 'text-emerald-300' : directAnyPct >= 50 ? 'text-amber-300' : 'text-rose-300'}`}>
                    {directAnyPct}% ({directAnyPass}P/{directAnyFail}F)
                  </span>
                </div>
                <div className="bg-slate-900/85 border border-slate-800 rounded-lg px-2 py-1 flex items-center justify-between gap-1">
                  <span className="text-emerald-300">O→O {audit?.openDirect || 0}/{audit?.openRev || 0}</span>
                  <span className="text-blue-300">C→C {audit?.closeDirect || 0}/{audit?.closeRev || 0}</span>
                </div>
                {predictionResult.confidenceInfo && (
                  <div className="bg-slate-900/85 border border-slate-800 rounded-lg px-2 py-1 flex items-center justify-between gap-1">
                    <span className="text-slate-300">2-Fam <strong className={predictionResult.confidenceInfo.any2FamPct >= 67 ? 'text-emerald-300' : predictionResult.confidenceInfo.any2FamPct >= 64 ? 'text-amber-300' : 'text-rose-300'}>{predictionResult.confidenceInfo.any2FamPct}%</strong></span>
                    <span className="text-slate-400">Agree <strong className={predictionResult.confidenceInfo.agreeCount >= 6 ? 'text-emerald-300' : predictionResult.confidenceInfo.agreeCount <= 3 ? 'text-rose-300' : 'text-amber-300'}>{predictionResult.confidenceInfo.agreeCount}/8</strong></span>
                    <span className="text-slate-400">MaxF <strong className={predictionResult.confidenceInfo.maxFailStreak <= 3 ? 'text-emerald-300' : predictionResult.confidenceInfo.maxFailStreak <= 5 ? 'text-amber-300' : 'text-rose-300'}>{predictionResult.confidenceInfo.maxFailStreak}d</strong></span>
                  </div>
                )}
                <div className="text-[9px] text-slate-400 truncate text-center">
                  {predictionResult.confidenceInfo ? (
                    <>Edge: <strong className={predictionResult.confidenceInfo.signalQuality === 'STRONG' ? 'text-emerald-300' : predictionResult.confidenceInfo.signalQuality === 'MODERATE' ? 'text-amber-300' : 'text-rose-300'}>{predictionResult.confidenceInfo.signalQuality}</strong> (LL {predictionResult.confidenceInfo.logLossAvg})</>
                  ) : (
                    <>Lead: <strong className="text-emerald-300">{predictionResult.hedgeWeights?.topOpenModel}</strong> / <strong className="text-blue-300">{predictionResult.hedgeWeights?.topCloseModel}</strong></>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* OPEN (TOP 3), CLOSE (TOP 3), AND CUT-PAIR OTC POOL */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-panel p-4 rounded-2xl border border-emerald-500/30 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-xs font-black uppercase tracking-wider text-emerald-400">Open (Top 3)</h3>
                <div className="flex items-center gap-1.5">
                  <span className="text-[9px] font-mono text-emerald-300/90">2 Mains + 1 Cut</span>
                  {predictionResult.detectedLiveOpen && typeof predictionResult.liveOpenHit === 'boolean' && (
                    <span
                      className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded-full border ${
                        predictionResult.liveOpenHit
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                          : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                      }`}
                    >
                      Live {predictionResult.detectedLiveOpen.openDigit} • {predictionResult.liveOpenHit ? 'PASS' : 'FAIL'}
                    </span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topOpens.map((item) => (
                  <div
                    key={`o_${item.digit}`}
                    className={`rounded-xl py-2.5 text-center font-mono border ${
                      item.role === 'CUT'
                        ? 'bg-amber-950/35 border-amber-500/40'
                        : 'bg-emerald-950/35 border-emerald-500/30'
                    }`}
                  >
                    <span className={`block text-2xl font-black leading-tight ${item.role === 'CUT' ? 'text-amber-200' : 'text-emerald-300'}`}>{item.digit}</span>
                    <span className="block text-[9px] text-slate-400 mt-0.5">{item.prob}%</span>
                    <span className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[8px] font-black tracking-wide ${
                      item.role === 'CUT'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                        : item.pairWith !== null && item.pairWith !== undefined
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-slate-900 text-slate-400 border border-slate-700'
                    }`}>
                      {item.role === 'CUT'
                        ? `CUT ${item.pairWith}`
                        : item.pairWith !== null && item.pairWith !== undefined
                        ? `PAIR ${item.pairWith}`
                        : 'MAIN'}
                    </span>
                  </div>
                ))}
              </div>
              {predictionResult.confidenceInfo?.openML && (
                <div
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border font-mono text-[10px] ${
                    predictionResult.confidenceInfo.openML.grade === 'PLAY'
                      ? 'bg-emerald-950/60 border-emerald-400/55 text-emerald-200'
                      : predictionResult.confidenceInfo.openML.grade === 'SKIP'
                      ? 'bg-rose-950/60 border-rose-400/55 text-rose-200'
                      : 'bg-amber-950/50 border-amber-400/45 text-amber-200'
                  }`}
                >
                  <span className="font-black uppercase tracking-wide shrink-0">
                    Open: {predictionResult.confidenceInfo.openML.label} ({predictionResult.confidenceInfo.openML.score})
                  </span>
                  <span className="text-[9px] opacity-85 truncate">
                    {predictionResult.confidenceInfo.openML.reason}
                  </span>
                </div>
              )}
              {predictionResult.avoidOpenDigits?.length > 0 && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-xl border border-rose-500/35 bg-rose-950/35 font-mono text-[10px]">
                  <span className="text-rose-300 font-black uppercase tracking-wide">Avoid Open</span>
                  <div className="flex items-center gap-1.5">
                    {predictionResult.avoidOpenDigits.map((a) => (
                      <span key={`avo_${a.digit}`} className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-rose-100 font-black">
                        {a.digit} <span className="text-[8.5px] text-rose-300/80 font-normal">{a.prob}%</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="glass-panel p-4 rounded-2xl border border-blue-500/30 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-blue-400">Close (Top 3)</h3>
                <span className="text-[9px] font-mono text-blue-300/90">2 Mains + 1 Cut</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topCloses.map((item) => (
                  <div
                    key={`c_${item.digit}`}
                    className={`rounded-xl py-2.5 text-center font-mono border ${
                      item.role === 'CUT'
                        ? 'bg-amber-950/35 border-amber-500/40'
                        : 'bg-blue-950/35 border-blue-500/30'
                    }`}
                  >
                    <span className={`block text-2xl font-black leading-tight ${item.role === 'CUT' ? 'text-amber-200' : 'text-blue-300'}`}>{item.digit}</span>
                    <span className="block text-[9px] text-slate-400 mt-0.5">{item.prob}%</span>
                    <span className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[8px] font-black tracking-wide ${
                      item.role === 'CUT'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                        : item.pairWith !== null && item.pairWith !== undefined
                        ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                        : 'bg-slate-900 text-slate-400 border border-slate-700'
                    }`}>
                      {item.role === 'CUT'
                        ? `CUT ${item.pairWith}`
                        : item.pairWith !== null && item.pairWith !== undefined
                        ? `PAIR ${item.pairWith}`
                        : 'MAIN'}
                    </span>
                  </div>
                ))}
              </div>
              {predictionResult.confidenceInfo?.closeML && (
                <div
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border font-mono text-[10px] ${
                    predictionResult.confidenceInfo.closeML.grade === 'PLAY'
                      ? 'bg-emerald-950/60 border-emerald-400/55 text-emerald-200'
                      : predictionResult.confidenceInfo.closeML.grade === 'SKIP'
                      ? 'bg-rose-950/60 border-rose-400/55 text-rose-200'
                      : 'bg-amber-950/50 border-amber-400/45 text-amber-200'
                  }`}
                >
                  <span className="font-black uppercase tracking-wide shrink-0">
                    Close: {predictionResult.confidenceInfo.closeML.label} ({predictionResult.confidenceInfo.closeML.score})
                  </span>
                  <span className="text-[9px] opacity-85 truncate">
                    {predictionResult.confidenceInfo.closeML.reason}
                  </span>
                </div>
              )}
              {predictionResult.avoidCloseDigits?.length > 0 && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-xl border border-rose-500/35 bg-rose-950/35 font-mono text-[10px]">
                  <span className="text-rose-300 font-black uppercase tracking-wide">Avoid Close</span>
                  <div className="flex items-center gap-1.5">
                    {predictionResult.avoidCloseDigits.map((a) => (
                      <span key={`avc_${a.digit}`} className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-rose-100 font-black">
                        {a.digit} <span className="text-[8.5px] text-rose-300/80 font-normal">{a.prob}%</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="glass-panel p-4 rounded-2xl border border-amber-500/30 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">Top Totals (Top 2)</h3>
                  <span className="text-[9px] font-mono text-amber-300/90">(O+C)%10</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(predictionResult.topPlusTotals || []).slice(0, 2).map((item, idx) => (
                    <div
                      key={`tt_${item.digit}`}
                      className={`rounded-xl py-2.5 text-center font-mono border ${
                        idx === 0
                          ? 'bg-amber-900/45 border-amber-400/60 shadow-md shadow-amber-950/40'
                          : 'bg-amber-950/35 border-amber-500/30'
                      }`}
                    >
                      <span className={`block text-2xl font-black leading-tight ${idx === 0 ? 'text-amber-200' : 'text-amber-300'}`}>{item.digit}</span>
                      <span className="block text-[9px] text-slate-400 mt-0.5">{item.prob}%</span>
                      <span className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[8px] font-black tracking-wide ${
                        idx === 0
                          ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                          : 'bg-slate-900/90 text-amber-300/80 border border-amber-500/25'
                      }`}>
                        CUT {(item.digit + 5) % 10}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {digitSumInfo && (
                <div className="glass-panel p-4 rounded-2xl border border-cyan-400/45 bg-slate-950/70 space-y-2.5 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300">Digit-Sum (Top 2)</h3>
                    <span className="text-[9px] font-mono text-cyan-200/85">
                      {digitSumInfo.prevDay}: {digitSumInfo.prevVal}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {digitSumInfo.digits.map((digit) => (
                      <div
                        key={`ds_${digit}`}
                        className="rounded-2xl py-3.5 text-center font-mono border bg-cyan-950/45 border-cyan-400/55 shadow-md shadow-cyan-950/40"
                      >
                        <span className="block text-4xl sm:text-5xl font-black leading-none text-cyan-200">{digit}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[9px] font-mono text-slate-400 text-center">
                    {digitSumInfo.formula}
                  </p>
                </div>
              )}

              {milanTotalStepInfo && (
                <div className="glass-panel p-4 rounded-2xl border border-cyan-400/45 bg-slate-950/70 space-y-2.5 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300">Total ±1/±2 Pattern</h3>
                    <span className="text-[9px] font-mono text-cyan-200/85">
                      {milanTotalStepInfo.prevDay}: {milanTotalStepInfo.prevVal} (+T {milanTotalStepInfo.total})
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {milanTotalStepInfo.items.map((item) => (
                      <div
                        key={`mtstep_${item.step}_${item.digit}`}
                        className="rounded-2xl py-3 text-center font-mono border bg-cyan-950/45 border-cyan-400/55 shadow-md shadow-cyan-950/40"
                      >
                        <span className="block text-3xl sm:text-4xl font-black leading-none text-cyan-200">{item.digit}</span>
                        <span className="block text-[9px] font-bold text-cyan-300/80 mt-1">{item.step}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[9px] font-mono text-slate-400 text-center">
                    {milanTotalStepInfo.formula}
                  </p>
                </div>
              )}

              {doubleTotalStepInfo && (
                <div className="glass-panel p-4 rounded-2xl border border-cyan-400/45 bg-slate-950/70 space-y-2.5 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300">Double-Total ±1 Pattern</h3>
                    <span className="text-[9px] font-mono text-cyan-200/85">
                      {doubleTotalStepInfo.prevDay}: {doubleTotalStepInfo.prevVal} (+T {doubleTotalStepInfo.total} → {doubleTotalStepInfo.doubled})
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {doubleTotalStepInfo.items.map((item) => (
                      <div
                        key={`dtstep_${item.step}_${item.digit}`}
                        className={`rounded-2xl py-3 text-center font-mono border shadow-md ${
                          item.isCut
                            ? 'bg-slate-900/85 border-cyan-500/35 shadow-slate-950/40'
                            : 'bg-cyan-950/55 border-cyan-400/65 shadow-cyan-950/40'
                        }`}
                      >
                        <span className={`block text-3xl sm:text-4xl font-black leading-none ${item.isCut ? 'text-cyan-300/90' : 'text-cyan-100'}`}>
                          {item.digit}
                        </span>
                        <span className={`block text-[9px] font-bold mt-1 ${item.isCut ? 'text-amber-300/80' : 'text-cyan-300'}`}>
                          {item.step}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[9px] font-mono text-slate-400 text-center">
                    {doubleTotalStepInfo.formula}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* TOP 6 HIGH-PROBABILITY JODIS */}
          <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-purple-500/35 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-black uppercase tracking-wider text-purple-300 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-400" /> Top 6 O/C-Linked Jodis
                </h3>
                {predictionResult.jodiSharpInfo && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black border ${
                      predictionResult.jodiSharpInfo.isSharp
                        ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                        : predictionResult.jodiSharpInfo.isFlat
                        ? 'bg-slate-800/90 border-slate-700 text-slate-400'
                        : 'bg-purple-500/15 border-purple-400/45 text-purple-200'
                    }`}
                  >
                    {predictionResult.jodiSharpInfo.isSharp
                      ? `🎯 JODI SHARP • ${predictionResult.jodiSharpInfo.massPct}%`
                      : `${predictionResult.jodiSharpInfo.label} • ${predictionResult.jodiSharpInfo.massPct}%`}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                Top-3 Open × Top-3 Close + Active-Cycle Gap 11–60
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {(predictionResult.top6 || (predictionResult.top10 || predictionResult.top8 || predictionResult.top5 || predictionResult.top3 || []).slice(0, 6)).map((item, idx) => (
                <div
                  key={item.jodi}
                  className={`p-2.5 sm:p-3 rounded-2xl border text-center space-y-1.5 transition ${
                    idx === 0
                      ? 'bg-gradient-to-b from-pink-950/55 to-purple-950/55 border-pink-400/65 shadow-lg'
                      : idx < 3
                      ? 'bg-slate-950/80 border-purple-500/40 hover:border-purple-400/65'
                      : 'bg-slate-950/65 border-slate-800 hover:border-blue-500/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-[9px] font-mono">
                    <span className={`px-2 py-0.5 rounded-full font-black ${idx === 0 ? 'bg-pink-500 text-white' : idx < 3 ? 'bg-purple-500/25 text-purple-200 border border-purple-400/40' : 'bg-slate-800 text-slate-300'}`}>
                      #{idx + 1}
                    </span>
                    <span className="text-purple-300 font-bold">{item.matchPct}%</span>
                  </div>
                  <div className={`text-2xl sm:text-3xl font-black font-mono ${item.isRed ? 'red-pair-text' : 'text-white'}`}>
                    {item.jodi}
                  </div>
                  <div className="text-[9px] font-mono text-slate-400">
                    O:{item.open} C:{item.close} • Dead <span className="text-rose-300">{item.dead}</span>
                  </div>
                  <div className="text-[9px] font-mono text-slate-300 bg-slate-900/90 border border-slate-800 rounded-lg py-0.5">
                    +T {item.plusTotal} • -T {item.minusTotal} • CN <strong className="text-indigo-300">{item.condPair}</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* COLLAPSIBLE ANTI-REVERSAL & MATRIX AUDIT */}
          <div className="glass-panel rounded-3xl border border-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAudit((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-900/60 transition"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <Brain className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                  {predictionResult.displayName} Anti-Reversal Audit
                </span>
                {audit?.n > 0 && (
                  <span className="text-[10px] font-mono bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 px-2 py-0.5 rounded-full">
                    Last {audit.n}: Any3 {directAnyPct}% • J6: {audit.top6JodiPass ?? audit.top8JodiPass ?? audit.top3JodiPass ?? 0}/{audit.n} • O→O {audit.openDirect}v{audit.openRev} • C→C {audit.closeDirect}v{audit.closeRev}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1">
                {showAudit ? 'Hide' : 'Show'} {showAudit ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </button>

            {showAudit && (
              <div className="px-5 pb-5 space-y-3 border-t border-slate-800/80 pt-3">
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                  {['ALL', ...(predictionResult.top6 || (predictionResult.top10 || predictionResult.top8 || predictionResult.top5 || predictionResult.top3 || []).slice(0, 6)).map((x) => x.jodi)].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setSelectedJodiFilter(f)}
                      className={`px-2.5 py-1 rounded-lg border font-bold transition ${
                        selectedJodiFilter === f
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {f === 'ALL' ? 'ALL' : `#${(predictionResult.top6 || (predictionResult.top10 || predictionResult.top8 || predictionResult.top5 || predictionResult.top3 || []).slice(0, 6)).findIndex((x) => x.jodi === f) + 1} (${f})`}
                    </button>
                  ))}
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 max-h-72 overflow-y-auto font-mono text-[11px]">
                  <div className="bg-slate-900/90 border border-blue-500/30 rounded-xl p-2.5 space-y-0.5 text-blue-200">
                    {predictionResult.auditNotes.map((note, idx) => (
                      <p key={idx}>• {note}</p>
                    ))}
                  </div>

                  {(predictionResult.top6 || (predictionResult.top10 || predictionResult.top8 || predictionResult.top5 || predictionResult.top3 || []).slice(0, 6))
                    .filter((item) => selectedJodiFilter === 'ALL' || selectedJodiFilter === item.jodi)
                    .map((item, idx) => (
                      <div key={`audit_${item.jodi}`} className="border-l-2 border-purple-400/60 pl-2.5 space-y-0.5">
                        <div className="text-pink-300 font-bold">
                          #{idx + 1} Jodi {item.jodi} (O:{item.open} C:{item.close}, +T {item.plusTotal}, -T {item.minusTotal}, CN {item.condPair}) — {item.prob}%
                        </div>
                        {(predictionResult.candidateLogs[item.jodi] || []).map((log, li) => (
                          <div key={li} className="text-slate-300 text-[10px]">
                            {log.pts >= 0 ? `+ ${log.pts}` : `${log.pts}`} pts: {log.label}
                          </div>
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
