import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useChart, sortChartsByMarketTime, getChartDisplayName } from '../context/ChartContext';
import {
  computePanaPrediction,
  getPanaMarketProfile,
  getPanaTotal,
  normalizeMatkaPana,
  isValidPana,
  calculatePlusTotal,
  calculateMinusTotal,
  calculateCN,
  calculateCloseCond
} from '../ai/panaPredictorEngine';
import { Zap, Trophy, Brain, Sparkles, Play, Flame, Lock, Unlock, Layers, Target, ChevronDown, ChevronUp, Copy, Check, Loader2, CheckCircle2, Search, Edit3, Save, X, ArrowRight, ClipboardCheck } from 'lucide-react';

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

export const PanaPredictor = ({ onOpenTesting } = {}) => {
  const { charts = {}, activeChartName, setActiveChartName, activeChart, saveChart } = useChart();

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
  const [guessSide, setGuessSide] = useState('open');
  const [selectedGuessDigit, setSelectedGuessDigit] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const scanTimersRef = useRef([]);
  const pendingAutoRunRef = useRef(false);
  const [showLogActual, setShowLogActual] = useState(false);
  const [actualOpenInput, setActualOpenInput] = useState('');
  const [actualCloseInput, setActualCloseInput] = useState('');
  const [logError, setLogError] = useState('');
  const [logNotice, setLogNotice] = useState('');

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
      `TOP 3 OTC PANAS: ${r.top4OTCPanas.slice(0, 3).map((x) => `${x.pana}${x.type === 'DP' ? '(DP)' : ''}`).join(', ')}`,
      `OPEN PANAS (3): ${r.topOpenPanas.slice(0, 3).map((x) => `${x.pana}${x.type === 'DP' ? '(DP)' : ''}`).join(', ')}`,
      `CLOSE PANAS (3): ${r.topClosePanas.slice(0, 3).map((x) => `${x.pana}${x.type === 'DP' ? '(DP)' : ''}`).join(', ')}`,
      `BRACKETS: ${r.topBrackets.slice(0, 2).map((x) => x.jodi).join(', ')}`,
      `CONDITION (CN-CLOSE): ${(r.topConditionPairs || []).slice(0, 2).map((x) => `${x.condPair} (${x.jodis.join('/')})`).join(', ')}`,
      `PLUS TOTAL (+T): ${(r.topPlusTotals || []).slice(0, 2).map((x) => x.digit).join(', ')} | MINUS TOTAL (-T): ${(r.topMinusTotals || []).slice(0, 2).map((x) => x.digit).join(', ')}`,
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
    setSelectedGuessDigit(null);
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

  const openLogActual = () => {
    if (showLogActual) {
      setShowLogActual(false);
      setLogError('');
      return;
    }
    setActualOpenInput(pendingLiveOpen?.openPana || '');
    setActualCloseInput('');
    setLogError('');
    setShowLogActual(true);
  };

  const actualPreview = useMemo(() => {
    const rawO = actualOpenInput.trim();
    const rawC = actualCloseInput.trim();
    const normO = isValidPana(rawO) ? normalizeMatkaPana(rawO) : '';
    const normC = isValidPana(rawC) ? normalizeMatkaPana(rawC) : '';
    if (!normO) return null;
    const o = getPanaTotal(normO);
    if (!normC) return { openPana: normO, openSingle: o, closePana: '', closeSingle: null, val: `${o}` };
    const c = getPanaTotal(normC);
    return {
      openPana: normO,
      openSingle: o,
      closePana: normC,
      closeSingle: c,
      val: `${o}${c}`,
      plusTotal: calculatePlusTotal(o, c),
      minusTotal: calculateMinusTotal(o, c),
      condPair: `${calculateCN(o, c)}-${calculateCloseCond(o, c)}`
    };
  }, [actualOpenInput, actualCloseInput]);

  const handleSaveActualResult = (e) => {
    e.preventDefault();
    if (!activeChart || !Array.isArray(activeChart.data)) return;
    const rawO = actualOpenInput.trim();
    const rawC = actualCloseInput.trim();
    if (!rawO) {
      setLogError('Enter the actual 3-digit Open Pana.');
      return;
    }
    if (!isValidPana(rawO)) {
      setLogError(`"${rawO}" is not a valid 3-digit Open Pana.`);
      return;
    }
    if (rawC && !isValidPana(rawC)) {
      setLogError(`"${rawC}" is not a valid 3-digit Close Pana.`);
      return;
    }

    const normO = normalizeMatkaPana(rawO);
    const normC = rawC ? normalizeMatkaPana(rawC) : '';
    const o = getPanaTotal(normO);
    const c = normC ? getPanaTotal(normC) : null;
    const val = c !== null ? `${o}${c}` : `${o}`;
    const safeMaxCols = activeChart.cols || 7;
    const rIdx = Math.max(0, targetRow - 1);
    const cIdx = Math.max(0, Math.min(safeMaxCols - 1, targetCol - 1));

    const updatedGrid = activeChart.data.map((row) =>
      Array.isArray(row)
        ? row.map((cell) => (cell && typeof cell === 'object' ? { ...cell } : { openPana: '', val: '', closePana: '' }))
        : Array.from({ length: safeMaxCols }, () => ({ openPana: '', val: '', closePana: '' }))
    );
    while (updatedGrid.length <= rIdx) {
      updatedGrid.push(Array.from({ length: safeMaxCols }, () => ({ openPana: '', val: '', closePana: '' })));
    }
    while (updatedGrid[rIdx].length < safeMaxCols) {
      updatedGrid[rIdx].push({ openPana: '', val: '', closePana: '' });
    }
    updatedGrid[rIdx][cIdx] = { openPana: normO, val, closePana: normC };

    setLogError('');
    setShowLogActual(false);
    setUseLiveOpen(true);
    pendingAutoRunRef.current = true;
    const dayLbl = COL_HEADERS[cIdx] || `Col ${cIdx + 1}`;
    setLogNotice(
      normC
        ? `Saved Week #${rIdx + 1} ${dayLbl} (${normO}-${val}-${normC}) → Scanning Next Day...`
        : `Saved Week #${rIdx + 1} ${dayLbl} Live Open ${normO} (${o}) — Original Close preserved`
    );
    setTimeout(() => setLogNotice(''), 4500);

    saveChart(
      activeChartName,
      updatedGrid.length,
      safeMaxCols,
      updatedGrid,
      'pana',
      Array.isArray(activeChart.dates) ? [...activeChart.dates] : []
    );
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
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black border bg-emerald-500/20 border-emerald-400/70 text-emerald-200">
                <Lock className="w-3.5 h-3.5" />
                <span>{`Live Open: ${activeLiveOpen.openPana} (${activeLiveOpen.openSingle})`}</span>
              </span>
            )}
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
            <span className="inline-flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 px-3 py-1.5 rounded-full text-[11px] font-mono text-purple-200">
              <Brain className="w-3.5 h-3.5 text-purple-400" />
              {predictionResult?.panaCellCount || 0} records • {predictionResult?.executionTime || '0.00'}ms
            </span>
          </div>
        </div>

        {/* Inline Actual Result / Quick Correction Notice */}
        {logNotice && (
          <div className="flex items-center gap-2 bg-emerald-950/60 border border-emerald-500/50 text-emerald-200 px-3.5 py-2 rounded-xl text-[11px] font-mono font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{logNotice}</span>
          </div>
        )}

        {/* Collapsible Inline "Correct / Log Actual Result -> Predict Next Day" Drawer */}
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
                  Enter Open only to scan Live Close, or enter Open + Close to save &amp; auto-predict Next Day.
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-emerald-400 mb-1">
                  Actual Open Pana (3 digits)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  placeholder="e.g. 167"
                  value={actualOpenInput}
                  onChange={(e) => { setActualOpenInput(e.target.value.replace(/\D/g, '').slice(0, 3)); setLogError(''); }}
                  className="w-full bg-slate-900 border border-emerald-500/40 text-white rounded-xl px-3 py-2 text-sm font-mono font-black outline-none focus:border-emerald-400 text-center tracking-widest"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-blue-400 mb-1">
                  Actual Close Pana (optional)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  placeholder="Leave blank for Live Close"
                  value={actualCloseInput}
                  onChange={(e) => { setActualCloseInput(e.target.value.replace(/\D/g, '').slice(0, 3)); setLogError(''); }}
                  className="w-full bg-slate-900 border border-blue-500/40 text-white rounded-xl px-3 py-2 text-sm font-mono font-black outline-none focus:border-blue-400 text-center tracking-widest"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-slate-950 font-black py-2 px-3 rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-lg transition active:scale-95 h-[38px]"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{actualCloseInput.trim().length === 3 ? 'Save & Predict Next' : 'Save & Scan Close'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {actualPreview && (
              <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-1.5 text-slate-300">
                <span className="text-slate-400">Preview:</span>
                <span className="text-emerald-300 font-black">{actualPreview.openPana}</span>
                <span>→</span>
                <span className="text-white font-black">{actualPreview.val}{actualPreview.closeSingle === null ? '*' : ''}</span>
                {actualPreview.closePana && (
                  <>
                    <span>→</span>
                    <span className="text-blue-300 font-black">{actualPreview.closePana}</span>
                    <span className="text-amber-300 font-bold ml-1">+T {actualPreview.plusTotal}</span>
                    <span className="text-rose-300 font-bold">-T {actualPreview.minusTotal}</span>
                    <span className="text-indigo-300 font-bold">CN {actualPreview.condPair}</span>
                  </>
                )}
              </div>
            )}

            {logError && (
              <p className="text-[11px] font-mono font-bold text-rose-400">{logError}</p>
            )}
          </form>
        )}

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
                  onClick={() => { pendingAutoRunRef.current = false; setActiveChartName(key); }}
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
                  {pendingLiveOpen
                    ? `Live Open ${pendingLiveOpen.openPana} (${pendingLiveOpen.openSingle}) recorded — keeping original Open & Close predictions unchanged`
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
                Live Open Recorded: {pendingLiveOpen.openPana} (Single {pendingLiveOpen.openSingle}) — Original Open &amp; Close predictions preserved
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
                    <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">+Total: <strong className="text-amber-300">{topFS.plusTotal ?? topFS.total}</strong></span>
                    <span className="bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">-Total: <strong className="text-rose-300">{topFS.minusTotal ?? topFS.diff}</strong></span>
                    <span className="bg-indigo-950/70 px-2.5 py-1 rounded-lg border border-indigo-500/45">Cond (CN-C): <strong className="text-indigo-200">{topFS.condPair}</strong></span>
                    {topFS.isRed && (
                      <span className="bg-rose-950/80 border border-rose-500/60 text-rose-300 text-[10px] font-black px-2.5 py-1 rounded-lg uppercase">
                        Red Pair
                      </span>
                    )}
                    {predictionResult.panaCoverageInfo && (
                      <span
                        title={`Top-3 Open (${predictionResult.panaCoverageInfo.openTop3MassPct}%) + Top-3 Close (${predictionResult.panaCoverageInfo.closeTop3MassPct}%) = ${predictionResult.panaCoverageInfo.eitherOCProbPct}% O/C • With Orthogonal OTC-3 = ${predictionResult.panaCoverageInfo.combined9ProbPct}% across ${predictionResult.panaCoverageInfo.uniqueFamiliesCovered} unique families`}
                        className={`px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wide ${
                          predictionResult.panaCoverageInfo.tier === 'SHARP'
                            ? 'bg-emerald-950/80 border-emerald-400/65 text-emerald-200'
                            : predictionResult.panaCoverageInfo.tier === 'BALANCED'
                            ? 'bg-amber-950/75 border-amber-400/55 text-amber-200'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        {predictionResult.panaCoverageInfo.label} • O/C {predictionResult.panaCoverageInfo.eitherOCProbPct}% · +OTC {predictionResult.panaCoverageInfo.combined9ProbPct}%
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

          {/* LIVE SITUATION ANALYZER (Appears automatically when Live Open is recorded; pre-open card above stays unchanged!) */}
          {predictionResult.liveCloseAnalysis && (
            <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-emerald-400/50 bg-gradient-to-br from-emerald-950/35 via-slate-950/90 to-cyan-950/35 shadow-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-300" />
                  <div>
                    <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-emerald-200">
                      Live Situation Analyzer • Locked Open {predictionResult.liveCloseAnalysis.lockedOpen.openPana} ({predictionResult.liveCloseAnalysis.lockedOpen.openSingle} • {predictionResult.liveCloseAnalysis.lockedOpen.openType})
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      Pre-open predictions stay preserved above — this panel adapts Close using live Open coupling, Twin/Red DP suppression &amp; same-day guards.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                  <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-black">
                    SP {predictionResult.liveCloseAnalysis.typeOutlook.SP}%
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 font-black">
                    DP {predictionResult.liveCloseAnalysis.typeOutlook.DP}%
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-400/40 text-rose-200 font-black">
                    TP {predictionResult.liveCloseAnalysis.typeOutlook.TP}%
                  </span>
                </div>
              </div>

              {predictionResult.liveCloseAnalysis.activeSignals?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                  {predictionResult.liveCloseAnalysis.activeSignals.map((sig) => (
                    <span
                      key={sig}
                      className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-cyan-500/35 text-cyan-200 font-bold"
                    >
                      {sig}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Live Top 3 Close Singles */}
                <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-3 space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300 block">Live Top 3 Close Singles</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {predictionResult.liveCloseAnalysis.topCloseSingles.map((cs) => (
                      <div key={cs.digit} className="bg-slate-900 border border-slate-700/80 rounded-xl p-2 text-center font-mono">
                        <span className="text-xl font-black text-white block leading-none">{cs.digit}</span>
                        <span className="text-[10px] text-emerald-300 font-bold block mt-1">{cs.prob}%</span>
                        <span className={`text-[9px] block ${cs.deltaPct >= 0 ? 'text-cyan-300' : 'text-rose-300'}`}>
                          {cs.deltaPct >= 0 ? `+${cs.deltaPct}` : cs.deltaPct}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Top 6 Close Panas */}
                <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-3 space-y-2 md:col-span-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">Live Top 6 Close Panas (Situation Adjusted)</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {predictionResult.liveCloseAnalysis.topClosePanas.map((cp) => (
                      <div key={cp.pana} className="bg-slate-900 border border-slate-700/80 rounded-xl px-2.5 py-2 font-mono flex items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-base font-black text-amber-200">{cp.pana}</span>
                            <span className={`text-[9px] font-black px-1 py-0.5 rounded border ${getTypeBadgeClass(cp.type)}`}>
                              {cp.type}
                            </span>
                          </div>
                          <span className={`text-[10px] font-bold ${cp.isRed ? 'red-pair-text' : 'text-slate-400'}`}>
                            Jodi {cp.jodi} • Close {cp.single}
                          </span>
                        </div>
                        <span className="text-[10px] font-black text-emerald-300">{cp.matchPct}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live Locked Full Sangam */}
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-emerald-500/20">
                <span className="text-[10px] font-black uppercase text-pink-300 self-center mr-1">Live Full Sangam:</span>
                {predictionResult.liveCloseAnalysis.topFullSangam.map((fs) => (
                  <span
                    key={`${fs.openPana}-${fs.closePana}`}
                    className="px-2.5 py-1 rounded-lg bg-slate-950/85 border border-pink-500/35 font-mono text-[11px] font-bold text-slate-100"
                  >
                    <span className="text-emerald-300">{fs.openPana}</span>
                    <span className="text-slate-500">-</span>
                    <span className={fs.isRed ? 'red-pair-text' : 'text-white'}>{fs.jodi}</span>
                    <span className="text-slate-500">-</span>
                    <span className="text-blue-300">{fs.closePana}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* CONDITION CHART, PLUS/MINUS TOTAL & SP/DP/TP TYPE ODDS */}
          {(predictionResult.topConditionPairs?.length > 0 || predictionResult.typeForecast) && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Condition (CN-Close Top 2) */}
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
                        idx === 0
                          ? 'bg-indigo-950/55 border-indigo-400/55 text-indigo-100'
                          : 'bg-slate-900/80 border-slate-800 text-slate-200'
                      }`}
                    >
                      <span className="text-sm font-black tracking-wide">{cp.condPair}</span>
                      <span className="text-[10px] text-amber-300 font-bold">{cp.jodis.join('/')}</span>
                      <span className="text-[9px] text-slate-400">{cp.matchPct}%</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Plus Total (+Total Top 2) */}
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
                        idx === 0
                          ? 'bg-emerald-950/55 border-emerald-400/55'
                          : 'bg-slate-900/80 border-slate-800'
                      }`}
                    >
                      <span className="block text-2xl font-black text-emerald-300 leading-none">{t.digit}</span>
                      <span className="block text-[9px] text-slate-400 mt-1">{t.prob}%</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Minus Total (-Total Top 2) */}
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
                        idx === 0
                          ? 'bg-rose-950/55 border-rose-400/55'
                          : 'bg-slate-900/80 border-slate-800'
                      }`}
                    >
                      <span className="block text-2xl font-black text-rose-300 leading-none">{t.digit}</span>
                      <span className="block text-[9px] text-slate-400 mt-1">{t.prob}%</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pana Type Odds (SP/DP/TP) */}
              {predictionResult.typeForecast && (
                <div className="glass-panel p-3.5 rounded-2xl border border-amber-500/30 bg-slate-950/60 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">Type Odds</span>
                    {predictionResult.typeForecast.dpSurgeActive ? (
                      <span className="text-[8px] font-mono font-black uppercase px-1.5 py-0.5 rounded-full bg-amber-400/25 border border-amber-400/60 text-amber-200">
                        DP Surge
                      </span>
                    ) : (
                      <span className="text-[9px] font-mono text-slate-400">SP/DP/TP</span>
                    )}
                  </div>
                  <div className="space-y-1.5 font-mono text-[10px]">
                    <div className="bg-slate-900/85 border border-slate-800 rounded-lg px-2 py-1 flex items-center justify-between gap-1">
                      <span className="text-emerald-400 font-black">O:</span>
                      <span className="text-emerald-200">SP {predictionResult.typeForecast.open.SP}%</span>
                      <span className="text-amber-300">DP {predictionResult.typeForecast.open.DP}%</span>
                      <span className="text-rose-300">TP {predictionResult.typeForecast.open.TP}%</span>
                    </div>
                    <div className="bg-slate-900/85 border border-slate-800 rounded-lg px-2 py-1 flex items-center justify-between gap-1">
                      <span className="text-blue-400 font-black">C:</span>
                      <span className="text-emerald-200">SP {predictionResult.typeForecast.close.SP}%</span>
                      <span className="text-amber-300">DP {predictionResult.typeForecast.close.DP}%</span>
                      <span className="text-rose-300">TP {predictionResult.typeForecast.close.TP}%</span>
                    </div>
                    {predictionResult.panaRegimeInfo && (
                      <div className="flex items-center justify-between gap-1 pt-0.5 text-[9px]">
                        <span className="text-slate-400">Regime:</span>
                        <span className={`font-black px-1.5 py-0.5 rounded border ${
                          predictionResult.panaRegimeInfo.mode === 'COOLDOWN'
                            ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                            : predictionResult.panaRegimeInfo.mode === 'HOT_RECENCY'
                            ? 'bg-orange-500/15 border-orange-400/40 text-orange-200'
                            : 'bg-slate-800 border-slate-700 text-slate-300'
                        }`}>
                          {predictionResult.panaRegimeInfo.label}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ORTHOGONAL TOP 3 OTC PANAS (3 FRESH BACKUP CUT-FAMILIES OUTSIDE OPEN/CLOSE TOP 3) */}
          <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-amber-500/35 space-y-3">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <h3 className="text-sm font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" /> Top 3 Panas (OTC • 3 Fresh Backup Families)
              </h3>
              <span className="text-[10px] text-slate-400 font-mono">
                Zero overlap with Open/Close Top 3 • {predictionResult.panaCoverageInfo ? `${predictionResult.panaCoverageInfo.uniqueFamiliesCovered} unique families total` : 'Max unique coverage'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {predictionResult.top4OTCPanas.slice(0, 3).map((item, idx) => {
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

          {/* OPEN PANAS (TOP 3, FAMILY-MASS POSTERIOR) & CLOSE PANAS (TOP 3) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* OPEN PANAS */}
            <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-emerald-500/30 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-emerald-400">Open Panas (Top 3 • 3 Families)</h3>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono text-slate-400">Family-Mass Rank</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topOpenSingles.map((s) => (
                  <button
                    key={`os_${s.digit}`}
                    type="button"
                    onClick={() => { setGuessSide('open'); setSelectedGuessDigit(s.digit); }}
                    className="bg-emerald-950/35 hover:bg-emerald-950/60 border border-emerald-500/30 hover:border-emerald-400/60 rounded-xl py-2 text-center transition"
                    title={`Tap to view Top Guessing Panas for Open ${s.digit}`}
                  >
                    <span className="block text-2xl font-black text-emerald-300 font-mono leading-tight">{s.digit}</span>
                    <span className="block text-[9px] font-mono text-slate-400">{s.prob}%</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topOpenPanas.slice(0, 3).map((item, idx) => {
                  const famKey = `op_${item.pana}`;
                  const showFam = !!openFamilyCard[famKey];
                  return (
                    <div
                      key={`open_${item.pana}`}
                      className={`rounded-2xl p-2.5 space-y-1 transition border ${
                        item.type === 'DP'
                          ? 'bg-amber-950/30 border-amber-400/50 hover:border-amber-300'
                          : idx === 0
                          ? 'bg-emerald-950/30 border-emerald-400/60 hover:border-emerald-300'
                          : 'bg-slate-950/65 border-slate-800 hover:border-emerald-500/45'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[9px] font-mono">
                        <span className="text-emerald-400 font-black">#{idx + 1}</span>
                        <span className={`px-1.5 py-0.5 rounded border font-black ${getTypeBadgeClass(item.type)}`}>{item.type}</span>
                      </div>
                      <div className="text-center py-0.5">
                        <span className="font-black font-mono text-white tracking-wider text-2xl sm:text-3xl">{item.pana}</span>
                        <span className="block text-[9px] font-mono text-slate-400 mt-0.5">O <strong className="text-emerald-300">{item.total}</strong> • {item.famProb ? `${item.famProb}%` : `${item.matchPct}%`}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFamily(famKey)}
                        className="w-full text-[9px] font-mono text-purple-300 hover:text-white border-t border-slate-800/80 pt-1 transition"
                      >
                        {showFam ? 'Hide Fam' : `Fam ${item.familyKey}`}
                      </button>
                      {showFam && <FamilyChips family={item.family} activePana={item.pana} />}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* CLOSE PANAS */}
            <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-blue-500/30 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-blue-400">Close Panas (Top 3 • 3 Families)</h3>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono text-slate-400">Family-Mass Rank</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topCloseSingles.map((s) => (
                  <button
                    key={`cs_${s.digit}`}
                    type="button"
                    onClick={() => { setGuessSide('close'); setSelectedGuessDigit(s.digit); }}
                    className="bg-blue-950/35 hover:bg-blue-950/60 border border-blue-500/30 hover:border-blue-400/60 rounded-xl py-2 text-center transition"
                    title={`Tap to view Top Guessing Panas for Close ${s.digit}`}
                  >
                    <span className="block text-2xl font-black text-blue-300 font-mono leading-tight">{s.digit}</span>
                    <span className="block text-[9px] font-mono text-slate-400">{s.prob}%</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {predictionResult.topClosePanas.slice(0, 3).map((item, idx) => {
                  const famKey = `cl_${item.pana}`;
                  const showFam = !!openFamilyCard[famKey];
                  return (
                    <div
                      key={`close_${item.pana}`}
                      className={`rounded-2xl p-2.5 space-y-1 transition border ${
                        item.type === 'DP'
                          ? 'bg-amber-950/30 border-amber-400/50 hover:border-amber-300'
                          : idx === 0
                          ? 'bg-blue-950/30 border-blue-400/60 hover:border-blue-300'
                          : 'bg-slate-950/65 border-slate-800 hover:border-blue-500/45'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[9px] font-mono">
                        <span className="text-blue-400 font-black">#{idx + 1}</span>
                        <span className={`px-1.5 py-0.5 rounded border font-black ${getTypeBadgeClass(item.type)}`}>{item.type}</span>
                      </div>
                      <div className="text-center py-0.5">
                        <span className="font-black font-mono text-white tracking-wider text-2xl sm:text-3xl">{item.pana}</span>
                        <span className="block text-[9px] font-mono text-slate-400 mt-0.5">C <strong className="text-blue-300">{item.total}</strong> • {item.famProb ? `${item.famProb}%` : `${item.matchPct}%`}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFamily(famKey)}
                        className="w-full text-[9px] font-mono text-purple-300 hover:text-white border-t border-slate-800/80 pt-1 transition"
                      >
                        {showFam ? 'Hide Fam' : `Fam ${item.familyKey}`}
                      </button>
                      {showFam && <FamilyChips family={item.family} activePana={item.pana} />}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* DOUBLE-(JODI + TOTAL) CROSS-FAMILY TRACKER CARD */}
          {(predictionResult.doubleJodiTotalInfo?.cross || predictionResult.doubleJodiTotalInfo?.vertical) && (
            <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-amber-500/35 bg-gradient-to-br from-slate-950/90 via-slate-900/90 to-amber-950/20 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" /> Double (Jodi + Total) Cross-Family Pattern
                  </h3>
                  <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                    2 × (Jodi + Total) → 3-Digit Pana Family • Self-weighted per chart &amp; side (auto-boosts when chart beats chance)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {[
                  { key: 'cross', label: 'Cross Family', accent: 'amber', info: predictionResult.doubleJodiTotalInfo.cross },
                  { key: 'vertical', label: 'Vertical Family', accent: 'cyan', info: predictionResult.doubleJodiTotalInfo.vertical }
                ].map(({ key, label, accent, info }) => {
                  if (!info) return null;
                  const borderCls = accent === 'amber' ? 'border-amber-500/35' : 'border-cyan-500/35';
                  const titleCls = accent === 'amber' ? 'text-amber-300' : 'text-cyan-300';
                  return (
                    <div key={`djt_${key}`} className={`bg-slate-950/75 border ${borderCls} rounded-2xl p-3 space-y-2.5`}>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className={`text-[11px] font-black uppercase tracking-wider ${titleCls}`}>
                          {info.dir} {label} ({info.dirLabel})
                        </span>
                        <span className="text-[9px] font-mono text-slate-400">
                          Hist O:<strong className="text-emerald-300">{info.openActualPct}%</strong>(×{info.openLift}) · C:<strong className="text-blue-300">{info.closeActualPct}%</strong>(×{info.closeLift})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/85 border border-slate-800 rounded-xl px-2.5 py-2 font-mono text-[10px]">
                        <span className="text-slate-300">
                          W{info.srcRowNum}·{info.srcDay} <strong className="text-white">{info.jodi}</strong> → <span className="text-amber-200">{info.formula}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 font-black">
                          Fam {info.familyKey} ({info.family.length}P)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                        <div className="flex flex-wrap items-center gap-1">
                          {info.family.map((fp) => (
                            <span
                              key={`djtf_${key}_${fp}`}
                              className={`px-1.5 py-0.5 rounded border text-[10px] ${
                                fp === info.topOpenPana || fp === info.topClosePana
                                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 font-black'
                                  : fp === info.normPana
                                  ? 'bg-amber-500/20 border-amber-400/55 text-amber-200 font-bold'
                                  : 'bg-slate-900 border-slate-800 text-slate-300'
                              }`}
                            >
                              {fp}
                            </span>
                          ))}
                        </div>
                        <span className="text-[9px] text-slate-400">
                          Top O:<strong className="text-emerald-300">{info.topOpenPana}</strong> · C:<strong className="text-blue-300">{info.topClosePana}</strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* DIAGONAL D3 (LAST PANA DIGIT ↘ / ↙) TRACKER CARD */}
          {(predictionResult.diagonalD3Info?.open || predictionResult.diagonalD3Info?.close) && (
            <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-fuchsia-500/35 bg-gradient-to-br from-slate-950/90 via-slate-900/90 to-fuchsia-950/25 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-fuchsia-300 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-fuchsia-400" /> Diagonal Last-Digit (D3 ↘ / ↙) Pattern
                  </h3>
                  <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                    3rd (bottom) digit carried from the 2 previous diagonal Panas (self-weighted against natural 0/9/8 sorting odds)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {[
                  { key: 'open', label: 'Open Diagonal D3', color: 'emerald', info: predictionResult.diagonalD3Info.open },
                  { key: 'close', label: 'Close Diagonal D3', color: 'blue', info: predictionResult.diagonalD3Info.close }
                ].map(({ key, label, color, info }) => {
                  if (!info) return null;
                  const accentBorder = color === 'emerald' ? 'border-emerald-500/35' : 'border-blue-500/35';
                  const accentText = color === 'emerald' ? 'text-emerald-300' : 'text-blue-300';
                  const accentBg = color === 'emerald' ? 'bg-emerald-950/45 border-emerald-400/55 text-emerald-200' : 'bg-blue-950/45 border-blue-400/55 text-blue-200';
                  return (
                    <div key={`diag_${key}`} className={`bg-slate-950/75 border ${accentBorder} rounded-2xl p-3 space-y-2.5`}>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className={`text-[11px] font-black uppercase tracking-wider ${accentText}`}>
                          {info.dir} {label} ({info.dirLabel})
                        </span>
                        <span className="text-[9px] font-mono text-slate-400">
                          Hist: <strong className="text-slate-200">{info.actualRatePct}%</strong> vs {info.chanceRatePct}% sort · ×{info.lift}
                        </span>
                      </div>

                      {/* Source Diagonal Panas -> Target D3 Digits */}
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/85 border border-slate-800 rounded-xl px-2.5 py-2 font-mono text-[10px]">
                        <div className="flex flex-wrap items-center gap-1.5 text-slate-300">
                          <span>W{info.src2.rowNum}·{info.src2.day} <strong className="text-white">{info.src2.pana.slice(0, 2)}<span className="text-fuchsia-300 underline">{info.src2.d3}</span></strong></span>
                          <span className="text-slate-500">{info.dir}</span>
                          <span>W{info.src1.rowNum}·{info.src1.day} <strong className="text-white">{info.src1.pana.slice(0, 2)}<span className="text-fuchsia-300 underline">{info.src1.d3}</span></strong></span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] text-slate-400">D3:</span>
                          {info.digits.map((d) => (
                            <span key={`dd_${key}_${d}`} className={`px-2 py-0.5 rounded-lg border text-sm font-black ${accentBg}`}>
                              {d}
                            </span>
                          ))}
                          {info.cutDigits.length > 0 && (
                            <span className="text-[9px] text-amber-300/90 ml-1">
                              Cut: <strong>{info.cutDigits.join(', ')}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Top ML-Ranked Panas Ending in Exact D3 (+ Cut D3) */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                          <span className="text-[9px] text-slate-400 uppercase font-bold">Exact D3 Panas:</span>
                          {info.topExactPanas.map((p) => (
                            <span key={`de_${key}_${p.pana}`} className="px-2 py-0.5 rounded-lg bg-fuchsia-950/50 border border-fuchsia-400/45 text-white font-black">
                              {p.pana.slice(0, 2)}<span className="text-fuchsia-300">{p.d3}</span>
                              <span className="text-[8px] text-slate-400 ml-1">({p.total})</span>
                            </span>
                          ))}
                        </div>
                        {info.topCutPanas.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                            <span className="text-[9px] text-amber-300/80 uppercase font-bold">Cut D3 Panas:</span>
                            {info.topCutPanas.map((p) => (
                              <span key={`dc_${key}_${p.pana}`} className="px-2 py-0.5 rounded-lg bg-amber-950/35 border border-amber-500/35 text-amber-100 font-bold">
                                {p.pana.slice(0, 2)}<span className="text-amber-300">{p.d3}</span>
                                <span className="text-[8px] text-slate-400 ml-1">({p.total})</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TOP GUESSING PANAS BY DIGIT (INTERACTIVE 4 SP + 2 DP SHORTLIST) */}
          {Array.isArray(predictionResult.topGuessingByDigit) && predictionResult.topGuessingByDigit.length === 10 && (() => {
            const topSideSingles = guessSide === 'open' ? predictionResult.topOpenSingles : predictionResult.topCloseSingles;
            const topDigSet = new Set((topSideSingles || []).map((x) => x.digit));
            const activeDig = selectedGuessDigit !== null ? selectedGuessDigit : (topSideSingles?.[0]?.digit ?? 0);
            const entry = predictionResult.topGuessingByDigit[activeDig];
            const bucket = entry?.[guessSide] || { sp: [], dp: [] };
            return (
              <div className="glass-panel p-4 sm:p-5 rounded-3xl border border-cyan-500/35 bg-gradient-to-br from-slate-950/90 via-slate-900/90 to-cyan-950/25 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-cyan-400" /> Top Guessing Panas by Digit (4 SP + 2 DP)
                    </h3>
                    <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                      Tap any digit (0–9) to see its top ML-ranked Single &amp; Double Panas • Dots mark today&apos;s Top 3 {guessSide === 'open' ? 'Open' : 'Close'} digits
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950 p-0.5 text-[11px] font-black">
                    <button
                      type="button"
                      onClick={() => { setGuessSide('open'); setSelectedGuessDigit(null); }}
                      className={`px-3 py-1 rounded-lg transition ${guessSide === 'open' ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50' : 'text-slate-400 hover:text-white'}`}
                    >
                      OPEN
                    </button>
                    <button
                      type="button"
                      onClick={() => { setGuessSide('close'); setSelectedGuessDigit(null); }}
                      className={`px-3 py-1 rounded-lg transition ${guessSide === 'close' ? 'bg-blue-500/25 text-blue-200 border border-blue-400/50' : 'text-slate-400 hover:text-white'}`}
                    >
                      CLOSE
                    </button>
                  </div>
                </div>

                {/* 0..9 Digit Picker Strip */}
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => {
                    const isActive = d === activeDig;
                    const isTop3 = topDigSet.has(d);
                    const dProb = guessSide === 'open'
                      ? predictionResult.topGuessingByDigit[d]?.openProb
                      : predictionResult.topGuessingByDigit[d]?.closeProb;
                    return (
                      <button
                        key={`gd_${d}`}
                        type="button"
                        onClick={() => setSelectedGuessDigit(d)}
                        className={`relative rounded-xl py-1.5 px-1 text-center font-mono border transition active:scale-95 ${
                          isActive
                            ? guessSide === 'open'
                              ? 'bg-emerald-500/25 border-emerald-400 text-white shadow-md'
                              : 'bg-blue-500/25 border-blue-400 text-white shadow-md'
                            : isTop3
                            ? 'bg-slate-900/90 border-cyan-500/45 text-cyan-100 hover:border-cyan-300'
                            : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
                        }`}
                      >
                        {isTop3 && (
                          <span className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${guessSide === 'open' ? 'bg-emerald-400' : 'bg-blue-400'}`} />
                        )}
                        <span className="block text-base font-black leading-none">{d}</span>
                        <span className="block text-[8px] text-slate-400 mt-0.5">{dProb}%</span>
                      </button>
                    );
                  })}
                </div>

                {/* Top 4 SP + Top 2 DP for Selected Digit */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                  <div className="md:col-span-2 bg-slate-950/70 border border-emerald-500/25 rounded-2xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="font-black text-emerald-300 uppercase">Digit {activeDig} — Top 4 Single Panas (SP)</span>
                      <span className="text-slate-400">~75% of draws</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {bucket.sp.map((item, idx) => {
                        const fk = `gsp_${guessSide}_${activeDig}_${item.pana}`;
                        const showF = !!openFamilyCard[fk];
                        return (
                          <div key={fk} className="bg-slate-900/90 border border-slate-800 hover:border-emerald-400/50 rounded-xl p-2 text-center space-y-1">
                            <div className="flex items-center justify-between text-[8px] font-mono">
                              <span className="text-emerald-400 font-black">#{idx + 1}</span>
                              {item.tag ? (
                                <span className={`px-1 rounded font-black ${
                                  item.tag === 'DORMANT' ? 'bg-cyan-500/20 text-cyan-200'
                                    : item.tag === 'HOT' ? 'bg-orange-500/20 text-orange-200'
                                    : 'bg-slate-800 text-slate-400'
                                }`}>{item.tag}</span>
                              ) : (
                                <span className="text-slate-500">{item.gap !== null ? `${item.gap}d` : 'new'}</span>
                              )}
                            </div>
                            <div className="text-xl font-black font-mono text-white tracking-wider">{item.pana}</div>
                            <button
                              type="button"
                              onClick={() => toggleFamily(fk)}
                              className="text-[8px] font-mono text-purple-300 hover:text-white"
                            >
                              {showF ? 'Hide' : `Fam ${item.familyKey}`}
                            </button>
                            {showF && <FamilyChips family={item.family} activePana={item.pana} />}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bg-amber-950/20 border border-amber-500/35 rounded-2xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="font-black text-amber-300 uppercase">Digit {activeDig} — Top 2 Double (DP)</span>
                      <span className="text-amber-200/70">~25% of draws</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {bucket.dp.map((item, idx) => {
                        const fk = `gdp_${guessSide}_${activeDig}_${item.pana}`;
                        const showF = !!openFamilyCard[fk];
                        return (
                          <div key={fk} className="bg-slate-950/85 border border-amber-400/40 rounded-xl p-2 text-center space-y-1">
                            <div className="flex items-center justify-between text-[8px] font-mono">
                              <span className="text-amber-300 font-black">DP#{idx + 1}</span>
                              <span className="text-slate-400">{item.gap !== null ? `${item.gap}d` : 'new'}</span>
                            </div>
                            <div className="text-xl font-black font-mono text-amber-200 tracking-wider">{item.pana}</div>
                            <button
                              type="button"
                              onClick={() => toggleFamily(fk)}
                              className="text-[8px] font-mono text-purple-300 hover:text-white"
                            >
                              {showF ? 'Hide' : `Fam ${item.familyKey}`}
                            </button>
                            {showF && <FamilyChips family={item.family} activePana={item.pana} />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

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
                    +T {b.plusTotal ?? b.total} • -T {b.minusTotal ?? b.diff} • CN <span className="text-indigo-300 font-bold">{b.condPair}</span>
                  </div>
                  <div className="text-[9px] font-mono text-slate-400">
                    Dead <span className="text-rose-300">{b.dead}</span>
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
                    <div className="text-[9px] font-mono text-slate-400">
                      +T {item.plusTotal} • -T {item.minusTotal} • CN <span className="text-indigo-300 font-bold">{item.condPair}</span>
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
                    <div className="text-[9px] font-mono text-slate-400">
                      +T {item.plusTotal} • -T {item.minusTotal} • CN <span className="text-indigo-300 font-bold">{item.condPair}</span>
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

                  <div className="flex items-center justify-center flex-wrap gap-1 text-[9px] font-mono">
                    <span className={`px-1.5 py-0.5 rounded border font-bold ${getTypeBadgeClass(item.openType)}`}>{item.openType}</span>
                    <span className="text-slate-600">/</span>
                    <span className={`px-1.5 py-0.5 rounded border font-bold ${getTypeBadgeClass(item.closeType)}`}>{item.closeType}</span>
                    <span className="text-slate-400 ml-1">+T {item.plusTotal ?? item.total} • -T {item.minusTotal ?? item.diff} • CN <strong className="text-indigo-300">{item.condPair}</strong></span>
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
              <div className="flex items-center gap-2 flex-wrap">
                <Brain className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                  {predictionResult.displayName} Pattern Audit
                </span>
                {predictionResult.recentAudit?.n > 0 && (
                  <span className="text-[10px] font-mono bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 px-2 py-0.5 rounded-full">
                    Last {predictionResult.recentAudit.n}: Any3 {Math.round((100 * predictionResult.recentAudit.anyDirect) / predictionResult.recentAudit.n)}% • O→O {predictionResult.recentAudit.openDirect}v{predictionResult.recentAudit.openRev} • C→C {predictionResult.recentAudit.closeDirect}v{predictionResult.recentAudit.closeRev}
                  </span>
                )}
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
                  {predictionResult.recentAudit?.n > 0 && (
                    <div className="bg-emerald-950/35 border border-emerald-500/35 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-emerald-200 text-[10px]">
                      <span>
                        <strong>Position Alignment (Last {predictionResult.recentAudit.n} Draws):</strong>{' '}
                        Direct Any-3 {Math.round((100 * predictionResult.recentAudit.anyDirect) / predictionResult.recentAudit.n)}%
                      </span>
                      <span>
                        O→O <strong>{predictionResult.recentAudit.openDirect}</strong> vs O→C <strong>{predictionResult.recentAudit.openRev}</strong> •{' '}
                        C→C <strong>{predictionResult.recentAudit.closeDirect}</strong> vs C→O <strong>{predictionResult.recentAudit.closeRev}</strong>
                      </span>
                    </div>
                  )}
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
