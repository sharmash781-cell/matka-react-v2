// SUPER AI PATTERN STUDIO:
// Autonomous Discovery Engine + Multi-Possibility Number Analyzer + Advanced Multi-Filter Search +
// 8-Layer Interactive Visual Pattern Drawer + Smart Natural-Language Modifier (Undo/Redo/Reset/Restore)
// Works seamlessly on BOTH PANA and JODI charts inside the AI tab!

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Brain, Sparkles, Search, Layers, SlidersHorizontal, Wand2, Undo2, Redo2, RotateCcw,
  ChevronDown, ChevronUp, Eye, EyeOff, ZoomIn, ZoomOut, Link2, Crosshair, Filter,
  CheckCircle2, AlertCircle, History, Compass, X, Play, Info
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

const QUICK_COMMANDS = [
  'Show only vertical',
  'Show only cross',
  'Show all one-down',
  'Show only exact',
  'Hide repeated numbers',
  'Remove arrows',
  'Change color to emerald',
  'Move label right',
  'Make larger',
  'Show all patterns'
];

export const SuperAIPatternStudio = ({ chartName, chartObj, allCharts = {} }) => {
  // Normalize selected chart once per chart change (read-only O(N) indexed structure)
  const lab = useMemo(() => normalizeChartForLab(chartName, chartObj), [chartName, chartObj]);

  // Active sub-workspace inside Super AI Studio
  const [studioTab, setStudioTab] = useState('scanner'); // 'scanner' | 'analyzer' | 'search' | 'layers'

  // Scope & Method controls for Pattern Scanner (Req #3)
  const [scanWindowWeeks, setScanWindowWeeks] = useState(20); // 0 = Full chart, or 8 / 12 / 20 / 40
  const [scanRedOnly, setScanRedOnly] = useState(false);
  const [scanCols, setScanCols] = useState([]); // empty = all weekdays
  const [enabledMethods, setEnabledMethods] = useState(DEFAULT_ENABLED_METHODS);
  const [showMethodToggles, setShowMethodToggles] = useState(false);

  // Selected / Expanded Pattern Finding (Req #7 Explanation Engine)
  const [selectedFindingId, setSelectedFindingId] = useState(null);
  const [expandedFindingIds, setExpandedFindingIds] = useState({});

  // Number Analyzer State (Req #2)
  const [analyzerInput, setAnalyzerInput] = useState('');
  const [clickedCell, setClickedCell] = useState(null);
  const [analyzerResult, setAnalyzerResult] = useState(null);

  // Advanced Multi-Filter Search State (Req #8)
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

  // 8-Layer Visibility State (Req #6)
  const [layers, setLayers] = useState(DEFAULT_LAYERS);

  // Smart Visual Modifier State + Full Undo/Redo/Reset/Restore Stack (Req #5)
  const [visualState, setVisualState] = useState(createInitialVisualState);
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [savedSnapshot, setSavedSnapshot] = useState(null);
  const [cmdInput, setCmdInput] = useState('');
  const [cmdReply, setCmdReply] = useState('Type English / Telugu / Hindi or compound commands: e.g. "highlight 69 and remove arrows", "wed red jodi color emerald"');
  const [cmdVerification, setCmdVerification] = useState(null);

  // Interactive 2-cell draw connect mode
  const [connectMode, setConnectMode] = useState(false);
  const [pendingConnectCell, setPendingConnectCell] = useState(null);

  // Chart viewport window (row range rendered in visual canvas for crisp 60fps SVG alignment)
  const [viewRowsCount, setViewRowsCount] = useState(14);
  const [viewAnchorEnd, setViewAnchorEnd] = useState(null);

  // Reset chart-specific selections cleanly when switching between Jodi/Pana or markets
  useEffect(() => {
    setSelectedFindingId(null);
    setAnalyzerResult(null);
    setSearchResult(null);
    setClickedCell(null);
    setPendingConnectCell(null);
    setViewAnchorEnd(null);
    setVisualState(createInitialVisualState());
    setUndoStack([]);
    setRedoStack([]);
  }, [chartName]);

  // Run Autonomous Discovery Engine (fast <25ms deterministic scan!)
  const discovery = useMemo(() => {
    return runAutonomousDiscovery(lab, {
      enabledMethods,
      lastNWeeks: scanWindowWeeks > 0 ? scanWindowWeeks : null,
      selectedCols: scanCols,
      redOnly: scanRedOnly
    });
  }, [lab, enabledMethods, scanWindowWeeks, scanCols, scanRedOnly]);

  // Apply Smart Visual Modifier filters to discovered findings
  const visibleFindings = useMemo(() => {
    return discovery.findings.filter((f) => {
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
  }, [discovery.findings, visualState, selectedFindingId]);

  const selectedFinding = useMemo(
    () => visibleFindings.find((f) => f.id === selectedFindingId) || visibleFindings[0] || null,
    [visibleFindings, selectedFindingId]
  );

  // Merge active annotations from current tab + custom visual annotations
  const mergedAnnotations = useMemo(() => {
    const list = [];
    if (studioTab === 'analyzer' && analyzerResult?.annotations) {
      analyzerResult.annotations.forEach((a) => list.push({ ...a, layerId: a.layerId || 'annotations' }));
    } else if (studioTab === 'search' && searchResult?.annotations) {
      searchResult.annotations.forEach((a) => list.push({ ...a, layerId: a.layerId || 'customRules' }));
    } else {
      // Scanner or Layers tab: show selected finding's drawings clearly (or top 2 findings if not isolated)
      const sourceFindings = selectedFinding
        ? [selectedFinding]
        : visibleFindings.slice(0, 2);
      sourceFindings.forEach((f) => {
        (f.annotations || []).forEach((a) => {
          list.push({ ...a, layerId: a.layerId || f.layerId || 'annotations' });
        });
      });
    }
    // Always append user's custom drawings/highlights from Smart Visual Modifier
    (visualState.customAnnotations || []).forEach((a) => list.push(a));
    return list;
  }, [studioTab, analyzerResult, searchResult, selectedFinding, visibleFindings, visualState.customAnnotations]);

  // Compute rendered row window [windowStartRow, windowEndRow)
  const totalChartRows = Math.max(lab.rows, (lab.nextTarget?.r ?? 0) + 1);
  const windowEndRow = viewAnchorEnd !== null ? Math.min(totalChartRows, Math.max(viewRowsCount, viewAnchorEnd)) : totalChartRows;
  const windowStartRow = Math.max(0, windowEndRow - viewRowsCount);

  const jumpToRow = useCallback((rIdx) => {
    if (rIdx === null || rIdx === undefined) return;
    const half = Math.floor(viewRowsCount / 2);
    const targetEnd = Math.min(totalChartRows, Math.max(viewRowsCount, rIdx + half + 2));
    setViewAnchorEnd(targetEnd);
  }, [totalChartRows, viewRowsCount]);

  // Execute Smart Visual Modifier command with full Undo/Redo/Reset/Restore stack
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
      setStudioTab('analyzer');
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
      setUndoStack((u) => [...u.slice(-25), visualState]);
      setRedoStack([]);
      setVisualState(res.nextState);
      return;
    }
    if (res.historyOp === 'restore') {
      if (savedSnapshot) {
        setUndoStack((u) => [...u.slice(-25), visualState]);
        setVisualState(savedSnapshot);
      } else {
        setCmdReply('No saved previous analysis snapshot yet.');
      }
      return;
    }
    if (res.historyOp === 'push') {
      setUndoStack((u) => [...u.slice(-25), visualState]);
      setRedoStack([]);
      setVisualState(res.nextState);
      if (res.focusRow !== undefined) jumpToRow(res.focusRow);
    }
  }, [cmdInput, visualState, lab, selectedFinding, allCharts, undoStack, redoStack, savedSnapshot, jumpToRow]);

  // Handle clicking any cell on the chart (either Connect-2-Cells drawing or instant Number Analyzer!)
  const handleCellClick = useCallback(({ r, c, cell }) => {
    if (connectMode) {
      if (!pendingConnectCell) {
        setPendingConnectCell({ r, c, cell });
        setCmdReply(`Selected start cell ${formatCellShort(r, c)} (${cell?.jodi || 'TODAY'}). Now tap target cell to draw arrow!`);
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
      setUndoStack((u) => [...u.slice(-25), visualState]);
      setRedoStack([]);
      setVisualState((prev) => ({
        ...prev,
        customAnnotations: [...prev.customAnnotations, newAnn],
        lastActionNote: `Connected ${formatCellShort(a.r, a.c)} -> ${formatCellShort(r, c)} (${newAnn.label})`
      }));
      setCmdReply(`Connected ${formatCellShort(a.r, a.c)} -> ${formatCellShort(r, c)} (${newAnn.label}).`);
      setPendingConnectCell(null);
      setConnectMode(false);
      return;
    }

    if (!cell || (!cell.isComplete && !cell.isLiveOpenOnly)) return;
    setClickedCell(cell);
    const autoQ = lab.kind === 'pana' && cell.openPana ? cell.openPana : cell.jodi;
    setAnalyzerInput(autoQ);
    const ana = analyzeNumberMultiPossibility({ input: autoQ, clickedCell: cell, lab, allCharts });
    setAnalyzerResult(ana);
    setStudioTab('analyzer');
  }, [connectMode, pendingConnectCell, visualState, lab, allCharts]);

  const handleRunAnalyzer = useCallback((valOverride) => {
    const q = typeof valOverride === 'string' ? valOverride : analyzerInput;
    const res = analyzeNumberMultiPossibility({ input: q, clickedCell, lab, allCharts });
    setAnalyzerResult(res);
    if (res.valid && res.focusRow !== undefined) jumpToRow(res.focusRow);
  }, [analyzerInput, clickedCell, lab, allCharts, jumpToRow]);

  const handleRunSearch = useCallback(() => {
    const res = runAdvancedSearch(lab, searchFilters);
    setSearchResult(res);
    if (res.focusRow !== undefined && res.matches.length > 0) jumpToRow(res.focusRow);
  }, [lab, searchFilters, jumpToRow]);

  const toggleExpandFinding = (id) => {
    setExpandedFindingIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-2.5">
      {/* 1. SUPER AI HEADER & TODAY'S SITUATION TELEMETRY STRIP */}
      <div className="bg-slate-950 border border-indigo-500/50 rounded-2xl p-3 text-slate-100 shadow-2xl space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-cyan-500 text-white shadow-lg shadow-indigo-500/30">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-xs sm:text-sm font-black tracking-wider uppercase text-cyan-200">
                  SUPER AI PATTERN STUDIO
                </h2>
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-md border ${
                  lab.kind === 'pana'
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                    : 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                }`}>
                  {lab.kind.toUpperCase()} MODE
                </span>
              </div>
              <p className="text-[10px] text-slate-400">
                {lab.validCells.length} draws ({lab.rows} wks) • Scanned in {discovery.elapsedMs}ms • Target: <span className="text-amber-300 font-bold">{discovery.stats.nextTargetLabel}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[10px] font-mono flex-wrap">
            <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-black">
              {discovery.activeTodayCount} Active Today
            </span>
            <span className="px-2 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-black">
              {discovery.realLiftCount || 0} Real Lift
            </span>
            {(discovery.coincidenceCount || 0) > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-600 text-slate-300 font-bold">
                {discovery.coincidenceCount} Chance
              </span>
            )}
            <span className="px-2 py-1 rounded-lg bg-purple-500/15 border border-purple-500/40 text-purple-200 font-black">
              {visibleFindings.length} Shown
            </span>
          </div>
        </div>

        {/* 4 STUDIO SUB-TABS */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 border-t border-slate-800/80">
          {[
            { id: 'scanner', label: '1. Live Scanner', Icon: Compass, active: 'bg-amber-500/20 border-amber-400 text-amber-200' },
            { id: 'analyzer', label: '2. Number Analyzer', Icon: Crosshair, active: 'bg-sky-500/20 border-sky-400 text-sky-200' },
            { id: 'search', label: '3. Search & Filters', Icon: Filter, active: 'bg-pink-500/20 border-pink-400 text-pink-200' },
            { id: 'layers', label: '4. Layers & Draw', Icon: Layers, active: 'bg-emerald-500/20 border-emerald-400 text-emerald-200' }
          ].map(({ id, label, Icon, active }) => (
            <button
              key={id}
              type="button"
              onClick={() => setStudioTab(id)}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-black border transition active:scale-95 ${
                studioTab === id
                  ? `${active} shadow-md`
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 2. SMART NATURAL-LANGUAGE VISUAL MODIFIER BAR (Req #5 — Always accessible!) */}
      <div className="bg-slate-950 border border-cyan-500/40 rounded-2xl p-2.5 text-slate-100 shadow-xl space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="p-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 shrink-0">
            <Wand2 className="w-3.5 h-3.5" />
          </div>
          <input
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleRunCommand(); }}
            placeholder='Smart Command: "highlight 69", "connect 69 and 32", "show only vertical", "remove arrows", "change color to emerald"...'
            className="flex-1 bg-slate-900 border border-slate-700 focus:border-cyan-400 text-white text-xs px-3 py-1.5 rounded-xl outline-none"
          />
          <button
            type="button"
            onClick={() => handleRunCommand()}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 font-black text-xs active:scale-95 shrink-0"
          >
            Apply
          </button>
        </div>

        {/* Undo / Redo / Reset / Restore / Connect-2-Cells / Zoom Toolbar */}
        <div className="flex items-center justify-between flex-wrap gap-1.5 text-[10px]">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => handleRunCommand('undo')}
              disabled={undoStack.length === 0}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-40 font-bold"
            >
              <Undo2 className="w-3 h-3" /> Undo ({undoStack.length})
            </button>
            <button
              type="button"
              onClick={() => handleRunCommand('redo')}
              disabled={redoStack.length === 0}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-40 font-bold"
            >
              <Redo2 className="w-3 h-3" /> Redo
            </button>
            <button
              type="button"
              onClick={() => handleRunCommand('reset')}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/70 border border-rose-700/60 text-rose-200 font-bold"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
            {savedSnapshot && (
              <button
                type="button"
                onClick={() => handleRunCommand('restore previous')}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-950/70 border border-amber-600/60 text-amber-200 font-bold"
              >
                <History className="w-3 h-3" /> Restore
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setConnectMode((v) => !v);
                setPendingConnectCell(null);
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border font-bold ${
                connectMode
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-slate-900 border-slate-700 text-cyan-300'
              }`}
            >
              <Link2 className="w-3 h-3" /> {connectMode ? 'Tap 2 Cells...' : 'Draw Arrow'}
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleRunCommand('zoom out')}
              className="p-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono font-bold text-slate-400 px-1">{Math.round(visualState.zoomScale * 100)}%</span>
            <button
              type="button"
              onClick={() => handleRunCommand('zoom in')}
              className="p-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 1-Tap Quick Natural-Language Chips */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {QUICK_COMMANDS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => handleRunCommand(q)}
              className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-cyan-200 transition"
            >
              {q}
            </button>
          ))}
        </div>

        <div className="text-[10px] text-cyan-300/90 font-mono bg-slate-900/80 border border-slate-800 rounded-lg px-2.5 py-1 flex items-center justify-between gap-2">
          <span className="truncate">{cmdReply}</span>
          <div className="flex items-center gap-1 shrink-0">
            {cmdVerification && (
              <span
                className={`px-1.5 py-0.5 rounded font-black ${
                  cmdVerification.ok
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                }`}
              >
                {cmdVerification.badge}
              </span>
            )}
            {visualState.directionFilter !== 'all' && (
              <span className="px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200 font-black">
                Filter: {visualState.directionFilter}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3. TAB-SPECIFIC WORKSPACE PANEL */}

      {/* TAB 1: AUTONOMOUS LIVE SCANNER + EXPLANATION ENGINE */}
      {studioTab === 'scanner' && (
        <div className="bg-slate-950 border border-amber-500/40 rounded-2xl p-3 text-slate-100 shadow-xl space-y-2.5">
          {/* Scope Controls */}
          <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-2">
            <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
              <span className="font-black text-amber-300 uppercase">Scope:</span>
              {[
                { v: 8, l: 'Last 8w' },
                { v: 20, l: 'Last 20w' },
                { v: 40, l: 'Last 40w' },
                { v: 0, l: 'Full Chart' }
              ].map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setScanWindowWeeks(opt.v)}
                  className={`px-2 py-1 rounded-lg font-bold border ${
                    scanWindowWeeks === opt.v
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  {opt.l}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setScanRedOnly((v) => !v)}
                className={`px-2 py-1 rounded-lg font-bold border ${
                  scanRedOnly
                    ? 'bg-red-600 text-white border-red-400'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                Red Only
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowMethodToggles((v) => !v)}
              className="flex items-center gap-1 text-[10px] font-black px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-cyan-300"
            >
              <SlidersHorizontal className="w-3 h-3" />
              Methods ({Object.values(enabledMethods).filter(Boolean).length}/{DISCOVERY_METHODS.length})
            </button>
          </div>

          {/* Weekday Column Scope Picker */}
          <div className="flex items-center gap-1 flex-wrap text-[10px]">
            <span className="text-slate-400 font-bold mr-1">Days:</span>
            <button
              type="button"
              onClick={() => setScanCols([])}
              className={`px-2 py-0.5 rounded-md font-bold border ${
                scanCols.length === 0 ? 'bg-sky-500/25 border-sky-400 text-sky-200' : 'bg-slate-900 border-slate-800 text-slate-400'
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
                  onClick={() =>
                    setScanCols((prev) =>
                      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
                    )
                  }
                  className={`px-2 py-0.5 rounded-md font-bold border ${
                    active ? 'bg-sky-500/25 border-sky-400 text-sky-200' : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}
                >
                  {DAY_SHORT[c]}
                </button>
              );
            })}
          </div>

          {/* Toggleable Individual Discovery Methods */}
          {showMethodToggles && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 p-2 rounded-xl bg-slate-900/90 border border-slate-800">
              {DISCOVERY_METHODS.map((m) => (
                <label
                  key={m.id}
                  className="flex items-center gap-2 text-[10px] font-bold text-slate-200 cursor-pointer p-1 rounded hover:bg-slate-800/70"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(enabledMethods[m.id])}
                    onChange={() =>
                      setEnabledMethods((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                    }
                    className="accent-cyan-400"
                  />
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                  <span className="truncate">{m.label}</span>
                </label>
              ))}
            </div>
          )}

          {/* Discovered Patterns List + Expandable AI Explanation Engine (Req #7) */}
          {visibleFindings.length === 0 ? (
            <div className="text-center py-4 text-xs text-slate-400 bg-slate-900/60 rounded-xl border border-slate-800">
              No verified mathematical patterns match the active scope & filters. (No pattern forced!)
            </div>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {visibleFindings.map((f) => {
                const isSel = selectedFinding?.id === f.id;
                const isExp = Boolean(expandedFindingIds[f.id]);
                return (
                  <div
                    key={f.id}
                    className={`rounded-xl border p-2.5 transition ${
                      isSel
                        ? 'bg-slate-900 border-amber-400/80 shadow-lg shadow-amber-500/10'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div
                      onClick={() => {
                        setSelectedFindingId(f.id);
                        if (f.focusRow !== undefined) jumpToRow(f.focusRow);
                      }}
                      className="cursor-pointer flex items-start justify-between gap-2"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                          <span className="text-xs font-black text-white">{f.title}</span>
                          <span
                            className={`text-[9px] font-black px-1.5 py-0.5 rounded-md ${
                              f.exactness === 'EXACT'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : f.exactness === 'CUT/FAMILY'
                                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                                : 'bg-slate-800 text-slate-300 border border-slate-700'
                            }`}
                          >
                            {f.exactness}
                          </span>
                          <span className="text-[9px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                            {f.badge}
                          </span>
                          {f.statsCheck && (
                            <span
                              className={`text-[9px] font-black px-1.5 py-0.5 rounded-md border ${
                                f.statsCheck.verdict === 'REAL_LIFT'
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                                  : f.statsCheck.verdict === 'WATCH'
                                  ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                                  : f.statsCheck.verdict === 'COINCIDENCE'
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                  : 'bg-slate-800/80 text-slate-400 border-slate-700'
                              }`}
                            >
                              {f.statsCheck.label}
                              {f.statsCheck.zScore !== null ? ` (z=${f.statsCheck.zScore >= 0 ? '+' : ''}${f.statsCheck.zScore})` : ''}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-300 leading-snug">{f.summary}</p>
                        {f.targetHint && (
                          <div className="text-[10px] font-mono font-bold text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg px-2 py-0.5 inline-block mt-0.5">
                            {f.targetHint}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpandFinding(f.id);
                        }}
                        className="shrink-0 flex items-center gap-0.5 text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-sky-300 hover:text-white"
                      >
                        <Info className="w-3 h-3" />
                        <span>Explain</span>
                        {isExp ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    </div>

                    {/* REQUIREMENT #7: EXPANDABLE AI EXPLANATION ENGINE */}
                    {isExp && f.explanation && (
                      <div className="mt-2 pt-2 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] font-mono">
                        <div className="bg-slate-950/90 p-2 rounded-lg border border-slate-800">
                          <span className="text-slate-400 font-bold block">1. What Was Identified:</span>
                          <span className="text-white">{f.explanation.what}</span>
                        </div>
                        <div className="bg-slate-950/90 p-2 rounded-lg border border-slate-800">
                          <span className="text-slate-400 font-bold block">2. Numbers Involved:</span>
                          <span className="text-amber-300">{f.explanation.numbers}</span>
                        </div>
                        <div className="bg-slate-950/90 p-2 rounded-lg border border-slate-800">
                          <span className="text-slate-400 font-bold block">3. Exact Locations:</span>
                          <span className="text-cyan-300">{f.explanation.locations}</span>
                        </div>
                        <div className="bg-slate-950/90 p-2 rounded-lg border border-slate-800">
                          <span className="text-slate-400 font-bold block">4. Rule Applied:</span>
                          <span className="text-emerald-300">{f.explanation.rule}</span>
                        </div>
                        <div className="bg-slate-950/90 p-2 rounded-lg border border-slate-800">
                          <span className="text-slate-400 font-bold block">5. Math Operation:</span>
                          <span className="text-pink-300">{f.explanation.operation}</span>
                        </div>
                        <div className="bg-slate-950/90 p-2 rounded-lg border border-slate-800">
                          <span className="text-slate-400 font-bold block">6. Evidence & Exactness ({f.explanation.occurrencesCount}x):</span>
                          <span className="text-slate-200">{f.explanation.evidence} • <b>{f.explanation.exactness}</b></span>
                        </div>
                        {f.statsCheck && (
                          <div className="sm:col-span-2 bg-slate-950/90 p-2 rounded-lg border border-indigo-500/30">
                            <span className="text-indigo-300 font-bold block">7. Random-Chance Baseline Check ({f.statsCheck.label}):</span>
                            <span className="text-slate-200">{f.statsCheck.note}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MULTI-POSSIBILITY NUMBER ANALYZER (Req #2) */}
      {studioTab === 'analyzer' && (
        <div className="bg-slate-950 border border-sky-500/50 rounded-2xl p-3 text-slate-100 shadow-xl space-y-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={analyzerInput}
              onChange={(e) => setAnalyzerInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleRunAnalyzer(); }}
              placeholder="Enter Panna (120, 456), Jodi (69, 93), Single (5) or click any cell below..."
              className="flex-1 min-w-[200px] bg-slate-900 border border-sky-500/60 focus:border-sky-300 text-white text-xs font-mono font-bold px-3 py-2 rounded-xl outline-none"
            />
            <button
              type="button"
              onClick={() => handleRunAnalyzer()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 text-slate-950 font-black text-xs active:scale-95"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Analyze
            </button>
            <div className="flex items-center gap-1">
              {(lab.kind === 'pana' ? ['120', '456', '149', '69'] : ['69', '93', '40', '88']).map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setAnalyzerInput(ex);
                    handleRunAnalyzer(ex);
                  }}
                  className="text-[10px] font-mono font-black px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-sky-300 hover:border-sky-400"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>

          {analyzerResult && !analyzerResult.valid && (
            <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-700/60 rounded-xl p-2.5 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{analyzerResult.error}</span>
            </div>
          )}

          {analyzerResult?.valid && (
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              <div className="text-xs font-black text-sky-200 bg-sky-950/40 border border-sky-500/40 rounded-xl px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                <span>{analyzerResult.headline}</span>
                <span className="text-[10px] font-mono text-amber-300">{analyzerResult.annotations.length} visual markers drawn on chart</span>
              </div>
              {analyzerResult.findings.map((sec) => (
                <div key={sec.id} className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white">{sec.title}</span>
                    <span
                      className="text-[9px] font-black px-2 py-0.5 rounded-md border"
                      style={{
                        borderColor: `${sec.color}88`,
                        color: sec.color,
                        backgroundColor: `${sec.color}18`
                      }}
                    >
                      {sec.kind}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] font-mono">
                    {sec.items.map((it, idx) => (
                      <div key={idx} className="bg-slate-950/80 border border-slate-800/90 rounded-lg px-2 py-1.5">
                        <span className="text-slate-400 font-bold block">{it.label}</span>
                        <span className="text-slate-100 break-words">{it.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ADVANCED MULTI-FILTER SEARCH (Req #8) */}
      {studioTab === 'search' && (
        <div className="bg-slate-950 border border-pink-500/50 rounded-2xl p-3 text-slate-100 shadow-xl space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono">
            <div>
              <label className="text-pink-300 font-bold block mb-0.5">Number / Panna / Jodi</label>
              <input
                type="text"
                value={searchFilters.number}
                onChange={(e) => setSearchFilters((p) => ({ ...p, number: e.target.value }))}
                placeholder="e.g. 120 or 69"
                className="w-full bg-slate-900 border border-slate-700 text-white px-2 py-1.5 rounded-lg"
              />
            </div>
            <div>
              <label className="text-sky-300 font-bold block mb-0.5">Digit & Position</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  maxLength={1}
                  value={searchFilters.digit}
                  onChange={(e) => setSearchFilters((p) => ({ ...p, digit: e.target.value.replace(/\D/g, '') }))}
                  placeholder="0-9"
                  className="w-11 bg-slate-900 border border-slate-700 text-white px-2 py-1.5 rounded-lg text-center"
                />
                <select
                  value={searchFilters.digitPos}
                  onChange={(e) => setSearchFilters((p) => ({ ...p, digitPos: e.target.value }))}
                  className="flex-1 bg-slate-900 border border-slate-700 text-sky-200 px-1.5 py-1.5 rounded-lg"
                >
                  <option value="any">Any Pos</option>
                  <option value="open">Open</option>
                  <option value="close">Close</option>
                  <option value="d1">Pana D1</option>
                  <option value="d2">Pana D2</option>
                  <option value="d3">Pana D3</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-rose-300 font-bold block mb-0.5">Color / Red / Type</label>
              <div className="flex gap-1">
                <select
                  value={searchFilters.colorType}
                  onChange={(e) => setSearchFilters((p) => ({ ...p, colorType: e.target.value }))}
                  className="flex-1 bg-slate-900 border border-slate-700 text-rose-200 px-1 py-1.5 rounded-lg"
                >
                  <option value="all">All Colors</option>
                  <option value="red">Red Only</option>
                  <option value="twin">Twins (00..99)</option>
                  <option value="cutpair">Cut Pairs</option>
                  <option value="standard">Non-Red</option>
                </select>
                {lab.kind === 'pana' && (
                  <select
                    value={searchFilters.panaType}
                    onChange={(e) => setSearchFilters((p) => ({ ...p, panaType: e.target.value }))}
                    className="w-14 bg-slate-900 border border-slate-700 text-amber-200 px-1 py-1.5 rounded-lg"
                  >
                    <option value="all">All</option>
                    <option value="SP">SP</option>
                    <option value="DP">DP</option>
                    <option value="TP">TP</option>
                  </select>
                )}
              </div>
            </div>
            <div>
              <label className="text-emerald-300 font-bold block mb-0.5">Relationship Filter</label>
              <select
                value={searchFilters.relation}
                onChange={(e) => setSearchFilters((p) => ({ ...p, relation: e.target.value }))}
                className="w-full bg-slate-900 border border-slate-700 text-emerald-200 px-1.5 py-1.5 rounded-lg"
              >
                <option value="all">Any Relationship</option>
                <option value="vert_repeat">Vertical Repeat (-1w)</option>
                <option value="horiz_repeat">Horizontal Bracket</option>
                <option value="one_up_vert">One-Up (+1) Vertical</option>
                <option value="one_down_vert">One-Down (-1) Vertical</option>
                <option value="cross_same_tot">Cross Same-Total</option>
                {lab.kind === 'pana' && <option value="djt_hit">2x(Jodi+Total) Hit</option>}
              </select>
            </div>
            <div>
              <label className="text-amber-300 font-bold block mb-0.5">Week Range (From-To)</label>
              <div className="flex gap-1">
                <input
                  type="number"
                  value={searchFilters.fromWeek}
                  onChange={(e) => setSearchFilters((p) => ({ ...p, fromWeek: e.target.value }))}
                  placeholder="1"
                  className="w-1/2 bg-slate-900 border border-slate-700 text-white px-2 py-1.5 rounded-lg"
                />
                <input
                  type="number"
                  value={searchFilters.toWeek}
                  onChange={(e) => setSearchFilters((p) => ({ ...p, toWeek: e.target.value }))}
                  placeholder={String(lab.rows)}
                  className="w-1/2 bg-slate-900 border border-slate-700 text-white px-2 py-1.5 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="text-purple-300 font-bold block mb-0.5">Date / Weekday</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={searchFilters.dateText}
                  onChange={(e) => setSearchFilters((p) => ({ ...p, dateText: e.target.value }))}
                  placeholder="12/2026"
                  className="w-1/2 bg-slate-900 border border-slate-700 text-white px-2 py-1.5 rounded-lg"
                />
                <select
                  value={searchFilters.weekday}
                  onChange={(e) => setSearchFilters((p) => ({ ...p, weekday: e.target.value }))}
                  className="w-1/2 bg-slate-900 border border-slate-700 text-purple-200 px-1 py-1.5 rounded-lg"
                >
                  <option value="">All Days</option>
                  {Array.from({ length: lab.cols }, (_, c) => (
                    <option key={c} value={c}>{DAY_SHORT[c]}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="col-span-2">
              <label className="text-cyan-300 font-bold block mb-0.5">Custom Math Filter (e.g. total=5, diff=3, d1+d2=7, 2jt=145)</label>
              <div className="flex gap-1.5 items-center">
                <input
                  type="text"
                  value={searchFilters.mathExpr}
                  onChange={(e) => setSearchFilters((p) => ({ ...p, mathExpr: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleRunSearch(); }}
                  placeholder="total=5 or cn=4 or 2jt=145"
                  className="flex-1 bg-slate-900 border border-slate-700 text-white px-2.5 py-1.5 rounded-lg"
                />
                <label className="flex items-center gap-1 text-[10px] text-slate-300 shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={searchFilters.includeFamily}
                    onChange={(e) => setSearchFilters((p) => ({ ...p, includeFamily: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  +Fam
                </label>
                <button
                  type="button"
                  onClick={handleRunSearch}
                  className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-purple-600 text-white font-black text-xs active:scale-95"
                >
                  Search
                </button>
              </div>
            </div>
          </div>

          {searchResult && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-pink-200 bg-pink-950/40 border border-pink-500/40 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                <span>{searchResult.summary}</span>
                <span className="text-[10px] text-slate-400">Tap any match to jump & draw</span>
              </div>
              {searchResult.matches.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap max-h-28 overflow-y-auto">
                  {searchResult.matches.slice(-30).reverse().map(({ cell, relLink }, idx) => (
                    <button
                      key={`${cell.key}_${idx}`}
                      type="button"
                      onClick={() => jumpToRow(cell.r)}
                      className="text-[10px] font-mono font-bold px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-pink-400 text-slate-200"
                    >
                      {formatCellShort(cell.r, cell.c)}: <span className="text-amber-300">{cell.openPana ? `${cell.openPana}-${cell.jodi}-${cell.closePana}` : cell.jodi}</span>
                      {relLink && <span className="text-emerald-300 ml-1">[{relLink.label}]</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: 8-LAYER INDEPENDENT ANALYSIS CONTROL PANEL (Req #6) */}
      {studioTab === 'layers' && (
        <div className="bg-slate-950 border border-emerald-500/50 rounded-2xl p-3 text-slate-100 shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
              8-Layer Independent Chart Analysis Stack (Original Chart Never Modified)
            </span>
            <button
              type="button"
              onClick={() => setLayers(DEFAULT_LAYERS)}
              className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
            >
              Enable All
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {LAYER_DEFINITIONS.map((layer) => {
              const on = Boolean(layers[layer.id]);
              return (
                <button
                  key={layer.id}
                  type="button"
                  disabled={layer.locked}
                  onClick={() => !layer.locked && setLayers((prev) => ({ ...prev, [layer.id]: !prev[layer.id] }))}
                  className={`flex items-center justify-between gap-2 p-2 rounded-xl border text-left transition ${
                    on
                      ? 'bg-slate-900 border-slate-600 text-white'
                      : 'bg-slate-950 border-slate-800/70 text-slate-500'
                  } ${layer.locked ? 'opacity-90 cursor-default' : 'cursor-pointer hover:border-slate-500'}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-5 h-5 rounded-lg flex items-center justify-center text-[10px] font-black text-slate-950 shrink-0"
                      style={{ backgroundColor: on ? layer.color : '#334155' }}
                    >
                      {layer.num}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-black truncate">{layer.name}</div>
                      <div className="text-[9px] text-slate-400 truncate">{layer.desc}</div>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {on ? <Eye className="w-4 h-4 text-emerald-400" /> : <EyeOff className="w-4 h-4 text-slate-600" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. LIVE VISUAL CHART VIEWPORT CONTROLS + 8-LAYER SVG CANVAS (Req #4) */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl p-2.5 space-y-2 shadow-xl">
        <div className="flex items-center justify-between flex-wrap gap-2 text-[10px] text-slate-300">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-black text-amber-300 uppercase">Visual Chart:</span>
            <span className="font-mono text-slate-400">
              Weeks #{windowStartRow + 1}–#{windowEndRow} of {totalChartRows}
            </span>
            <button
              type="button"
              onClick={() => setViewAnchorEnd((prev) => Math.max(viewRowsCount, (prev ?? totalChartRows) - Math.max(4, Math.floor(viewRowsCount / 2))))}
              disabled={windowStartRow === 0}
              className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 disabled:opacity-35 font-bold hover:text-white"
            >
              ↑ Older
            </button>
            <button
              type="button"
              onClick={() => setViewAnchorEnd((prev) => Math.min(totalChartRows, (prev ?? totalChartRows) + Math.max(4, Math.floor(viewRowsCount / 2))))}
              disabled={windowEndRow >= totalChartRows}
              className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 disabled:opacity-35 font-bold hover:text-white"
            >
              ↓ Newer
            </button>
            <button
              type="button"
              onClick={() => setViewAnchorEnd(null)}
              className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-200 font-bold"
            >
              Latest / Today
            </button>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-slate-500 font-bold">Rows:</span>
            {[10, 14, 24, 40].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setViewRowsCount(n)}
                className={`px-1.5 py-0.5 rounded font-mono font-bold border ${
                  viewRowsCount === n
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                {n}
              </button>
            ))}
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

        <div className="flex items-center justify-between text-[9.5px] text-slate-400 px-1 flex-wrap gap-1">
          <span>Tip: Tap any cell to run Multi-Possibility Number Analyzer, or enable "Draw Arrow" to connect any two cells.</span>
          <span className="text-slate-500">Mathematical & historical chart analysis only — zero fabricated data.</span>
        </div>
      </div>
    </div>
  );
};
