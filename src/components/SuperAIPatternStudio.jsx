// SUPER AI PATTERN STUDIO (Clean Mobile-First, Zero-Lag 0ms Cached Architecture)
// - 3 crystal-clear tabs: ✨ Patterns | 🔍 Analyze | 🎨 Visual & Layers
// - Collapsible Filter drawer (no 40-button clutter on phones!)
// - Module-level 0ms LRU cache for chart normalization & autonomous discovery
// - Compact Chart Control Bar + Pixel-Exact 8-Layer SVG Visual Canvas right on screen!

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Sparkles, Search, Layers, SlidersHorizontal, Wand2, Undo2, Redo2, RotateCcw,
  ChevronDown, ChevronUp, Eye, EyeOff, ZoomIn, ZoomOut, Link2, Crosshair, Filter,
  AlertCircle, History, Compass, Play, Info, ArrowUp, ArrowDown, ArrowDownToLine,
  Maximize2, Minimize2
} from 'lucide-react';
import {
  normalizeChartForLab,
  LAYER_DEFINITIONS,
  DEFAULT_LAYERS,
  DAY_SHORT,
  formatCellShort
} from '../ai/patternLab/chartNormalizer';
import {
  runAutonomousDiscovery,
  DISCOVERY_METHODS,
  DEFAULT_ENABLED_METHODS
} from '../ai/patternLab/discoveryEngine';
import {
  analyzeNumberMultiPossibility,
  runAdvancedSearch
} from '../ai/patternLab/numberAnalyzer';
import {
  createInitialVisualState,
  applySmartVisualCommand
} from '../ai/patternLab/visualModifier';
import { PatternVisualCanvas } from './PatternVisualCanvas';

// Module-level 0ms caches so switching charts or tabs is instantaneous
const LAB_CACHE = new Map();
const DISCOVERY_CACHE = new Map();

const setBounded = (map, key, val, max = 16) => {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  while (map.size > max) {
    map.delete(map.keys().next().value);
  }
};

const getChartFingerprint = (chartName, chartObj) => {
  const data = chartObj?.data || [];
  const len = data.length;
  const lastRow = data[len - 1] || [];
  const tailSig = lastRow.map((c) => `${c?.openPana || ''}:${c?.val || ''}:${c?.closePana || ''}`).join(',');
  return `${chartName}|${len}|${chartObj?.cols || 7}|${tailSig}`;
};

const QUICK_COMMANDS = [
  'Show only vertical',
  'Show only cross',
  'Show all one-down',
  'Show only exact',
  'Remove arrows',
  'Change color to emerald',
  'Show all patterns'
];

