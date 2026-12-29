import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { useChart, isRedPair } from '../context/ChartContext';
import { queryChart, analyzeCellOrigin } from '../ai/queryEngine';
import {
  processFinderChat,
  scanDrawnCells,
  stripPanaSuffix,
  DAY_NAMES
} from '../ai/finderChatEngine';
import { ChartDrawOverlay, extractCellsFromDrawings } from './ChartDrawOverlay';
import {
  Search, Sparkles, ArrowRight, X, MessageSquare, Send, PenTool, Circle,
  Minus, ArrowUpRight, Eraser, Undo2, Redo2, Trash2, Lock, MousePointer,
  ChevronDown, ChevronUp, ArrowDownToLine, ScanSearch
} from 'lucide-react';

const COL_HEADERS = ['Mo', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];

const PALETTES = [
  { id: 'cyan',    name: 'Cyan',    exact: '#06b6d4', member: '#67e8f9', bg: 'bg-cyan-950',    text: 'text-cyan-300' },
  { id: 'purple',  name: 'Purple',  exact: '#a855f7', member: '#c084fc', bg: 'bg-purple-950',  text: 'text-purple-300' },
  { id: 'emerald', name: 'Emerald', exact: '#10b981', member: '#6ee7b7', bg: 'bg-emerald-950', text: 'text-emerald-300' },
  { id: 'amber',   name: 'Amber',   exact: '#f59e0b', member: '#fcd34d', bg: 'bg-amber-950',   text: 'text-amber-300' },
  { id: 'pink',    name: 'Pink',    exact: '#ec4899', member: '#f472b6', bg: 'bg-pink-950',    text: 'text-pink-300' }
];

const DRAW_COLORS = [
  { hex: '#ef4444', name: 'Red' },
  { hex: '#06b6d4', name: 'Cyan' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#ec4899', name: 'Pink' }
];

const getJodiFamily = (jodiStr) => {
  if (!jodiStr || !/^\d{2}$/.test(jodiStr)) return new Set();
  const o = parseInt(jodiStr[0], 10);
  const c = parseInt(jodiStr[1], 10);
  const cut = (d) => (d + 5) % 10;
  return new Set([
    `${o}${c}`,
    `${cut(o)}${c}`,
    `${o}${cut(c)}`,
    `${cut(o)}${cut(c)}`,
    `${c}${o}`,
    `${cut(c)}${o}`,
    `${c}${cut(o)}`,
    `${cut(c)}${cut(o)}`
  ]);
};

const isHolidayVal = (val) => {
  if (!val) return false;
  const v = val.toUpperCase();
  return v === '*' || v === 'X' || v === '**';
};

/**
 * Memoized locked chart table — isolated from chat typing, toolbar clicks, and pen drags!
 */
const FinderChartTable = React.memo(({
  theadRef,
  visibleRows,
  startRow,
  colsInput,
  rowHeight,
  topPadding,
  bottomPadding,
  isPanaChart,
  density,
  activeMatchMap,
  botCircleMap,
  hoveredPairId,
  selectedPairId,
  spotlightCellKey,
  activeFamilies,
  pressingCell,
  pressProgress,
  isInspectMode,
  onStartPress,
  onCancelPress,
  onCellClick
}) => {
  const getCellFamilyInfo = useCallback((val) => {
    if (!val || activeFamilies.length === 0) return null;
    for (const fam of activeFamilies) {
      if (val === fam.jodi) return { isExact: true, colorObj: fam.colorObj };
      if (fam.familySet.has(val)) return { isExact: false, colorObj: fam.colorObj };
    }
    return null;
  }, [activeFamilies]);

  const jodiFontClass = isPanaChart
    ? density === 'compact'
      ? 'text-xs sm:text-base'
      : density === 'large'
      ? 'text-base sm:text-2xl'
      : 'text-sm sm:text-xl'
    : density === 'compact'
    ? 'text-sm sm:text-lg'
    : density === 'large'
    ? 'text-lg sm:text-3xl'
    : 'text-base sm:text-2xl';

  const panaFontClass =
    density === 'compact'
      ? 'text-[7px] sm:text-[9px]'
      : density === 'large'
      ? 'text-[9px] sm:text-[11px]'
      : 'text-[8px] sm:text-[10px]';

  return (
    <table className="w-full table-fixed beige-chart-table relative z-10">
      <thead ref={theadRef} className="sticky top-0 z-20 shadow-md bg-white border-b-2 border-slate-950">
        <tr>
          <th className="w-10 sm:w-12 py-1 text-center font-black text-slate-950 text-[11px] sm:text-sm border border-slate-950 bg-slate-100">
            #
          </th>
          {Array.from({ length: colsInput }).map((_, cIdx) => (
            <th
              key={cIdx}
              className="py-1 text-center font-black text-slate-950 text-[11px] sm:text-sm border border-slate-950 bg-slate-100"
            >
              {COL_HEADERS[cIdx] || `Col ${cIdx + 1}`}
            </th>
          ))}
        </tr>
      </thead>

      <tbody>
        {topPadding > 0 && (
          <tr>
            <td colSpan={colsInput + 1} style={{ height: `${topPadding}px`, padding: 0, border: 'none' }} />
          </tr>
        )}

        {visibleRows.map((row, relativeRIdx) => {
          const rIdx = startRow + relativeRIdx;
          return (
            <tr key={rIdx} style={{ height: `${rowHeight}px` }}>
              <td className="text-center font-black text-slate-950 text-[11px] sm:text-sm bg-slate-100 border border-slate-950 align-middle px-0.5 select-none">
                {rIdx + 1}
              </td>

              {row.map((cell, cIdx) => {
                const cellKey = `${rIdx}_${cIdx}`;
                const val = cell?.val || '';
                const openPana = (cell?.openPana || '').toString().trim();
                const closePana = (cell?.closePana || '').toString().trim();
                const red = isRedPair(val);
                const holiday = isHolidayVal(val);

                const matchItem = activeMatchMap[cellKey];
                const botCircle = botCircleMap[cellKey];
                const isSpotlight = spotlightCellKey === cellKey;
                const isHoveredPair =
                  matchItem &&
                  matchItem.pairId &&
                  (matchItem.pairId === hoveredPairId || matchItem.pairId === selectedPairId);
                const pColor = matchItem?.color || '#f59e0b';

                const familyInfo = getCellFamilyInfo(val);
                const isFamilyHighlight = !!familyInfo;
                const isBeingPressed = pressingCell === cellKey;

                let cellBg = '#fef9c3';
                let cellBorderColor = '#020617';
                let cellBorderWidth = '1px';
                let cellShadow = 'none';

                if (matchItem) {
                  cellBg = isHoveredPair ? `${pColor}ff` : `${pColor}60`;
                  cellBorderColor = isHoveredPair ? '#000000' : pColor;
                  cellBorderWidth = isHoveredPair ? '3px' : '2px';
                  cellShadow = isHoveredPair
                    ? `0 0 14px ${pColor} inset, 0 0 0 2px #000000`
                    : `0 0 8px ${pColor}70 inset`;
                } else if (isFamilyHighlight) {
                  const fColor = familyInfo.isExact ? familyInfo.colorObj.exact : familyInfo.colorObj.member;
                  cellBg = familyInfo.isExact ? `${fColor}50` : `${fColor}26`;
                  cellBorderColor = fColor;
                  cellBorderWidth = familyInfo.isExact ? '3px' : '2px';
                  cellShadow = `0 0 10px ${fColor}90 inset`;
                } else if (holiday) {
                  cellBg = '#f1f5f9';
                } else if (red) {
                  cellBg = '#fee2e2';
                }

                const circleColor = botCircle?.color || '#ef4444';

                return (
                  <td
                    key={cIdx}
                    onMouseDown={() => isInspectMode && onStartPress(rIdx, cIdx, val)}
                    onMouseUp={onCancelPress}
                    onMouseLeave={onCancelPress}
                    onTouchStart={() => isInspectMode && onStartPress(rIdx, cIdx, val)}
                    onTouchEnd={onCancelPress}
                    onTouchCancel={onCancelPress}
                    onClick={() => isInspectMode && onCellClick(rIdx, cIdx, matchItem)}
                    style={{
                      backgroundColor: cellBg,
                      borderColor: isSpotlight ? '#f59e0b' : cellBorderColor,
                      borderWidth: isSpotlight ? '3px' : cellBorderWidth,
                      boxShadow: isSpotlight
                        ? '0 0 0 3px #f59e0b, 0 0 16px rgba(245,158,11,0.75) inset'
                        : cellShadow
                    }}
                    className={`text-center align-middle font-mono font-black select-none relative ${
                      isInspectMode ? 'cursor-pointer' : ''
                    } ${matchItem || isFamilyHighlight || isSpotlight ? 'z-10' : ''}`}
                  >
                    {isBeingPressed && (
                      <div className="absolute inset-0 bg-cyan-500/30 z-30 flex items-center justify-center pointer-events-none">
                        <span className="text-[10px] font-black text-cyan-950 bg-cyan-300 px-1 rounded shadow">
                          {Math.round(pressProgress)}%
                        </span>
                      </div>
                    )}

                    {isFamilyHighlight && !matchItem && (
                      <div className="absolute top-0.5 right-0.5 z-20 pointer-events-none">
                        <span
                          style={{ backgroundColor: familyInfo.colorObj.exact }}
                          className={`block rounded-full border border-slate-950/80 ${
                            familyInfo.isExact ? 'w-2 h-2' : 'w-1.5 h-1.5'
                          }`}
                        />
                      </div>
                    )}

                    {/* Crisp Bot Circle Indicator (tight fit around Open Pana, Close Pana, or Jodi) */}
                    {botCircle && (
                      <div
                        style={{
                          borderColor: circleColor,
                          boxShadow: `0 0 7px ${circleColor}99`
                        }}
                        className={`pointer-events-none absolute z-20 border-[2.5px] ${
                          botCircle.targetPart === 'openPana' && isPanaChart
                            ? 'inset-y-0.5 left-0.5 w-[31%] rounded-lg bg-red-500/10'
                            : botCircle.targetPart === 'closePana' && isPanaChart
                            ? 'inset-y-0.5 right-0.5 w-[31%] rounded-lg bg-purple-500/10'
                            : 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 sm:w-11 sm:h-11 rounded-full'
                        }`}
                      />
                    )}

                    {matchItem && matchItem.isProjectionCell ? (
                      <div className="flex flex-col items-center justify-center p-0.5 leading-none">
                        <span className="text-[10px] sm:text-xs font-black font-mono tracking-tight text-pink-700 bg-pink-100 px-1 py-0.5 rounded border border-pink-500 shadow-sm">
                          {matchItem.val}
                        </span>
                      </div>
                    ) : isPanaChart ? (
                      <div className="flex items-center justify-between px-0.5 sm:px-1.5 leading-none gap-0.5">
                        <div className={`flex flex-col items-center font-bold text-slate-800 leading-[1.05] w-[28%] ${panaFontClass}`}>
                          {openPana ? openPana.split('').map((d, di) => <span key={di}>{d}</span>) : <span>-</span>}
                        </div>
                        <span
                          className={`${jodiFontClass} font-black font-mono tracking-tighter ${
                            red ? 'red-pair-text' : 'normal-jodi-text'
                          }`}
                        >
                          {val || ''}
                        </span>
                        <div className={`flex flex-col items-center font-bold text-slate-800 leading-[1.05] w-[28%] ${panaFontClass}`}>
                          {closePana ? closePana.split('').map((d, di) => <span key={di}>{d}</span>) : <span>-</span>}
                        </div>
                      </div>
                    ) : (
                      <span
                        className={`${jodiFontClass} font-black font-mono tracking-tighter ${
                          red ? 'red-pair-text' : 'normal-jodi-text'
                        }`}
                      >
                        {val || ''}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          );
        })}

        {bottomPadding > 0 && (
          <tr>
            <td colSpan={colsInput + 1} style={{ height: `${bottomPadding}px`, padding: 0, border: 'none' }} />
          </tr>
        )}
      </tbody>
    </table>
  );
});

export const ChartFinder = () => {
  const { charts = {}, activeChartName, setActiveChartName } = useChart();
  const [selectedChart, setSelectedChart] = useState(
    activeChartName || Object.keys(charts)[0] || 'MAIN BAZAR'
  );

  // Sync automatically if user changes active chart in another tab (Chart / Store)
  useEffect(() => {
    if (activeChartName && charts[activeChartName] && activeChartName !== selectedChart) {
      setSelectedChart(activeChartName);
    }
  }, [activeChartName]);

  // Unified command / search state (single clean input!)
  const [commandInput, setCommandInput] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [hoveredPairId, setHoveredPairId] = useState(null);
  const [selectedPairId, setSelectedPairId] = useState(null);
  const [spotlightCellKey, setSpotlightCellKey] = useState(null);

  // Sequence Total Controls
  const [seqGap, setSeqGap] = useState(0);
  const [seqDirection, setSeqDirection] = useState('both');

  // Projection Modal & Origin Breakdown
  const [selectedProjModal, setSelectedProjModal] = useState(null);
  const [originResult, setOriginResult] = useState(null);

  // Multi-Family Highlight State
  const [activeFamilies, setActiveFamilies] = useState([]);

  // Press-and-Hold Family Gesture
  const [pressingCell, setPressingCell] = useState(null);
  const [pressProgress, setPressProgress] = useState(0);
  const pressTimerRef = useRef(null);
  const progressAnimRef = useRef(null);

  // Refs for scroll & SVG alignment
  const containerRef = useRef(null);
  const tableWrapRef = useRef(null);
  const theadRef = useRef(null);
  const matchesBarRef = useRef(null);
  const chatEndRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [theadHeight, setTheadHeight] = useState(30);

  // Chat State (compact live reply + expandable history drawer)
  const [chatMessages, setChatMessages] = useState([
    {
      role: 'bot',
      text: 'Hi bro! Tenglish or English lo edaina adugu — "54 lo open pana ni circle chey", "twin chupinchu", "open 5", "total 9", or Pen/Circle/Erase tho draw chesi "Scan Drawn" nokku!',
      matches: []
    }
  ]);
  const [showChatHistory, setShowChatHistory] = useState(false);

  // Drawing Studio State + Snapshot History (Full Undo + Redo!)
  const [drawTool, setDrawTool] = useState('inspect'); // inspect | pen | circle | line | arrow | erase
  const [drawColor, setDrawColor] = useState('#ef4444');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [density, setDensity] = useState('normal'); // compact | normal | large
  const [userDrawings, setUserDrawings] = useState([]);
  const [botAnnotations, setBotAnnotations] = useState([]);
  const [historyPast, setHistoryPast] = useState([]);
  const [historyFuture, setHistoryFuture] = useState([]);

  const activeChartObj = charts[selectedChart] || null;
  const grid = activeChartObj ? activeChartObj.data : [];
  const colsInput = activeChartObj ? activeChartObj.cols : 7;

  // Detect Jodi/Pana pairing for the active market so user can toggle in 1 click!
  const chartKeys = useMemo(() => Object.keys(charts), [charts]);
  const baseMarketName = useMemo(() => stripPanaSuffix(selectedChart), [selectedChart]);
  const pairedJodiKey = useMemo(
    () => chartKeys.find((k) => !/\(PANA\)$/i.test(k) && stripPanaSuffix(k) === baseMarketName) || null,
    [chartKeys, baseMarketName]
  );
  const pairedPanaKey = useMemo(
    () => chartKeys.find((k) => /\(PANA\)$/i.test(k) && stripPanaSuffix(k) === baseMarketName) || null,
    [chartKeys, baseMarketName]
  );

  const isPanaChart = useMemo(() => {
    if (/\(PANA\)$/i.test(selectedChart)) return true;
    for (let r = Math.max(0, grid.length - 5); r < grid.length; r++) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      if (row.some((c) => c && ((c.openPana || '').trim() !== '' || (c.closePana || '').trim() !== ''))) {
        return true;
      }
    }
    return false;
  }, [selectedChart, grid]);

  const rowHeight = useMemo(() => {
    if (isPanaChart) return density === 'compact' ? 46 : density === 'large' ? 64 : 54;
    return density === 'compact' ? 32 : density === 'large' ? 46 : 38;
  }, [isPanaChart, density]);

  const switchChart = useCallback((nextKey) => {
    if (!nextKey || !charts[nextKey]) return;
    setSelectedChart(nextKey);
    if (setActiveChartName) setActiveChartName(nextKey);
    setOriginResult(null);
    setSpotlightCellKey(null);
  }, [charts, setActiveChartName]);

  // Snapshot helpers for rock-solid Undo / Redo across Pen, Circle, Line, Arrow, Erase, Clear, and Bot Actions
  const pushSnapshot = useCallback((curUser, curBot) => {
    setHistoryPast((prev) => [...prev.slice(-29), { user: curUser, bot: curBot }]);
    setHistoryFuture([]);
  }, []);

  const handleCommitStroke = useCallback((stroke) => {
    pushSnapshot(userDrawings, botAnnotations);
    setUserDrawings((prev) => [...prev, stroke]);
  }, [pushSnapshot, userDrawings, botAnnotations]);

  const handleEraseHits = useCallback((hitUserIds, hitBotIds) => {
    if (hitUserIds.length === 0 && hitBotIds.length === 0) return;
    pushSnapshot(userDrawings, botAnnotations);
    if (hitUserIds.length > 0) {
      const setU = new Set(hitUserIds);
      setUserDrawings((prev) => prev.filter((d) => !setU.has(d.id)));
    }
    if (hitBotIds.length > 0) {
      const setB = new Set(hitBotIds);
      setBotAnnotations((prev) => prev.filter((b) => !setB.has(b.id)));
    }
  }, [pushSnapshot, userDrawings, botAnnotations]);

  const handleUndo = useCallback(() => {
    setHistoryPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setHistoryFuture((f) => [...f.slice(-29), { user: userDrawings, bot: botAnnotations }]);
      setUserDrawings(last.user);
      setBotAnnotations(last.bot);
      return prev.slice(0, -1);
    });
  }, [userDrawings, botAnnotations]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setHistoryPast((p) => [...p.slice(-29), { user: userDrawings, bot: botAnnotations }]);
      setUserDrawings(next.user);
      setBotAnnotations(next.bot);
      return prev.slice(0, -1);
    });
  }, [userDrawings, botAnnotations]);

  const handleClearDrawings = useCallback(() => {
    if (userDrawings.length === 0 && botAnnotations.length === 0 && !activeSearchQuery) return;
    pushSnapshot(userDrawings, botAnnotations);
    setUserDrawings([]);
    setBotAnnotations([]);
    setActiveSearchQuery('');
    setOriginResult(null);
    setSpotlightCellKey(null);
  }, [pushSnapshot, userDrawings, botAnnotations, activeSearchQuery]);

  // Measure sticky header height for accurate SVG overlay coordinates
  useEffect(() => {
    if (theadRef.current) {
      setTheadHeight(theadRef.current.getBoundingClientRect().height || 30);
    }
  }, [selectedChart, colsInput, isPanaChart, density]);

  useEffect(() => {
    if (showChatHistory && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [chatMessages, showChatHistory]);

  // Candidate Jodis for Projection Modal
  const calculateCandidateChances = useCallback((colIdx, projTotal) => {
    if (projTotal === undefined || projTotal === null || !grid) return [];
    const candidateJodis = [];
    for (let d1 = 0; d1 <= 9; d1++) {
      for (let d2 = 0; d2 <= 9; d2++) {
        if ((d1 + d2) % 10 === projTotal) candidateJodis.push(`${d1}${d2}`);
      }
    }
    const colCountMap = {};
    const totalCountMap = {};
    grid.forEach((row) => {
      if (!row) return;
      row.forEach((cell, c) => {
        const v = cell?.val;
        if (v && /^\d{2}$/.test(v)) {
          totalCountMap[v] = (totalCountMap[v] || 0) + 1;
          if (c === colIdx) colCountMap[v] = (colCountMap[v] || 0) + 1;
        }
      });
    });
    return candidateJodis
      .map((jodi) => {
        const colFreq = colCountMap[jodi] || 0;
        const totalFreq = totalCountMap[jodi] || 0;
        let score = 70 + colFreq * 9 + totalFreq * 3 + (jodi[0] === jodi[1] ? 4 : 0);
        return { jodi, chancePct: Math.min(97, Math.max(52, score)), colFreq, totalFreq };
      })
      .sort((a, b) => b.chancePct - a.chancePct);
  }, [grid]);

  // Family highlight helpers
  const toggleJodiFamily = useCallback((jodiStr) => {
    if (!jodiStr || !/^\d{2}$/.test(jodiStr)) return;
    setActiveFamilies((prev) => {
      if (prev.some((f) => f.jodi === jodiStr)) return prev.filter((f) => f.jodi !== jodiStr);
      if (prev.length >= 5) {
        return [...prev.slice(1), { jodi: jodiStr, familySet: getJodiFamily(jodiStr), colorObj: prev[0].colorObj }];
      }
      const used = new Set(prev.map((f) => f.colorObj.id));
      const colorObj = PALETTES.find((p) => !used.has(p.id)) || PALETTES[prev.length % PALETTES.length];
      return [...prev, { jodi: jodiStr, familySet: getJodiFamily(jodiStr), colorObj }];
    });
  }, []);

  const cancelPressTimer = useCallback(() => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    if (progressAnimRef.current) {
      cancelAnimationFrame(progressAnimRef.current);
      progressAnimRef.current = null;
    }
    setPressingCell(null);
    setPressProgress(0);
  }, []);

  const startPressTimer = useCallback((rIdx, cIdx, cellVal) => {
    if (!cellVal || !/^\d{2}$/.test(cellVal)) return;
    cancelPressTimer();
    setPressingCell(`${rIdx}_${cIdx}`);
    setPressProgress(0);
    const startTime = Date.now();
    const duration = 900;
    const tick = () => {
      const pct = Math.min(100, ((Date.now() - startTime) / duration) * 100);
      setPressProgress(pct);
      if (pct < 100) progressAnimRef.current = requestAnimationFrame(tick);
    };
    progressAnimRef.current = requestAnimationFrame(tick);
    pressTimerRef.current = setTimeout(() => {
      toggleJodiFamily(cellVal);
      cancelPressTimer();
    }, duration);
  }, [cancelPressTimer, toggleJodiFamily]);

  // Relational query engine runs ONLY on submitted `activeSearchQuery` (zero typing lag!)
  const queryResult = useMemo(() => {
    if (!grid || grid.length === 0 || !activeSearchQuery) return { matches: [], isRelational: false };
    return queryChart(grid, activeSearchQuery, { gap: seqGap, direction: seqDirection });
  }, [grid, activeSearchQuery, seqGap, seqDirection]);

  const { matches = [], isRelational = false } = queryResult;

  const matchMap = useMemo(() => {
    const map = {};
    matches.forEach((m) => {
      map[`${m.r}_${m.c}`] = m;
    });
    return map;
  }, [matches]);

  const activeMatchMap = useMemo(() => {
    if (originResult?.matchMap) return { ...matchMap, ...originResult.matchMap };
    return matchMap;
  }, [matchMap, originResult]);

  const botCircleMap = useMemo(() => {
    const map = {};
    botAnnotations.forEach((a) => {
      if (a.type === 'circle' && a.r !== undefined && a.c !== undefined) {
        map[`${a.r}_${a.c}`] = a;
      }
    });
    return map;
  }, [botAnnotations]);

  // Smooth rAF scroll virtualization
  const scrollRafRef = useRef(null);
  const handleScroll = useCallback((e) => {
    const rawTop = e.currentTarget.scrollTop;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const step = Math.max(1, rowHeight * 5);
      const bucketed = Math.floor(rawTop / step) * step;
      setScrollTop((prev) => (prev === bucketed ? prev : bucketed));
    });
  }, [rowHeight]);

  useEffect(() => () => {
    if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
  }, []);

  const scrollToRowIndex = useCallback((rIdx, cIdx = null) => {
    if (containerRef.current && rIdx !== undefined && rIdx >= 0) {
      const targetScroll = Math.max(0, rIdx * rowHeight - 90);
      containerRef.current.scrollTo({ top: targetScroll, behavior: 'smooth' });
      if (cIdx !== null) {
        const key = `${rIdx}_${cIdx}`;
        setSpotlightCellKey(key);
        setTimeout(() => {
          setSpotlightCellKey((cur) => (cur === key ? null : cur));
        }, 2400);
      }
    }
  }, [rowHeight]);

  const handleCellClick = useCallback((rIdx, cIdx, matchItem) => {
    if (matchItem && matchItem.isProjectionCell) {
      const chances = calculateCandidateChances(cIdx, matchItem.nextProjTotal);
      setSelectedProjModal({
        rowNum: rIdx + 1,
        day: DAY_NAMES[cIdx] || `Col ${cIdx + 1}`,
        nextProjTotal: matchItem.nextProjTotal,
        reason: matchItem.reason,
        chances
      });
    } else {
      const res = analyzeCellOrigin(grid, rIdx, cIdx);
      if (res) {
        setOriginResult(res);
        scrollToRowIndex(rIdx, cIdx);
      }
    }
  }, [grid, calculateCandidateChances, scrollToRowIndex]);

  // Execute unified Smart Chat / Search command
  const handleRunCommand = useCallback((overrideMsg) => {
    const text = (overrideMsg !== undefined ? overrideMsg : commandInput).trim();
    if (!text) return;

    const drawnCells = extractCellsFromDrawings({
      userDrawings,
      theadHeight,
      rowHeight,
      colsInput,
      totalRows: grid.length
    });

    const result = processFinderChat({
      message: text,
      charts,
      activeChartKey: selectedChart,
      drawnCells
    });

    setChatMessages((prev) => [
      ...prev.slice(-24),
      { role: 'user', text },
      { role: 'bot', text: result.reply, matches: result.matches || [] }
    ]);

    if (overrideMsg === undefined) setCommandInput('');

    if (result.switchChartKey && result.switchChartKey !== selectedChart && charts[result.switchChartKey]) {
      setSelectedChart(result.switchChartKey);
      if (setActiveChartName) setActiveChartName(result.switchChartKey);
    }

    if (result.searchQuery !== undefined) {
      setActiveSearchQuery(result.searchQuery);
    }

    if (result.annotationMode === 'clear') {
      handleClearDrawings();
    } else if (result.annotationMode === 'undo') {
      handleUndo();
    } else if (result.annotationMode === 'redo') {
      handleRedo();
    } else if (Array.isArray(result.botAnnotations)) {
      pushSnapshot(userDrawings, botAnnotations);
      setBotAnnotations(
        result.annotationMode === 'append'
          ? [...botAnnotations, ...result.botAnnotations]
          : result.botAnnotations
      );
    }

    if (result.runOriginAt) {
      const targetGrid = charts[result.switchChartKey || selectedChart]?.data || grid;
      const origin = analyzeCellOrigin(targetGrid, result.runOriginAt.r, result.runOriginAt.c);
      if (origin) setOriginResult(origin);
    }

    if (result.jumpToRow !== undefined) {
      const firstChip = result.matches?.[0];
      setTimeout(() => scrollToRowIndex(result.jumpToRow, firstChip ? firstChip.c : null), 70);
    }
  }, [
    commandInput, userDrawings, botAnnotations, theadHeight, rowHeight, colsInput,
    grid, charts, selectedChart, setActiveChartName, handleClearDrawings,
    handleUndo, handleRedo, pushSnapshot, scrollToRowIndex
  ]);

  const handleScanDrawn = useCallback(() => {
    const drawnCells = extractCellsFromDrawings({
      userDrawings,
      theadHeight,
      rowHeight,
      colsInput,
      totalRows: grid.length
    });
    const res = scanDrawnCells({ cells: drawnCells, grid, chartKey: selectedChart });
    setChatMessages((prev) => [
      ...prev.slice(-24),
      { role: 'user', text: '✨ Scan my drawn cells' },
      { role: 'bot', text: res.reply, matches: res.matches || [] }
    ]);
    if (res.runOriginAt) {
      const origin = analyzeCellOrigin(grid, res.runOriginAt.r, res.runOriginAt.c);
      if (origin) setOriginResult(origin);
    }
    if (res.jumpToRow !== undefined) {
      scrollToRowIndex(res.jumpToRow, res.runOriginAt?.c ?? null);
    }
  }, [userDrawings, theadHeight, rowHeight, colsInput, grid, selectedChart, scrollToRowIndex]);

  const totalRows = grid.length;
  const { startRow, endRow, topPadding, bottomPadding } = useMemo(() => {
    if (totalRows <= 60) {
      return { startRow: 0, endRow: totalRows, topPadding: 0, bottomPadding: 0 };
    }
    const chunkSize = 18;
    const currentChunk = Math.floor(scrollTop / (chunkSize * rowHeight));
    const startIndex = Math.max(0, (currentChunk - 1) * chunkSize);
    const endIndex = Math.min(totalRows, (currentChunk + 2) * chunkSize);
    return {
      startRow: startIndex,
      endRow: endIndex,
      topPadding: startIndex * rowHeight,
      bottomPadding: (totalRows - endIndex) * rowHeight
    };
  }, [scrollTop, totalRows, rowHeight]);

  const visibleRows = useMemo(() => grid.slice(startRow, endRow), [grid, startRow, endRow]);

  const latestBotMsg = useMemo(() => {
    for (let i = chatMessages.length - 1; i >= 0; i--) {
      if (chatMessages[i].role === 'bot') return chatMessages[i];
    }
    return null;
  }, [chatMessages]);

  const totalMarkedCount = botAnnotations.filter((a) => a.type === 'circle').length + userDrawings.length;

  return (
    <div className="max-w-7xl mx-auto space-y-2.5 p-1.5 sm:p-3 text-slate-100 font-poppins">
      {/* UNIFIED SMART FIND COMMAND COCKPIT (Chart Selector + Jodi/Pana Switch + Tenglish Chat + Search) */}
      <div className="bg-slate-950/95 border border-sky-500/35 rounded-2xl p-2.5 sm:p-3.5 shadow-2xl space-y-2.5">
        {/* ROW 1: Active Market Selector + Instant JODI/PANA Toggle + Chat History Toggle */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-1 min-w-[220px]">
            <div className="bg-gradient-to-tr from-sky-500 via-cyan-500 to-indigo-500 p-2 rounded-xl text-white shadow-md shrink-0">
              <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
              <select
                aria-label="Active Chart"
                value={selectedChart}
                onChange={(e) => switchChart(e.target.value)}
                className="bg-slate-900 border border-sky-500/60 hover:border-sky-400 text-amber-200 text-xs sm:text-sm font-black font-mono px-2.5 py-1.5 rounded-xl outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer max-w-[230px] sm:max-w-[280px] truncate"
              >
                {chartKeys.map((chartKey) => (
                  <option key={chartKey} value={chartKey} className="bg-slate-950 text-white font-bold">
                    {chartKey} ({charts[chartKey]?.data?.length || 0}w)
                  </option>
                ))}
              </select>

              {/* 1-Tap JODI / PANA Quick Switch */}
              {pairedJodiKey && pairedPanaKey && (
                <div className="inline-flex items-center bg-slate-900 p-0.5 rounded-xl border border-slate-700/90 shrink-0">
                  <button
                    onClick={() => switchChart(pairedJodiKey)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition cursor-pointer ${
                      !isPanaChart
                        ? 'bg-sky-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    JODI
                  </button>
                  <button
                    onClick={() => switchChart(pairedPanaKey)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition cursor-pointer ${
                      isPanaChart
                        ? 'bg-purple-500 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    PANA
                  </button>
                </div>
              )}

              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-black text-amber-300 bg-amber-950/60 border border-amber-700/60 px-2 py-1 rounded-lg">
                <Lock className="w-3 h-3" /> Locked
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] font-mono font-bold text-slate-400 bg-slate-900 border border-slate-800 px-2 py-1 rounded-lg">
              {totalRows}w
            </span>
            <button
              onClick={() => setShowChatHistory((v) => !v)}
              className="flex items-center gap-1 text-[10px] font-black bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-800/70 px-2.5 py-1 rounded-lg cursor-pointer transition"
            >
              <span>Chat ({chatMessages.length})</span>
              {showChatHistory ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {/* ROW 2: Unified Smart Ask + Pattern Search Bar */}
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleRunCommand();
                }
              }}
              placeholder='Ask in Tenglish/English: "54 lo open pana circle chey", "twin", "open 5", "sequence totals"...'
              className="w-full pl-9 pr-8 py-2 bg-slate-900 border border-sky-500/60 focus:border-sky-400 rounded-xl text-xs sm:text-sm font-mono text-white placeholder-slate-500 outline-none focus:ring-2 focus:ring-sky-500/30"
            />
            {commandInput && (
              <button
                onClick={() => setCommandInput('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
                title="Clear input"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            onClick={() => handleRunCommand()}
            className="bg-gradient-to-r from-sky-400 to-cyan-400 hover:from-sky-300 hover:to-cyan-300 text-slate-950 font-black px-3.5 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Ask</span>
          </button>
        </div>

        {/* Quick 1-Tap Command Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          {[
            { label: '54 Open Pana', q: '54 lo open pana ni circle chey' },
            { label: 'Twin', q: 'twin chupinchu' },
            { label: 'Red Jodi', q: 'red jodi' },
            { label: 'Sequence Totals', q: 'sequence totals' },
            { label: '03 Family', q: '03 family' },
            { label: 'Scan Latest', q: 'last cell scan chey' },
            { label: 'Clear', q: 'clear' }
          ].map((chip) => (
            <button
              key={chip.label}
              onClick={() => handleRunCommand(chip.q)}
              className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-slate-900 hover:bg-sky-950 text-sky-200 border border-slate-700 hover:border-sky-500/70 whitespace-nowrap transition cursor-pointer shrink-0"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* ROW 3: Compact Latest Bot Reply + Clickable Row Jump Chips (or Full History Drawer) */}
        {showChatHistory ? (
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 max-h-52 overflow-y-auto space-y-2 text-xs font-mono">
            {chatMessages.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[92%] px-3 py-1.5 rounded-xl leading-snug space-y-1.5 ${
                    msg.role === 'user'
                      ? 'bg-sky-600 text-white font-bold rounded-br-none'
                      : 'bg-slate-950 border border-cyan-800/60 text-cyan-100 rounded-bl-none'
                  }`}
                >
                  <div className="whitespace-pre-line">{msg.text}</div>
                  {msg.matches?.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap pt-0.5">
                      {msg.matches.map((m, mi) => (
                        <button
                          key={mi}
                          onClick={() => scrollToRowIndex(m.r, m.c)}
                          className="text-[10px] font-black bg-amber-400/15 hover:bg-amber-400/30 text-amber-200 border border-amber-500/50 px-1.5 py-0.5 rounded-md cursor-pointer transition"
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
        ) : (
          latestBotMsg && (
            <div className="bg-slate-900/80 border border-cyan-900/70 rounded-xl px-3 py-2 text-[11px] font-mono text-cyan-100 space-y-1.5">
              <div className="whitespace-pre-line leading-snug">{latestBotMsg.text}</div>
              {latestBotMsg.matches?.length > 0 && (
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  {latestBotMsg.matches.map((m, mi) => (
                    <button
                      key={mi}
                      onClick={() => scrollToRowIndex(m.r, m.c)}
                      className="text-[10px] font-black bg-amber-400/15 hover:bg-amber-400/30 text-amber-200 border border-amber-500/50 px-2 py-0.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition flex items-center gap-1"
                    >
                      <span>{m.label}</span>
                      <ArrowRight className="w-2.5 h-2.5" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        )}

        {/* Sequence Total Options (only when sequence query is active) */}
        {(activeSearchQuery.toLowerCase().includes('sequence') || activeSearchQuery.toLowerCase().includes('serial total')) && (
          <div className="bg-slate-900 border border-purple-500/50 rounded-xl p-2 flex items-center justify-between flex-wrap gap-2 text-[11px] font-mono">
            <div className="flex items-center gap-1.5">
              <span className="font-black text-purple-300">Gap:</span>
              <button
                onClick={() => setSeqGap((p) => Math.max(0, p - 1))}
                className="w-6 h-6 rounded bg-slate-800 hover:bg-purple-950 border border-slate-700 text-white font-black cursor-pointer"
              >
                -
              </button>
              <span className="w-6 text-center text-amber-300 font-black">{seqGap}</span>
              <button
                onClick={() => setSeqGap((p) => Math.min(5, p + 1))}
                className="w-6 h-6 rounded bg-slate-800 hover:bg-purple-950 border border-slate-700 text-white font-black cursor-pointer"
              >
                +
              </button>
            </div>
            <div className="flex items-center gap-1">
              {['both', 'horizontal', 'vertical'].map((dir) => (
                <button
                  key={dir}
                  onClick={() => setSeqDirection(dir)}
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md capitalize cursor-pointer ${
                    seqDirection === dir ? 'bg-purple-600 text-white' : 'bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {dir}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active Family Highlight Chips */}
        {activeFamilies.length > 0 && (
          <div className="flex items-center justify-between flex-wrap bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 gap-1.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] text-slate-400 font-bold uppercase">Families:</span>
              {activeFamilies.map((fam) => (
                <div
                  key={fam.jodi}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-black font-mono ${fam.colorObj.bg} ${fam.colorObj.text}`}
                  style={{ borderColor: fam.colorObj.exact }}
                >
                  <span>{fam.jodi}</span>
                  <button
                    onClick={() => setActiveFamilies((prev) => prev.filter((f) => f.jodi !== fam.jodi))}
                    className="hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setActiveFamilies([])}
              className="text-[10px] font-bold text-red-400 hover:text-red-300 cursor-pointer"
            >
              Clear Families
            </button>
          </div>
        )}

        {/* Relational Matches Strip (if queryChart returned results) */}
        {matches.length > 0 && (
          <div className="bg-slate-900/90 p-2 rounded-xl border border-slate-800 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-amber-300 font-black uppercase">
                Pattern Matches ({matches.some((m) => m.pairId) ? new Set(matches.map((m) => m.pairId)).size : matches.length})
                {isRelational ? ' • Relational' : ''}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => scrollToRowIndex(matches[0].r, matches[0].c)}
                  className="bg-cyan-950 text-cyan-300 border border-cyan-800 px-2 py-0.5 rounded-md font-bold cursor-pointer"
                >
                  Oldest
                </button>
                <button
                  onClick={() => scrollToRowIndex(matches[matches.length - 1].r, matches[matches.length - 1].c)}
                  className="bg-amber-950 text-amber-300 border border-amber-800 px-2 py-0.5 rounded-md font-bold cursor-pointer"
                >
                  Latest
                </button>
              </div>
            </div>
            <div ref={matchesBarRef} className="flex items-center gap-1 overflow-x-auto py-0.5">
              {matches.slice(-30).map((m, idx) => (
                <button
                  key={idx}
                  onMouseEnter={() => m.pairId && setHoveredPairId(m.pairId)}
                  onMouseLeave={() => setHoveredPairId(null)}
                  onClick={() => {
                    if (m.pairId) setSelectedPairId((p) => (p === m.pairId ? null : m.pairId));
                    scrollToRowIndex(m.r, m.c);
                  }}
                  style={{ backgroundColor: m.color || '#06b6d4', color: '#020617' }}
                  className="text-[10px] font-black font-mono px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap cursor-pointer"
                >
                  R#{m.rowNum} {m.day}: {m.val}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* LOCKED CHART + ZERO-LAG DRAWING STUDIO */}
      <div className="bg-slate-950 p-1.5 sm:p-2 rounded-2xl shadow-2xl space-y-2 border border-slate-800 relative">
        {/* DRAW, ERASE, UNDO/REDO & SCAN DRAWN TOOLBAR */}
        <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 bg-slate-900/95 border border-slate-800 rounded-xl flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            <div className="flex items-center gap-0.5 bg-slate-950 p-0.5 rounded-xl border border-slate-800">
              {[
                { id: 'inspect', label: 'Inspect', Icon: MousePointer },
                { id: 'pen', label: 'Pen', Icon: PenTool },
                { id: 'circle', label: 'Circle', Icon: Circle },
                { id: 'line', label: 'Line', Icon: Minus },
                { id: 'arrow', label: 'Arrow', Icon: ArrowUpRight },
                { id: 'erase', label: 'Erase', Icon: Eraser }
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => setDrawTool(id)}
                  className={`flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg transition cursor-pointer ${
                    drawTool === id
                      ? id === 'erase'
                        ? 'bg-rose-600 text-white shadow'
                        : 'bg-sky-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline sm:inline">{label}</span>
                </button>
              ))}
            </div>

            {/* Color & Stroke Size (visible when Pen/Circle/Line/Arrow active) */}
            {drawTool !== 'inspect' && drawTool !== 'erase' && (
              <div className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-xl border border-slate-800">
                {DRAW_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    onClick={() => setDrawColor(c.hex)}
                    style={{ backgroundColor: c.hex }}
                    className={`w-4 h-4 rounded-full cursor-pointer transition ${
                      drawColor === c.hex ? 'ring-2 ring-white scale-110' : 'opacity-70 hover:opacity-100'
                    }`}
                    title={c.name}
                  />
                ))}
                <span className="w-px h-3.5 bg-slate-800 mx-0.5" />
                <button
                  onClick={() => setStrokeWidth((w) => (w === 3 ? 5 : 3))}
                  className="text-[9px] font-black text-slate-300 hover:text-white px-1 cursor-pointer"
                  title="Toggle thin/bold stroke"
                >
                  {strokeWidth === 3 ? 'Thin' : 'Bold'}
                </button>
              </div>
            )}

            {/* Scan User-Drawn Cells Button */}
            {userDrawings.length > 0 && (
              <button
                onClick={handleScanDrawn}
                className="flex items-center gap-1 text-[10px] font-black px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow cursor-pointer active:scale-95 transition"
                title="Analyze the cells you circled or connected"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                <span>Scan Drawn</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {/* Density S/M/L */}
            <div className="hidden sm:flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[9px] font-black">
              {[
                { id: 'compact', label: 'S' },
                { id: 'normal', label: 'M' },
                { id: 'large', label: 'L' }
              ].map((d) => (
                <button
                  key={d.id}
                  onClick={() => setDensity(d.id)}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    density === d.id ? 'bg-slate-700 text-amber-300' : 'text-slate-500 hover:text-white'
                  }`}
                  title={`Chart zoom: ${d.id}`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <button
              onClick={() => totalRows > 0 && scrollToRowIndex(totalRows - 1)}
              className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 cursor-pointer"
              title="Jump to latest row"
            >
              <ArrowDownToLine className="w-3 h-3" />
              <span className="hidden sm:inline">Latest</span>
            </button>

            <button
              onClick={handleUndo}
              disabled={historyPast.length === 0}
              className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border border-slate-700 cursor-pointer"
              title="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={handleRedo}
              disabled={historyFuture.length === 0}
              className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border border-slate-700 cursor-pointer"
              title="Redo"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={handleClearDrawings}
              disabled={totalMarkedCount === 0 && !activeSearchQuery}
              className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 disabled:opacity-35 text-rose-300 border border-rose-800/70 cursor-pointer"
              title="Clear all marks & drawings"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Tiny helper hint bar */}
        <div className="flex items-center justify-between px-1.5 text-[10px] font-mono text-slate-400">
          <span>
            {drawTool === 'inspect' && 'Tap cell → Pattern Origin • Hold 1s → Family Highlight'}
            {drawTool === 'erase' && '🧽 Erase Mode: Tap or drag over any drawing or bot circle to erase it'}
            {drawTool !== 'inspect' && drawTool !== 'erase' && `✏️ ${drawTool.toUpperCase()} Mode: Drag directly on the locked chart (60fps smooth)`}
          </span>
          {totalMarkedCount > 0 && (
            <span className="text-cyan-400 font-bold">{totalMarkedCount} mark(s)</span>
          )}
        </div>

        {/* VIRTUALIZED LOCKED CHART + ZERO-LAG OVERLAY */}
        <div
          ref={containerRef}
          onScroll={handleScroll}
          className="smooth-scroll-container overflow-y-auto overflow-x-auto max-h-[72vh] border border-slate-800 rounded-xl bg-[#fef9c3] relative"
        >
          <div ref={tableWrapRef} className="w-full min-w-full relative">
            <ChartDrawOverlay
              wrapRef={tableWrapRef}
              drawTool={drawTool}
              drawColor={drawColor}
              strokeWidth={strokeWidth}
              userDrawings={userDrawings}
              botAnnotations={botAnnotations}
              theadHeight={theadHeight}
              rowHeight={rowHeight}
              colsInput={colsInput}
              totalRows={totalRows}
              onCommitStroke={handleCommitStroke}
              onEraseHits={handleEraseHits}
            />

            <FinderChartTable
              theadRef={theadRef}
              visibleRows={visibleRows}
              startRow={startRow}
              colsInput={colsInput}
              rowHeight={rowHeight}
              topPadding={topPadding}
              bottomPadding={bottomPadding}
              isPanaChart={isPanaChart}
              density={density}
              activeMatchMap={activeMatchMap}
              botCircleMap={botCircleMap}
              hoveredPairId={hoveredPairId}
              selectedPairId={selectedPairId}
              spotlightCellKey={spotlightCellKey}
              activeFamilies={activeFamilies}
              pressingCell={pressingCell}
              pressProgress={pressProgress}
              isInspectMode={drawTool === 'inspect'}
              onStartPress={startPressTimer}
              onCancelPress={cancelPressTimer}
              onCellClick={handleCellClick}
            />
          </div>
        </div>

        {/* AI ORIGIN ANALYSIS BREAKDOWN CARD */}
        {originResult && (
          <div className="bg-slate-900 border border-amber-500/60 rounded-2xl p-3 space-y-3 shadow-2xl text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div>
                <h4 className="text-xs sm:text-sm font-black text-amber-400 uppercase font-mono">
                  🎯 Origin Breakdown: Row #{originResult.targetRow} {originResult.targetDay} Jodi "{originResult.targetVal}"
                </h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  Open: <span className="text-cyan-300 font-bold">{originResult.openDigit}</span> | Close:{' '}
                  <span className="text-purple-300 font-bold">{originResult.closeDigit}</span> | Total:{' '}
                  <span className="text-emerald-300 font-bold">{originResult.jodiTotal}</span>
                </p>
              </div>
              <button
                onClick={() => setOriginResult(null)}
                className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 px-2.5 py-1 rounded-lg border border-slate-700 cursor-pointer"
              >
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono">
              <div className="bg-slate-950/90 p-2.5 rounded-xl border border-cyan-500/40 space-y-2">
                <h5 className="text-xs font-black text-cyan-400 uppercase flex justify-between border-b border-slate-800 pb-1">
                  <span>🔓 Open "{originResult.openDigit}" Rules</span>
                  <span className="text-[10px] text-cyan-300">{originResult.openOrigins.length} found</span>
                </h5>
                {originResult.openOrigins.length > 0 ? (
                  <div className="space-y-2 text-[11px]">
                    {originResult.openOrigins.map((orig, idx) => (
                      <div key={idx} className="p-2 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                        <div className="font-bold text-amber-300">#{idx + 1} {orig.title}</div>
                        <div className="text-slate-300 leading-snug">{orig.desc}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic">No direct Open pattern in preceding 6 rows.</div>
                )}
              </div>

              <div className="bg-slate-950/90 p-2.5 rounded-xl border border-purple-500/40 space-y-2">
                <h5 className="text-xs font-black text-purple-400 uppercase flex justify-between border-b border-slate-800 pb-1">
                  <span>🔒 Close "{originResult.closeDigit}" Rules</span>
                  <span className="text-[10px] text-purple-300">{originResult.closeOrigins.length} found</span>
                </h5>
                {originResult.closeOrigins.length > 0 ? (
                  <div className="space-y-2 text-[11px]">
                    {originResult.closeOrigins.map((orig, idx) => (
                      <div key={idx} className="p-2 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                        <div className="font-bold text-amber-300">#{idx + 1} {orig.title}</div>
                        <div className="text-slate-300 leading-snug">{orig.desc}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic">No direct Close pattern in preceding 6 rows.</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* PROJECTION MODAL */}
        {selectedProjModal && (
          <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-3">
            <div className="bg-slate-900 border-2 border-pink-500/80 rounded-2xl max-w-md w-full p-4 space-y-3 shadow-2xl relative">
              <button
                onClick={() => setSelectedProjModal(null)}
                className="absolute top-3 right-3 text-slate-400 hover:text-white bg-slate-800 w-7 h-7 rounded-full flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
              <div>
                <h3 className="text-sm font-black text-pink-300 font-mono">
                  🎯 Target Projection — Row #{selectedProjModal.rowNum} {selectedProjModal.day}
                </h3>
                <p className="text-xs text-slate-300 font-mono">
                  Target Total: <strong className="text-amber-300">{selectedProjModal.nextProjTotal}</strong>
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {selectedProjModal.chances.slice(0, 3).map((item, idx) => (
                  <div key={item.jodi} className="bg-slate-950 border border-pink-500/50 p-2 rounded-xl text-center">
                    <div className="text-[10px] text-amber-300 font-black">#{idx + 1}</div>
                    <div className="text-2xl font-black font-mono text-white">{item.jodi}</div>
                    <div className="text-[10px] font-bold text-emerald-400">{item.chancePct}%</div>
                  </div>
                ))}
              </div>
              <div className="text-[10px] text-cyan-300 font-mono bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                {selectedProjModal.reason}
              </div>
              <button
                onClick={() => setSelectedProjModal(null)}
                className="w-full bg-pink-600 hover:bg-pink-500 text-white font-black py-2 rounded-xl text-xs font-mono cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