export const SuperAIPatternStudio = React.memo(({ chartName, chartObj, allCharts = {} }) => {
  // 0ms cached O(N) normalized chart
  const chartFp = useMemo(() => getChartFingerprint(chartName, chartObj), [chartName, chartObj]);
  const lab = useMemo(() => {
    const cached = LAB_CACHE.get(chartFp);
    if (cached) return cached;
    const built = normalizeChartForLab(chartName, chartObj);
    setBounded(LAB_CACHE, chartFp, built, 12);
    return built;
  }, [chartFp, chartName, chartObj]);

  // 3 Clean Tabs (no confusing 4-tab + always-open command clutter!)
  const [studioTab, setStudioTab] = useState('patterns'); // 'patterns' | 'analyze' | 'visual'

  // Collapsible drawers + 1-tap Fullscreen Chart toggle (keep mobile super clean!)
  const [showFilters, setShowFilters] = useState(false);
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [showLayersDrawer, setShowLayersDrawer] = useState(false);
  const [isChartExpanded, setIsChartExpanded] = useState(false);

  // Scope & Method controls
  const [scanWindowWeeks, setScanWindowWeeks] = useState(20);
  const [scanRedOnly, setScanRedOnly] = useState(false);
  const [scanCols, setScanCols] = useState([]);
  const [enabledMethods, setEnabledMethods] = useState(DEFAULT_ENABLED_METHODS);
  const [verdictFilter, setVerdictFilter] = useState('all'); // 'all' | 'real_lift' | 'exact'

  // Selected / Expanded Pattern Finding
  const [selectedFindingId, setSelectedFindingId] = useState(null);
  const [expandedFindingId, setExpandedFindingId] = useState(null);

  // Analyzer & Multi-Filter Search State
  const [analyzerInput, setAnalyzerInput] = useState('');
  const [clickedCell, setClickedCell] = useState(null);
  const [analyzerResult, setAnalyzerResult] = useState(null);
  const [searchFilters, setSearchFilters] = useState({
    number: '',
    includeFamily: false,
    digit: '',
    digitPos: 'any',
    colorType: 'all',
    panaType: 'all',
    dateText: '',
    fromWeek: '',
    toWeek: '',
    weekday: '',
    relation: 'all',
    mathExpr: ''
  });
  const [searchResult, setSearchResult] = useState(null);

  // 8-Layer Visibility + Smart Visual Modifier + Full Undo/Redo/Reset/Restore
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  const [visualState, setVisualState] = useState(createInitialVisualState);
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [savedSnapshot, setSavedSnapshot] = useState(null);
  const [cmdInput, setCmdInput] = useState('');
  const [cmdReply, setCmdReply] = useState('');
  const [cmdVerification, setCmdVerification] = useState(null);

  // Tap-2-cells Arrow Connect Mode
  const [connectMode, setConnectMode] = useState(false);
  const [pendingConnectCell, setPendingConnectCell] = useState(null);

  // Chart viewport window
  const [viewRowsCount, setViewRowsCount] = useState(12);
  const [viewAnchorEnd, setViewAnchorEnd] = useState(null);

  // Clean reset when switching charts
  useEffect(() => {
    setSelectedFindingId(null);
    setExpandedFindingId(null);
    setAnalyzerResult(null);
    setSearchResult(null);
    setClickedCell(null);
    setPendingConnectCell(null);
    setConnectMode(false);
    setViewAnchorEnd(null);
    setVisualState(createInitialVisualState());
    setUndoStack([]);
    setRedoStack([]);
    setCmdReply('');
    setCmdVerification(null);
  }, [chartName]);

  // 0ms cached Autonomous Discovery Engine
  const discoveryKey = useMemo(() => {
    const mSig = DISCOVERY_METHODS.map((m) => (enabledMethods[m.id] ? '1' : '0')).join('');
    return `${chartFp}|w=${scanWindowWeeks}|r=${scanRedOnly ? 1 : 0}|c=${scanCols.join(',')}|m=${mSig}`;
  }, [chartFp, scanWindowWeeks, scanRedOnly, scanCols, enabledMethods]);

  const discovery = useMemo(() => {
    const cached = DISCOVERY_CACHE.get(discoveryKey);
    if (cached) return cached;
    const res = runAutonomousDiscovery(lab, {
      enabledMethods,
      lastNWeeks: scanWindowWeeks > 0 ? scanWindowWeeks : null,
      selectedCols: scanCols,
      redOnly: scanRedOnly
    });
    setBounded(DISCOVERY_CACHE, discoveryKey, res, 24);
    return res;
  }, [discoveryKey, lab, enabledMethods, scanWindowWeeks, scanCols, scanRedOnly]);

  // Apply clean UI + visual filters
  const visibleFindings = useMemo(() => {
    return discovery.findings.filter((f) => {
      if (verdictFilter === 'real_lift' && f.statsCheck?.verdict !== 'REAL_LIFT') return false;
      if (verdictFilter === 'exact' && f.exactness !== 'EXACT') return false;
      if (visualState.hideRepeated && f.category === 'repeatsBrackets') return false;
      if (visualState.onlyExact && f.exactness !== 'EXACT') return false;
      if (visualState.directionFilter === 'one_down' && f.stepSign !== 'down') return false;
      if (visualState.directionFilter === 'one_up' && f.stepSign !== 'up') return false;
      if (
        ['vertical', 'horizontal', 'cross', 'diagonal'].includes(visualState.directionFilter) &&
        f.direction !== visualState.directionFilter
      ) {
        return false;
      }
      if (visualState.onlySelectedPattern && selectedFindingId && f.id !== selectedFindingId) return false;
      return true;
    });
  }, [discovery.findings, verdictFilter, visualState, selectedFindingId]);

  const selectedFinding = useMemo(
    () => visibleFindings.find((f) => f.id === selectedFindingId) || visibleFindings[0] || null,
    [visibleFindings, selectedFindingId]
  );

  // Merge active chart annotations cleanly
  const mergedAnnotations = useMemo(() => {
    const list = [];
    if (studioTab === 'analyze' && searchResult?.annotations && showAdvancedSearch) {
      searchResult.annotations.forEach((a) => list.push({ ...a, layerId: a.layerId || 'customRules' }));
    } else if (studioTab === 'analyze' && analyzerResult?.annotations) {
      analyzerResult.annotations.forEach((a) => list.push({ ...a, layerId: a.layerId || 'annotations' }));
    } else if (selectedFinding) {
      (selectedFinding.annotations || []).forEach((a) => {
        list.push({ ...a, layerId: a.layerId || selectedFinding.layerId || 'annotations' });
      });
    }
    (visualState.customAnnotations || []).forEach((a) => list.push(a));
    return list;
  }, [studioTab, analyzerResult, searchResult, showAdvancedSearch, selectedFinding, visualState.customAnnotations]);

  // Chart row window
  const totalChartRows = Math.max(lab.rows, (lab.nextTarget?.r ?? 0) + 1);
  const windowEndRow = viewAnchorEnd !== null ? Math.min(totalChartRows, Math.max(viewRowsCount, viewAnchorEnd)) : totalChartRows;
  const windowStartRow = Math.max(0, windowEndRow - viewRowsCount);

  const jumpToRow = useCallback((rIdx) => {
    if (rIdx === null || rIdx === undefined) return;
    const half = Math.floor(viewRowsCount / 2);
    const targetEnd = Math.min(totalChartRows, Math.max(viewRowsCount, rIdx + half + 2));
    setViewAnchorEnd(targetEnd);
  }, [totalChartRows, viewRowsCount]);

  const handleRunCommand = useCallback((textOverride) => {
    const cmd = typeof textOverride === 'string' ? textOverride : cmdInput;
    if (!cmd.trim()) return;

    const res = applySmartVisualCommand(cmd, visualState, lab, selectedFinding);
    setCmdReply(res.reply);
    setCmdVerification(res.verification || null);
    if (typeof textOverride !== 'string') setCmdInput('');

    if (res.analyzeNumber) {
      setAnalyzerInput(res.analyzeNumber);
      const ana = analyzeNumberMultiPossibility({ input: res.analyzeNumber, lab, allCharts });
      setAnalyzerResult(ana);
      setShowAdvancedSearch(false);
      setStudioTab('analyze');
      if (ana.valid && ana.focusRow !== undefined) jumpToRow(ana.focusRow);
      return;
    }

    if (res.historyOp === 'undo') {
      if (undoStack.length > 0) {
        const prev = undoStack[undoStack.length - 1];
        setRedoStack((r) => [...r, visualState]);
        setUndoStack((u) => u.slice(0, -1));
        setVisualState(prev);
      } else {
        setCmdReply('Nothing to undo.');
      }
      return;
    }
    if (res.historyOp === 'redo') {
      if (redoStack.length > 0) {
        const nxt = redoStack[redoStack.length - 1];
        setUndoStack((u) => [...u, visualState]);
        setRedoStack((r) => r.slice(0, -1));
        setVisualState(nxt);
      } else {
        setCmdReply('Nothing to redo.');
      }
      return;
    }
    if (res.historyOp === 'reset') {
      setSavedSnapshot(visualState);
      setUndoStack((u) => [...u.slice(-20), visualState]);
      setRedoStack([]);
      setVisualState(res.nextState);
      return;
    }
    if (res.historyOp === 'restore') {
      if (savedSnapshot) {
        setUndoStack((u) => [...u.slice(-20), visualState]);
        setVisualState(savedSnapshot);
      } else {
        setCmdReply('No saved snapshot yet.');
      }
      return;
    }
    if (res.historyOp === 'push') {
      setUndoStack((u) => [...u.slice(-20), visualState]);
      setRedoStack([]);
      setVisualState(res.nextState);
      if (res.focusRow !== undefined) jumpToRow(res.focusRow);
    }
  }, [cmdInput, visualState, lab, selectedFinding, allCharts, undoStack, redoStack, savedSnapshot, jumpToRow]);

  const handleCellClick = useCallback(({ r, c, cell }) => {
    if (connectMode) {
      if (!pendingConnectCell) {
        setPendingConnectCell({ r, c, cell });
        setCmdReply(`Start: ${formatCellShort(r, c)} (${cell?.jodi || 'TODAY'}) — tap 2nd cell to connect.`);
        return;
      }
      const a = pendingConnectCell;
      const dr = r - a.r;
      const dc = c - a.c;
      const newAnn = {
        id: `tap_arr_${Date.now()}`,
        type: 'arrow',
        r1: a.r, c1: a.c, part1: 'jodi',
        r2: r, c2: c, part2: 'jodi',
        color: visualState.colorOverride || '#22d3ee',
        layerId: 'annotations',
        label: `Δ(${dr >= 0 ? `+${dr}` : dr}w,${dc >= 0 ? `+${dc}` : dc}d)`
      };
      setUndoStack((u) => [...u.slice(-20), visualState]);
      setRedoStack([]);
      setVisualState((prev) => ({
        ...prev,
        customAnnotations: [...prev.customAnnotations, newAnn],
        lastActionNote: `Connected ${formatCellShort(a.r, a.c)} -> ${formatCellShort(r, c)}`
      }));
      setCmdReply(`Arrow drawn: ${formatCellShort(a.r, a.c)} -> ${formatCellShort(r, c)}`);
      setPendingConnectCell(null);
      setConnectMode(false);
      return;
    }

    if (!cell || (!cell.isComplete && !cell.isLiveOpenOnly)) return;
    setClickedCell(cell);
    const autoQ = lab.kind === 'pana' && cell.openPana ? cell.openPana : cell.jodi;
    setAnalyzerInput(autoQ);
    setShowAdvancedSearch(false);
    const ana = analyzeNumberMultiPossibility({ input: autoQ, clickedCell: cell, lab, allCharts });
    setAnalyzerResult(ana);
    setStudioTab('analyze');
  }, [connectMode, pendingConnectCell, visualState, lab, allCharts]);

  const handleRunAnalyzer = useCallback((valOverride) => {
    const q = typeof valOverride === 'string' ? valOverride : analyzerInput;
    const res = analyzeNumberMultiPossibility({ input: q, clickedCell, lab, allCharts });
    setAnalyzerResult(res);
    setShowAdvancedSearch(false);
    if (res.valid && res.focusRow !== undefined) jumpToRow(res.focusRow);
  }, [analyzerInput, clickedCell, lab, allCharts, jumpToRow]);

  const handleRunSearch = useCallback(() => {
    const res = runAdvancedSearch(lab, searchFilters);
    setSearchResult(res);
    if (res.focusRow !== undefined && res.matches.length > 0) jumpToRow(res.focusRow);
  }, [lab, searchFilters, jumpToRow]);

  const activeFiltersCount =
    (scanWindowWeeks !== 20 ? 1 : 0) +
    (scanRedOnly ? 1 : 0) +
    (scanCols.length > 0 ? 1 : 0) +
    (Object.values(enabledMethods).filter(Boolean).length !== DISCOVERY_METHODS.length ? 1 : 0);

  return (
    <div className="space-y-1.5 sm:space-y-2 text-slate-100">
      {/* 1. CLEAN 3-TAB BAR + COMPACT TELEMETRY (Collapses on 1-tap Full Chart!) */}
      {!isChartExpanded && (
      <div className="bg-slate-950/95 border border-slate-800 rounded-2xl p-2 shadow-xl space-y-2 mx-0.5 sm:mx-0">
        <div className="grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
          {[
            { id: 'patterns', label: 'Patterns', count: visibleFindings.length, Icon: Compass, active: 'bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow' },
            { id: 'analyze', label: 'Analyze', Icon: Crosshair, active: 'bg-gradient-to-r from-sky-400 to-cyan-400 text-slate-950 shadow' },
            { id: 'visual', label: 'Visual', Icon: Wand2, active: 'bg-gradient-to-r from-purple-400 to-pink-400 text-slate-950 shadow' }
          ].map(({ id, label, count, Icon, active }) => (
            <button
              key={id}
              type="button"
              onClick={() => setStudioTab(id)}
              className={`flex items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-xs font-black transition active:scale-95 cursor-pointer ${
                studioTab === id ? active : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
              {count !== undefined && (
                <span className={`text-[9px] font-mono px-1 py-0.5 rounded-md leading-none ${
                  studioTab === id ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}>
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* TAB A: CLEAN DISCOVERED PATTERNS (Compact & Zero-Clutter!) */}
        {studioTab === 'patterns' && (
          <div className="space-y-2">
            {/* Compact Filter Pills Row */}
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1 overflow-x-auto">
                {[
                  { id: 'all', label: `All (${discovery.findings.length})` },
                  { id: 'real_lift', label: `Real Lift (${discovery.realLiftCount || 0})` },
                  { id: 'exact', label: 'Exact Only' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVerdictFilter(opt.id)}
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap cursor-pointer transition ${
                      verdictFilter === opt.id
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-full border cursor-pointer transition ${
                  showFilters || activeFiltersCount > 0
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Filter{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}</span>
              </button>
            </div>

            {/* Collapsible Scope / Days / Methods Drawer (Hidden by default -> clean phone!) */}
            {showFilters && (
              <div className="bg-slate-900/95 border border-slate-800 rounded-xl p-2.5 space-y-2 text-[11px]">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-amber-300 font-black mr-1">Range:</span>
                  {[
                    { v: 8, l: '8w' },
                    { v: 20, l: '20w' },
                    { v: 40, l: '40w' },
                    { v: 0, l: 'Full' }
                  ].map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setScanWindowWeeks(opt.v)}
                      className={`px-2 py-0.5 rounded-lg font-bold border cursor-pointer ${
                        scanWindowWeeks === opt.v
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-slate-950 border-slate-700 text-slate-300'
                      }`}
                    >
                      {opt.l}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setScanRedOnly((v) => !v)}
                    className={`ml-auto px-2 py-0.5 rounded-lg font-bold border cursor-pointer ${
                      scanRedOnly ? 'bg-rose-600 text-white border-rose-400' : 'bg-slate-950 border-slate-700 text-slate-300'
                    }`}
                  >
                    Red Only
                  </button>
                </div>

                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-slate-400 font-bold mr-1">Days:</span>
                  <button
                    type="button"
                    onClick={() => setScanCols([])}
                    className={`px-2 py-0.5 rounded-md font-bold border cursor-pointer ${
                      scanCols.length === 0 ? 'bg-sky-500/25 border-sky-400 text-sky-200' : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    All
                  </button>
                  {Array.from({ length: lab.cols }, (_, c) => {
                    const active = scanCols.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setScanCols((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))}
                        className={`px-2 py-0.5 rounded-md font-bold border cursor-pointer ${
                          active ? 'bg-sky-500/25 border-sky-400 text-sky-200' : 'bg-slate-950 border-slate-800 text-slate-400'
                        }`}
                      >
                        {DAY_SHORT[c]}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 pt-1 border-t border-slate-800">
                  {DISCOVERY_METHODS.map((m) => (
                    <label key={m.id} className="flex items-center gap-1.5 text-[10px] font-bold text-slate-200 cursor-pointer py-0.5">
                      <input
                        type="checkbox"
                        checked={Boolean(enabledMethods[m.id])}
                        onChange={() => setEnabledMethods((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                        className="accent-sky-400"
                      />
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                      <span className="truncate">{m.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Clean Horizontal Swipeable Pattern Cards (Never steals 3 screens on phone!) */}
            {visibleFindings.length === 0 ? (
              <div className="text-center py-3 text-xs text-slate-400 bg-slate-900/70 rounded-xl border border-slate-800">
                No verified patterns match this filter — switch to "All" or widen Range.
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-stretch gap-2 overflow-x-auto pb-1 snap-x">
                  {visibleFindings.slice(0, 14).map((f) => {
                    const isSel = selectedFinding?.id === f.id;
                    const isRealLift = f.statsCheck?.verdict === 'REAL_LIFT';
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setSelectedFindingId(f.id);
                          setExpandedFindingId(null);
                          if (f.focusRow !== undefined) jumpToRow(f.focusRow);
                        }}
                        className={`snap-start shrink-0 w-[225px] sm:w-[275px] text-left rounded-xl border p-2 transition cursor-pointer flex flex-col justify-between gap-1 ${
                          isSel
                            ? 'bg-slate-900 border-amber-400 shadow-lg shadow-amber-500/10'
                            : 'bg-slate-900/70 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                            <span className="text-xs font-black text-white truncate">{f.title}</span>
                          </div>
                          <span
                            className={`text-[9px] font-black px-1.5 py-0.5 rounded-md border shrink-0 ${
                              isRealLift
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                                : f.exactness === 'EXACT'
                                ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {isRealLift ? 'REAL LIFT' : f.exactness}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 line-clamp-2 leading-snug">{f.summary}</p>
                        {f.targetHint && (
                          <div className="text-[10px] font-mono font-bold text-amber-300 truncate">
                            {f.targetHint}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Pattern One-Line Info + Optional Explain Drawer */}
                {selectedFinding && (
                  <div className="bg-slate-900/80 border border-slate-800 rounded-xl px-2.5 py-1.5 text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-200 font-bold truncate">
                        Selected: <span className="text-amber-300">{selectedFinding.title}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedFindingId((cur) => (cur === selectedFinding.id ? null : selectedFinding.id))
                        }
                        className="flex items-center gap-1 text-[10px] font-black text-sky-300 hover:text-white bg-slate-950 border border-slate-700 px-2 py-0.5 rounded-lg shrink-0 cursor-pointer"
                      >
                        <Info className="w-3 h-3" />
                        <span>{expandedFindingId === selectedFinding.id ? 'Hide' : 'Explain'}</span>
                        {expandedFindingId === selectedFinding.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    </div>

                    {expandedFindingId === selectedFinding.id && selectedFinding.explanation && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] font-mono pt-1 border-t border-slate-800">
                        <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                          <span className="text-slate-400 block">Numbers & Locations</span>
                          <span className="text-amber-300">{selectedFinding.explanation.numbers}</span>
                          <span className="text-cyan-300 block">{selectedFinding.explanation.locations}</span>
                        </div>
                        <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                          <span className="text-slate-400 block">Rule & Proof ({selectedFinding.explanation.occurrencesCount}x)</span>
                          <span className="text-emerald-300">{selectedFinding.explanation.rule}</span>
                          <span className="text-slate-300 block">{selectedFinding.explanation.operation}</span>
                        </div>
                        {selectedFinding.statsCheck && (
                          <div className="sm:col-span-2 bg-slate-950 p-2 rounded-lg border border-indigo-500/30 text-slate-200">
                            <span className="text-indigo-300 font-bold">Baseline Check ({selectedFinding.statsCheck.label}): </span>
                            {selectedFinding.statsCheck.note}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB B: SIMPLE NUMBER ANALYZER + COLLAPSIBLE ADVANCED FILTER SEARCH */}
        {studioTab === 'analyze' && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={analyzerInput}
                onChange={(e) => setAnalyzerInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleRunAnalyzer(); }}
                placeholder={lab.kind === 'pana' ? 'Enter Pana (120) or Jodi (69) or tap chart...' : 'Enter Jodi (69) or Digit (5) or tap chart...'}
                className="flex-1 bg-slate-900 border border-sky-500/60 focus:border-sky-300 text-white text-xs sm:text-sm font-mono font-bold px-3 py-2 rounded-xl outline-none"
              />
              <button
                type="button"
                onClick={() => handleRunAnalyzer()}
                className="flex items-center gap-1 px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-400 text-slate-950 font-black text-xs cursor-pointer active:scale-95 shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Analyze</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAdvancedSearch((v) => !v)}
                className={`p-2 rounded-xl border cursor-pointer shrink-0 ${
                  showAdvancedSearch
                    ? 'bg-pink-500/20 border-pink-400 text-pink-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
                title="Advanced Multi-Filter Search"
              >
                <Filter className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Number Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <span className="text-[10px] text-slate-400 font-bold shrink-0">Quick:</span>
              {(lab.kind === 'pana' ? ['120', '456', '149', '69', '54'] : ['69', '93', '54', '08', '88']).map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setAnalyzerInput(ex);
                    handleRunAnalyzer(ex);
                  }}
                  className="text-xs font-mono font-black px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-sky-300 hover:border-sky-400 cursor-pointer shrink-0"
                >
                  {ex}
                </button>
              ))}
            </div>

            {/* Collapsible Advanced Search Filters */}
            {showAdvancedSearch && (
              <div className="bg-slate-900/95 border border-pink-500/40 rounded-xl p-2.5 space-y-2 text-[11px] font-mono">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    value={searchFilters.number}
                    onChange={(e) => setSearchFilters((p) => ({ ...p, number: e.target.value }))}
                    placeholder="Number (69 / 120)"
                    className="bg-slate-950 border border-slate-700 text-white px-2 py-1.5 rounded-lg"
                  />
                  <select
                    value={searchFilters.colorType}
                    onChange={(e) => setSearchFilters((p) => ({ ...p, colorType: e.target.value }))}
                    className="bg-slate-950 border border-slate-700 text-rose-200 px-2 py-1.5 rounded-lg"
                  >
                    <option value="all">All Colors</option>
                    <option value="red">Red Only</option>
                    <option value="twin">Twins</option>
                    <option value="cutpair">Cut Pairs</option>
                  </select>
                  <select
                    value={searchFilters.relation}
                    onChange={(e) => setSearchFilters((p) => ({ ...p, relation: e.target.value }))}
                    className="bg-slate-950 border border-slate-700 text-emerald-200 px-2 py-1.5 rounded-lg"
                  >
                    <option value="all">Any Relation</option>
                    <option value="vert_repeat">Vert Repeat</option>
                    <option value="horiz_repeat">Horiz Repeat</option>
                    <option value="one_up_vert">One-Up Vert</option>
                    <option value="one_down_vert">One-Down Vert</option>
                    <option value="cross_same_tot">Cross Same-Tot</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={searchFilters.mathExpr}
                    onChange={(e) => setSearchFilters((p) => ({ ...p, mathExpr: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleRunSearch(); }}
                    placeholder="Math filter: total=5, diff=3, cn=4"
                    className="flex-1 bg-slate-950 border border-slate-700 text-white px-2.5 py-1.5 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleRunSearch}
                    className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-purple-500 text-white font-black cursor-pointer"
                  >
                    Search
                  </button>
                </div>
                {searchResult && (
                  <div className="space-y-1.5">
                    <div className="text-pink-200 font-bold">{searchResult.summary}</div>
                    {searchResult.matches.length > 0 && (
                      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                        {searchResult.matches.slice(-15).reverse().map(({ cell }, idx) => (
                          <button
                            key={`${cell.key}_${idx}`}
                            type="button"
                            onClick={() => jumpToRow(cell.r)}
                            className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-amber-300 shrink-0 cursor-pointer"
                          >
                            {formatCellShort(cell.r, cell.c)}: {cell.jodi}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Analyzer Output */}
            {analyzerResult && !analyzerResult.valid && (
              <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-700/60 rounded-xl p-2 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{analyzerResult.error}</span>
              </div>
            )}

            {analyzerResult?.valid && !showAdvancedSearch && (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                <div className="text-xs font-black text-sky-200 bg-sky-950/40 border border-sky-500/40 rounded-xl px-2.5 py-1.5">
                  {analyzerResult.headline}
                </div>
                {analyzerResult.findings.map((sec) => (
                  <div key={sec.id} className="bg-slate-900/80 border border-slate-800 rounded-xl p-2 space-y-1">
                    <div className="text-[11px] font-black text-white">{sec.title}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px] font-mono">
                      {sec.items.map((it, idx) => (
                        <div key={idx} className="bg-slate-950 rounded-lg px-2 py-1 border border-slate-800/80">
                          <span className="text-slate-400">{it.label}: </span>
                          <span className="text-slate-100">{it.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB C: SMART VISUAL COMMANDS + 8-LAYER TOGGLES (Only when user wants it!) */}
        {studioTab === 'visual' && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleRunCommand(); }}
                placeholder='Command: "highlight 69", "show only vertical", "remove arrows"...'
                className="flex-1 bg-slate-900 border border-purple-500/50 focus:border-purple-400 text-white text-xs sm:text-sm px-3 py-2 rounded-xl outline-none"
              />
              <button
                type="button"
                onClick={() => handleRunCommand()}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-400 to-pink-400 text-slate-950 font-black text-xs cursor-pointer active:scale-95 shrink-0"
              >
                Apply
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {QUICK_COMMANDS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleRunCommand(q)}
                  className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleRunCommand('zoom out')}
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono font-bold text-slate-300 px-1">{Math.round(visualState.zoomScale * 100)}%</span>
                <button
                  type="button"
                  onClick={() => handleRunCommand('zoom in')}
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                {savedSnapshot && (
                  <button
                    type="button"
                    onClick={() => handleRunCommand('restore previous')}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-950/70 border border-amber-600/60 text-amber-200 text-[11px] font-bold cursor-pointer"
                  >
                    <History className="w-3 h-3" /> Restore
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowLayersDrawer((v) => !v)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-emerald-500/50 text-emerald-300 text-xs font-black cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>8 Layers</span>
                {showLayersDrawer ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>

            {cmdReply && (
              <div className="text-[11px] text-cyan-200 font-mono bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="truncate">{cmdReply}</span>
                {cmdVerification && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-black shrink-0 text-[10px]">
                    {cmdVerification.badge}
                  </span>
                )}
              </div>
            )}

            {showLayersDrawer && (
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {LAYER_DEFINITIONS.map((layer) => {
                  const on = Boolean(layers[layer.id]);
                  return (
                    <button
                      key={layer.id}
                      type="button"
                      disabled={layer.locked}
                      onClick={() => !layer.locked && setLayers((prev) => ({ ...prev, [layer.id]: !prev[layer.id] }))}
                      className={`flex items-center justify-between gap-1.5 p-2 rounded-xl border text-left text-[11px] cursor-pointer ${
                        on ? 'bg-slate-900 border-slate-600 text-white' : 'bg-slate-950 border-slate-800 text-slate-500'
                      }`}
                    >
                      <span className="font-bold truncate">{layer.num}. {layer.name}</span>
                      {on ? <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <EyeOff className="w-3.5 h-3.5 text-slate-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* 2. COMPACT CHART TOOLBAR + EDGE-TO-EDGE FIT-TO-SCREEN VISUAL CHART! */}
      <div className="bg-slate-950 border-y sm:border border-slate-800 rounded-none sm:rounded-2xl px-0.5 py-1.5 sm:p-2 space-y-1.5 shadow-xl">
        <div className="flex items-center justify-between gap-1 px-1 text-[11px] flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-0.5 sm:gap-1">
            <span className="font-mono font-bold text-amber-300 text-[10px] mr-0.5">
              #{windowStartRow + 1}–{windowEndRow}
            </span>
            <button
              type="button"
              onClick={() => setViewAnchorEnd((prev) => Math.max(viewRowsCount, (prev ?? totalChartRows) - Math.max(4, Math.floor(viewRowsCount / 2))))}
              disabled={windowStartRow === 0}
              className="p-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-35 cursor-pointer"
              title="Older weeks"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewAnchorEnd((prev) => Math.min(totalChartRows, (prev ?? totalChartRows) + Math.max(4, Math.floor(viewRowsCount / 2))))}
              disabled={windowEndRow >= totalChartRows}
              className="p-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-35 cursor-pointer"
              title="Newer weeks"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewAnchorEnd(null)}
              className="flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/50 text-amber-200 font-bold text-[10px] cursor-pointer"
              title="Jump to latest weeks"
            >
              <ArrowDownToLine className="w-3 h-3" />
              <span className="hidden sm:inline">Latest</span>
            </button>
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={() => {
                setConnectMode((v) => !v);
                setPendingConnectCell(null);
              }}
              className={`flex items-center gap-0.5 px-1.5 py-1 rounded-lg border text-[10px] font-black cursor-pointer ${
                connectMode
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                  : 'bg-slate-900 border-slate-700 text-cyan-300'
              }`}
              title="Tap 2 cells to connect with an arrow"
            >
              <Link2 className="w-3 h-3" />
              <span>{connectMode ? 'Tap 2' : 'Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleRunCommand('undo')}
              disabled={undoStack.length === 0}
              className="p-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-35 cursor-pointer"
              title="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleRunCommand('redo')}
              disabled={redoStack.length === 0}
              className="p-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-35 cursor-pointer"
              title="Redo"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleRunCommand('reset')}
              className="p-1 rounded-lg bg-rose-950/70 border border-rose-700/60 text-rose-300 cursor-pointer"
              title="Reset visual marks"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <select
              aria-label="Visible rows"
              value={viewRowsCount}
              onChange={(e) => setViewRowsCount(Number(e.target.value))}
              className="bg-slate-900 border border-slate-700 text-sky-300 font-mono font-bold text-[10px] px-1 py-1 rounded-lg cursor-pointer"
            >
              {[10, 12, 20, 30].map((n) => (
                <option key={n} value={n}>{n}w</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsChartExpanded((v) => !v)}
              className={`p-1 rounded-lg border cursor-pointer ${
                isChartExpanded
                  ? 'bg-sky-400 text-slate-950 border-sky-300'
                  : 'bg-slate-900 border-slate-700 text-sky-300'
              }`}
              title={isChartExpanded ? 'Show Pattern Controls' : 'Expand Full Chart'}
            >
              {isChartExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <PatternVisualCanvas
          lab={lab}
          layers={layers}
          annotations={mergedAnnotations}
          visualState={visualState}
          windowStartRow={windowStartRow}
          windowEndRow={windowEndRow}
          connectMode={connectMode}
          pendingConnectCell={pendingConnectCell}
          selectedCellKey={clickedCell?.key || null}
          onCellClick={handleCellClick}
        />
      </div>
    </div>
  );
});
