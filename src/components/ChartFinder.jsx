import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { useChart, isRedPair, getChartDisplayName } from '../context/ChartContext';
import { queryChart, analyzeCellOrigin } from '../ai/queryEngine';
import {
  scanDrawnCells,
  stripPanaSuffix,
  describeRecipe,
  DAY_NAMES
} from '../ai/finderChatEngine';
import {
  processHybridFinderChat,
  loadLlmConfig,
  saveLlmConfig,
  LLM_PROVIDERS
} from '../ai/finderLlmBrain';
import { ChartDrawOverlay, extractCellsFromDrawings } from './ChartDrawOverlay';
import {
  loadSavedPatterns,
  savePatternItem,
  deletePatternItem,
  scanSavedPatternsRecent
} from '../utils/savedPatternsStore';
import { exportMarkedChartPng } from '../utils/exportMarkedChart';
import {
  Search, Sparkles, ArrowRight, X, MessageSquare, Send, PenTool, Circle,
  Minus, ArrowUpRight, Eraser, Undo2, Redo2, Trash2, Lock, MousePointer,
  ArrowDownToLine, ScanSearch, Maximize2, Columns, Table, Mic, MicOff, Brain,
  Loader2, Star, Bell, Camera
} from 'lucide-react';

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];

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

const EXTRA_UPCOMING_WEEKS = 8;

const formatDMY = (dt, sep = '/') => {
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}${sep}${mm}${sep}${yyyy}`;
};

const parseDMY = (str = '') => {
  const m = String(str).trim().match(/^(\d{2})([\/\-])(\d{2})\2(\d{4})$/);
  if (!m) return null;
  const d = new Date(parseInt(m[4], 10), parseInt(m[3], 10) - 1, parseInt(m[1], 10));
  return Number.isNaN(d.getTime()) ? null : { date: d, sep: m[2] };
};

const buildUpcomingWeekDates = (dates = [], count = EXTRA_UPCOMING_WEEKS) => {
  if (!Array.isArray(dates) || dates.length === 0) return Array.from({ length: count }, () => '');
  let lastValid = '';
  for (let i = dates.length - 1; i >= 0; i--) {
    if (dates[i] && String(dates[i]).trim()) {
      lastValid = String(dates[i]).trim();
      break;
    }
  }
  const lines = lastValid.split('\n').map((s) => s.trim()).filter(Boolean);
  const startP = parseDMY(lines[0]);
  const endP = parseDMY(lines[lines.length - 1]);
  if (!startP || !endP) return Array.from({ length: count }, () => '');

  const out = [];
  for (let w = 1; w <= count; w++) {
    const s = new Date(startP.date);
    s.setDate(s.getDate() + w * 7);
    const e = new Date(endP.date);
    e.setDate(e.getDate() + w * 7);
    out.push(`${formatDMY(s, startP.sep)}\nTo\n${formatDMY(e, endP.sep)}`);
  }
  return out;
};

const isHolidayVal = (val) => {
  if (!val) return false;
  const v = val.toUpperCase();
  return v === '*' || v === 'X' || v === '**';
};

/**
 * Memoized DPBoss-format locked chart table — BIG, BOLD, zero-lag!
 */
const FinderChartTable = React.memo(({
  theadRef,
  firstDayThRef,
  bannerTitle,
  visibleRows,
  dates,
  hasDateCol,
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

  // Match exact ChartEditor DPBoss fit-to-screen sizes (M = exact ChartEditor match, S = more rows, L = larger)
  const jodiFontClass = isPanaChart
    ? density === 'large'
      ? 'text-[15.5px] sm:text-[26px]'
      : density === 'compact'
      ? 'text-[12px] sm:text-[19px]'
      : '' // uses exact .pana-jodi-input CSS (13.5px mobile / 22px desktop)
    : density === 'large'
    ? 'text-[22px] sm:text-[30px]'
    : density === 'compact'
    ? 'text-[16px] sm:text-[22px]'
    : 'text-[19px] sm:text-[26px]';

  const panaFontClass =
    density === 'large'
      ? 'text-[10.5px] sm:text-[14.5px]'
      : density === 'compact'
      ? 'text-[8.5px] sm:text-[11.5px]'
      : ''; // uses exact .pana-side-digits CSS (9.5px mobile / 13px desktop)

  const totalColSpan = colsInput + 1 + (hasDateCol ? 1 : 0);

  return (
    <div className="w-full relative z-10">
      {/* Classic DPBoss Title Banner */}
      <div
        className={`${
          isPanaChart ? 'bg-[#2b45a2] border-[#1e3a8a]' : 'bg-[#1e3a8a] border-blue-950'
        } text-white text-center font-black py-2 px-2 text-xs sm:text-sm uppercase tracking-wider border-b-2 flex items-center justify-center gap-2`}
      >
        <span>{bannerTitle} {isPanaChart ? 'MATKA PANEL RECORD' : 'JODI CHART RECORD'}</span>
        <span className="inline-flex items-center gap-1 text-[10px] bg-black/30 text-amber-300 px-2 py-0.5 rounded-full border border-amber-400/40">
          <Lock className="w-2.5 h-2.5" /> LOCKED
        </span>
      </div>

      <table className={isPanaChart ? 'pana-chart-table' : 'w-full table-fixed white-chart-table border-collapse'}>
        <thead ref={theadRef} className="sticky top-0 z-20 shadow-md">
          <tr className={`bg-[#fbbf24] text-slate-950 border-b-2 ${isPanaChart ? 'border-[#475569]' : 'border-slate-900'}`}>
            <th
              className={
                isPanaChart
                  ? 'pana-col-num bg-[#f59e0b] text-slate-950 text-[9px] sm:text-xs font-black'
                  : 'w-9 sm:w-12 py-1.5 text-center font-black text-slate-950 text-[10px] sm:text-sm border border-slate-900 bg-[#f59e0b]'
              }
            >
              #
            </th>
            {hasDateCol && (
              <th className="pana-col-date bg-[#fbbf24] text-slate-950 text-[9px] sm:text-xs font-black">
                Date
              </th>
            )}
            {Array.from({ length: colsInput }).map((_, cIdx) => (
              <th
                key={cIdx}
                ref={cIdx === 0 ? firstDayThRef : undefined}
                className={
                  isPanaChart
                    ? 'pana-day-th bg-[#fbbf24] text-slate-950'
                    : 'py-1.5 text-center font-black text-slate-950 text-xs sm:text-base border border-slate-900 bg-[#fbbf24]'
                }
              >
                {COL_HEADERS[cIdx] || `C${cIdx + 1}`}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {topPadding > 0 && (
            <tr>
              <td colSpan={totalColSpan} style={{ height: `${topPadding}px`, padding: 0, border: 'none' }} />
            </tr>
          )}

          {visibleRows.map((row, relativeRIdx) => {
            const rIdx = startRow + relativeRIdx;
            const dateLabel = dates?.[rIdx] || '';
            const defaultRowBg = isPanaChart
              ? rIdx % 2 === 0
                ? '#ffe4c4'
                : '#ffecd6'
              : rIdx % 2 === 0
              ? '#fef3c7'
              : '#fef9c3';

            return (
              <tr key={rIdx} style={{ height: `${rowHeight}px`, backgroundColor: defaultRowBg }}>
                <td
                  className={
                    isPanaChart
                      ? 'pana-cell-num text-slate-950 bg-[#fcd34d] font-black select-none'
                      : 'text-center font-black text-slate-950 text-xs sm:text-sm bg-[#fcd34d] border border-slate-900 align-middle select-none'
                  }
                >
                  {rIdx + 1}
                </td>

                {hasDateCol && (
                  <td
                    className="pana-cell-date text-slate-950 select-none"
                    style={{ backgroundColor: rIdx % 2 === 0 ? '#ffdcb3' : '#ffe6c7' }}
                  >
                    {dateLabel ? (
                      <div className="flex flex-col items-center justify-center">
                        {dateLabel.split('\n').map((line, li) => (
                          <span key={li} className={line.toLowerCase() === 'to' ? 'pana-cell-date-to text-slate-800' : ''}>
                            {line}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[10px] font-bold text-slate-500">—</span>
                    )}
                  </td>
                )}

                {row.slice(0, colsInput).map((cell, cIdx) => {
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

                  let cellBg = defaultRowBg;
                  let cellBorderColor = isPanaChart ? '#475569' : '#0f172a';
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
                  } else if (red && !isPanaChart) {
                    cellBg = '#fee2e2';
                  }

                  const circleColor = botCircle?.color || '#ef4444';
                  const numColorClass = red ? 'text-[#dc2626]' : 'text-slate-950';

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
                          ? '0 0 0 3px #f59e0b, 0 0 18px rgba(245,158,11,0.8) inset'
                          : cellShadow
                      }}
                      className={`text-center align-middle select-none relative ${
                        isInspectMode ? 'cursor-pointer' : ''
                      } ${matchItem || isFamilyHighlight || isSpotlight ? 'z-10' : ''}`}
                    >
                      {isBeingPressed && (
                        <div className="absolute inset-0 bg-cyan-500/35 z-30 flex items-center justify-center pointer-events-none">
                          <span className="text-xs font-black text-cyan-950 bg-cyan-300 px-1.5 py-0.5 rounded shadow">
                            {Math.round(pressProgress)}%
                          </span>
                        </div>
                      )}

                      {isFamilyHighlight && !matchItem && (
                        <div className="absolute top-0.5 right-0.5 z-20 pointer-events-none">
                          <span
                            style={{ backgroundColor: familyInfo.colorObj.exact }}
                            className={`block rounded-full border border-slate-950/80 ${
                              familyInfo.isExact ? 'w-2.5 h-2.5' : 'w-2 h-2'
                            }`}
                          />
                        </div>
                      )}

                      {/* Crisp Bot Circle Highlight */}
                      {botCircle && (
                        <div
                          style={{
                            borderColor: circleColor,
                            boxShadow: `0 0 6px ${circleColor}aa`
                          }}
                          className={`pointer-events-none absolute z-20 border-2 sm:border-[3px] ${
                            botCircle.targetPart === 'openPana' && isPanaChart
                              ? 'inset-y-0.5 left-0 w-[30%] rounded-md bg-red-500/12'
                              : botCircle.targetPart === 'closePana' && isPanaChart
                              ? 'inset-y-0.5 right-0 w-[30%] rounded-md bg-purple-500/12'
                              : 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 sm:w-11 sm:h-11 rounded-full'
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
                        <div className="pana-cell-inner">
                          <div className="pana-side-col">
                            <div className={`pana-side-digits ${panaFontClass} ${numColorClass}`}>
                              {openPana ? openPana.split('').map((d, di) => <span key={di}>{d}</span>) : <span className="opacity-25">-</span>}
                            </div>
                          </div>
                          <div className="pana-jodi-wrap">
                            <span className={`pana-jodi-input ${jodiFontClass} ${numColorClass}`}>
                              {val || ''}
                            </span>
                          </div>
                          <div className="pana-side-col">
                            <div className={`pana-side-digits ${panaFontClass} ${numColorClass}`}>
                              {closePana ? closePana.split('').map((d, di) => <span key={di}>{d}</span>) : <span className="opacity-25">-</span>}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <span className={`${jodiFontClass} font-black font-mono tracking-tight ${numColorClass}`}>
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
              <td colSpan={totalColSpan} style={{ height: `${bottomPadding}px`, padding: 0, border: 'none' }} />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
});

export const ChartFinder = () => {
  const { charts = {}, activeChartName, setActiveChartName } = useChart();
  const [selectedChart, setSelectedChart] = useState(
    activeChartName || Object.keys(charts)[0] || 'MAIN BAZAR'
  );

  // Sync automatically if user changes active chart in Chart / Store tab
  useEffect(() => {
    if (activeChartName && charts[activeChartName] && activeChartName !== selectedChart) {
      setSelectedChart(activeChartName);
    }
  }, [activeChartName]);

  // Responsive viewport tracker so mobile row heights & layouts feel big and natural
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 640 : false));
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // View layout mode: 'split' (Chart + Compact Chat) | 'chart' (Big Full Chart) | 'chat' (Big Full Chat)
  const [viewMode, setViewMode] = useState('split');

  // Unified command / search state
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

  // Refs for scroll & exact SVG alignment
  const containerRef = useRef(null);
  const tableWrapRef = useRef(null);
  const theadRef = useRef(null);
  const firstDayThRef = useRef(null);
  const matchesBarRef = useRef(null);
  const chatEndRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [headerOffsetPx, setHeaderOffsetPx] = useState(68);
  const [dataStartPct, setDataStartPct] = useState(10);

  // Stateful Multi-Turn Chat Session Memory + Messages + AI Brain & Voice State
  const [chatSession, setChatSession] = useState(null);
  const [lastUserCommand, setLastUserCommand] = useState('');
  const [savedPatterns, setSavedPatterns] = useState(() => loadSavedPatterns());
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [todayTriggers, setTodayTriggers] = useState(null);
  const [justSavedToast, setJustSavedToast] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [llmConfig, setLlmConfig] = useState(() => loadLlmConfig());
  const [showLlmModal, setShowLlmModal] = useState(false);
  const [llmDraft, setLlmDraft] = useState(() => loadLlmConfig());
  const [isListening, setIsListening] = useState(false);
  const speechRef = useRef(null);
  const [chatMessages, setChatMessages] = useState([
    {
      role: 'bot',
      text: 'Hi bro! Nenu nee Smart Find Assistant. Step-by-step Tenglish, Telugu, Hindi, or English lo cheppu — nenu gurthu pettukoni continue chesta!\n• "08 family pakkana 3 total chudu" → then "I mean next day ney chudu"\n• "Eppudu 16 Kindha 03 unnaya" / "53 remove chey" / "make it green"',
      matches: [],
      followUps: ['08 family pakkana 3 total chudu', 'Eppudu 16 Kindha 03 unnaya', 'Hot numbers enti?']
    }
  ]);

  // Drawing Studio State + Full Undo/Redo Snapshots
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
  const dates = Array.isArray(activeChartObj?.dates) ? activeChartObj.dates : [];
  const colsInput = activeChartObj ? activeChartObj.cols : 7;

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

  const hasDateCol = isPanaChart && dates.length > 0;
  const displayTitle = getChartDisplayName(selectedChart, activeChartObj);

  // Exact ChartEditor DPBoss row heights (fits 12-14 crisp rows on mobile, zero wasted space!)
  const rowHeight = useMemo(() => {
    if (isPanaChart) {
      if (isMobile) return density === 'compact' ? 46 : density === 'large' ? 62 : 52;
      return density === 'compact' ? 60 : density === 'large' ? 88 : 74;
    }
    if (isMobile) return density === 'compact' ? 36 : density === 'large' ? 52 : 44;
    return density === 'compact' ? 40 : density === 'large' ? 58 : 48;
  }, [isPanaChart, isMobile, density]);

  // Fit 100% to phone & desktop screen width (zero horizontal scrolling, identical to ChartEditor!)
  const chartMinWidthClass = 'w-full';

  // Dynamically measure exact pixel offset from top of wrapper to Row 0, and exact % where Day 0 starts
  useEffect(() => {
    const measure = () => {
      const wrap = tableWrapRef.current;
      const thead = theadRef.current;
      const firstDayTh = firstDayThRef.current;
      if (wrap && thead) {
        const wRect = wrap.getBoundingClientRect();
        const tRect = thead.getBoundingClientRect();
        const headerBottom = tRect.bottom - wRect.top;
        if (headerBottom > 20 && headerBottom < 200) {
          setHeaderOffsetPx(headerBottom);
        }
        if (firstDayTh && wRect.width > 0) {
          const dRect = firstDayTh.getBoundingClientRect();
          const pct = ((dRect.left - wRect.left) / wRect.width) * 100;
          if (pct >= 0 && pct < 45) setDataStartPct(pct);
        }
      }
    };
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [selectedChart, colsInput, isPanaChart, hasDateCol, density, viewMode, isMobile]);

  useEffect(() => {
    if (viewMode === 'chat' && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [chatMessages, viewMode]);

  const switchChart = useCallback((nextKey) => {
    if (!nextKey || !charts[nextKey]) return;
    setSelectedChart(nextKey);
    if (setActiveChartName) setActiveChartName(nextKey);
    setOriginResult(null);
    setSpotlightCellKey(null);
    setChatSession(null);
  }, [charts, setActiveChartName]);

  // Snapshot Undo / Redo helpers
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
    if (userDrawings.length === 0 && botAnnotations.length === 0 && !activeSearchQuery && !chatSession) return;
    pushSnapshot(userDrawings, botAnnotations);
    setUserDrawings([]);
    setBotAnnotations([]);
    setActiveSearchQuery('');
    setOriginResult(null);
    setSpotlightCellKey(null);
    setChatSession(null);
  }, [pushSnapshot, userDrawings, botAnnotations, activeSearchQuery, chatSession]);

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
        const score = 70 + colFreq * 9 + totalFreq * 3 + (jodi[0] === jodi[1] ? 4 : 0);
        return { jodi, chancePct: Math.min(97, Math.max(52, score)), colFreq, totalFreq };
      })
      .sort((a, b) => b.chancePct - a.chancePct);
  }, [grid]);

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
    if (rIdx === undefined || rIdx < 0) return;
    // If user clicked a jump chip while in Full Chat mode, flip back to Split so they immediately see the cell!
    if (viewMode === 'chat') setViewMode('split');
    setTimeout(() => {
      if (containerRef.current) {
        const targetScroll = Math.max(0, rIdx * rowHeight - 90);
        containerRef.current.scrollTo({ top: targetScroll, behavior: 'smooth' });
      }
      if (cIdx !== null) {
        const key = `${rIdx}_${cIdx}`;
        setSpotlightCellKey(key);
        setTimeout(() => {
          setSpotlightCellKey((cur) => (cur === key ? null : cur));
        }, 2500);
      }
    }, viewMode === 'chat' ? 120 : 20);
  }, [rowHeight, viewMode]);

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

  const handleRunCommand = useCallback(async (overrideMsg, overrideChartKey = null) => {
    const text = (overrideMsg !== undefined ? overrideMsg : commandInput).trim();
    if (!text || isAiThinking) return;

    if (overrideMsg === undefined) setCommandInput('');
    setLastUserCommand(text);

    const effectiveChartKey = overrideChartKey && charts[overrideChartKey] ? overrideChartKey : selectedChart;
    if (overrideChartKey && charts[overrideChartKey] && overrideChartKey !== selectedChart) {
      setSelectedChart(overrideChartKey);
      if (setActiveChartName) setActiveChartName(overrideChartKey);
    }

    const drawnCells = extractCellsFromDrawings({
      userDrawings,
      theadHeight: headerOffsetPx,
      rowHeight,
      colsInput,
      totalRows: grid.length,
      numColPct: dataStartPct
    });

    const needsAsyncAi = Boolean(llmConfig.enabled && llmConfig.apiKey);
    if (needsAsyncAi) setIsAiThinking(true);

    let result;
    try {
      result = await processHybridFinderChat({
        message: text,
        charts,
        activeChartKey: effectiveChartKey,
        drawnCells,
        session: overrideChartKey ? null : chatSession,
        recentMessages: chatMessages
      });
    } finally {
      if (needsAsyncAi) setIsAiThinking(false);
    }

    setChatMessages((prev) => [
      ...prev.slice(-30),
      { role: 'user', text },
      {
        role: 'bot',
        text: result.reply,
        matches: result.matches || [],
        followUps: result.followUps || [],
        engineUsed: result.engineUsed
      }
    ]);

    if (result.nextSession !== undefined) {
      setChatSession(result.nextSession);
    }

    if (result.switchChartKey && result.switchChartKey !== selectedChart && charts[result.switchChartKey]) {
      setSelectedChart(result.switchChartKey);
      if (setActiveChartName) setActiveChartName(result.switchChartKey);
    }

    if (result.searchQuery !== undefined) {
      setActiveSearchQuery(result.searchQuery);
    }

    if (result.annotationMode === 'clear') {
      handleClearDrawings();
    } else if (result.annotationMode === 'recolor' && result.recolorHex) {
      pushSnapshot(userDrawings, botAnnotations);
      setBotAnnotations((prev) => prev.map((a) => ({ ...a, color: result.recolorHex })));
    } else if (result.annotationMode === 'remove_lines') {
      pushSnapshot(userDrawings, botAnnotations);
      setBotAnnotations((prev) => prev.filter((a) => a.type !== 'line'));
    } else if (result.annotationMode === 'remove_user_drawings') {
      pushSnapshot(userDrawings, botAnnotations);
      setUserDrawings([]);
    } else if (result.annotationMode === 'remove_bot_only') {
      pushSnapshot(userDrawings, botAnnotations);
      setBotAnnotations([]);
      setActiveSearchQuery('');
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

    if (result.jumpToRow !== undefined && viewMode !== 'chat') {
      const firstChip = result.matches?.[0];
      setTimeout(() => scrollToRowIndex(result.jumpToRow, firstChip ? firstChip.c : null), 80);
    }
  }, [
    commandInput, isAiThinking, llmConfig, userDrawings, botAnnotations, headerOffsetPx, rowHeight,
    colsInput, dataStartPct, grid, charts, selectedChart, chatSession, chatMessages, setActiveChartName,
    handleClearDrawings, handleUndo, handleRedo, pushSnapshot, scrollToRowIndex, viewMode
  ]);

  // Voice-to-Text Input (Telugu / Hindi / Indian English)
  const toggleVoiceInput = useCallback(() => {
    const SpeechRec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SpeechRec) {
      setChatMessages((prev) => [
        ...prev.slice(-30),
        { role: 'bot', text: 'Bro, ee browser/WebView lo Voice Mic support ledu — direct keyboard Mic or typing use cheyachu!' }
      ]);
      return;
    }
    if (isListening && speechRef.current) {
      try { speechRef.current.stop(); } catch (_) {}
      setIsListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    speechRef.current = rec;
    setIsListening(true);
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || '';
      setIsListening(false);
      if (spoken.trim()) {
        setCommandInput(spoken.trim());
        handleRunCommand(spoken.trim());
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    try { rec.start(); } catch (_) { setIsListening(false); }
  }, [isListening, handleRunCommand]);

  const handleScanDrawn = useCallback(() => {
    const drawnCells = extractCellsFromDrawings({
      userDrawings,
      theadHeight: headerOffsetPx,
      rowHeight,
      colsInput,
      totalRows: grid.length,
      numColPct: dataStartPct
    });
    const res = scanDrawnCells({ cells: drawnCells, grid, chartKey: selectedChart });
    setChatMessages((prev) => [
      ...prev.slice(-30),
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
  }, [userDrawings, headerOffsetPx, rowHeight, colsInput, dataStartPct, grid, selectedChart, scrollToRowIndex]);

  // Append 8 upcoming empty week rows at the bottom so the latest week scrolls clear above bottom nav & supports future drawing
  const displayGrid = useMemo(() => {
    if (!grid || grid.length === 0) return [];
    const emptyRow = () =>
      Array.from({ length: colsInput }, () => (isPanaChart ? { openPana: '', val: '', closePana: '' } : { val: '' }));
    return [...grid, ...Array.from({ length: EXTRA_UPCOMING_WEEKS }, emptyRow)];
  }, [grid, colsInput, isPanaChart]);

  const displayDates = useMemo(() => {
    if (!hasDateCol) return dates;
    return [...dates, ...buildUpcomingWeekDates(dates, EXTRA_UPCOMING_WEEKS)];
  }, [dates, hasDateCol]);

  const totalRows = displayGrid.length;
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

  const visibleRows = useMemo(() => displayGrid.slice(startRow, endRow), [displayGrid, startRow, endRow]);

  const latestBotMsg = useMemo(() => {
    for (let i = chatMessages.length - 1; i >= 0; i--) {
      if (chatMessages[i].role === 'bot') return chatMessages[i];
    }
    return null;
  }, [chatMessages]);

  const totalMarkedCount = botAnnotations.filter((a) => a.type === 'circle').length + userDrawings.length;

  const handleSaveCurrentPattern = useCallback(() => {
    const queryToSave = lastUserCommand || describeRecipe(chatSession?.recipe) || '';
    if (!queryToSave) return;
    const label = describeRecipe(chatSession?.recipe) || queryToSave;
    const next = savePatternItem({ name: label, query: queryToSave });
    setSavedPatterns(next);
    setJustSavedToast(true);
    setTimeout(() => setJustSavedToast(false), 1800);
  }, [lastUserCommand, chatSession]);

  const handleScanTodayTriggers = useCallback(() => {
    const found = scanSavedPatternsRecent({ patterns: savedPatterns, charts, recentWeeks: 2 });
    setTodayTriggers(found);
  }, [savedPatterns, charts]);

  const handleExportChartImage = useCallback(async () => {
    if (!displayGrid.length) return;
    setExportStatus('Saving...');
    try {
      const containerTop = containerRef.current?.scrollTop || 0;
      const visibleFirstRow = Math.max(0, Math.floor(containerTop / Math.max(1, rowHeight)));
      const visibleCount = Math.min(16, Math.max(10, Math.ceil((containerRef.current?.clientHeight || 620) / Math.max(1, rowHeight))));
      const res = await exportMarkedChartPng({
        title: displayTitle,
        activePatternLabel: describeRecipe(chatSession?.recipe) || lastUserCommand || '',
        displayGrid,
        displayDates,
        startRow: visibleFirstRow,
        visibleCount,
        colsInput,
        isPanaChart,
        hasDateCol,
        botCircleMap,
        botAnnotations,
        userDrawings,
        domHeaderOffsetPx: headerOffsetPx,
        domRowHeight: rowHeight,
        domDataStartPct: dataStartPct
      });
      setExportStatus(res.ok ? (res.mode === 'share' ? 'Shared!' : 'Saved PNG!') : 'Failed');
    } catch (_) {
      setExportStatus('Failed');
    }
    setTimeout(() => setExportStatus(''), 2200);
  }, [
    displayGrid, displayDates, displayTitle, chatSession, lastUserCommand, rowHeight,
    colsInput, isPanaChart, hasDateCol, botCircleMap, botAnnotations, userDrawings,
    headerOffsetPx, dataStartPct
  ]);

  return (
    <div className="max-w-7xl mx-auto space-y-2 px-0.5 sm:px-3 pt-1 pb-0 text-slate-100 font-poppins">
      {/* TOP BAR: Market Selector + 1-Tap JODI/PANA + BIG View Mode Switcher (Split / Big Chart / Big Chat) */}
      <div className="bg-slate-950/95 border border-sky-500/40 rounded-2xl p-2.5 sm:p-3.5 shadow-2xl space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {/* Left: Market Dropdown + JODI/PANA Toggle */}
          <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[210px]">
            <select
              aria-label="Active Chart"
              value={selectedChart}
              onChange={(e) => switchChart(e.target.value)}
              className="bg-slate-900 border-2 border-sky-500/70 hover:border-sky-400 text-amber-200 text-sm sm:text-base font-black font-mono px-3 py-1.5 rounded-xl outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer max-w-[240px] sm:max-w-[300px] truncate"
            >
              {chartKeys.map((chartKey) => (
                <option key={chartKey} value={chartKey} className="bg-slate-950 text-white font-bold">
                  {chartKey} ({charts[chartKey]?.data?.length || 0}w)
                </option>
              ))}
            </select>

            {pairedJodiKey && pairedPanaKey && (
              <div className="inline-flex items-center bg-slate-900 p-0.5 rounded-xl border border-slate-700 shrink-0">
                <button
                  onClick={() => switchChart(pairedJodiKey)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                    !isPanaChart ? 'bg-sky-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  JODI
                </button>
                <button
                  onClick={() => switchChart(pairedPanaKey)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                    isPanaChart ? 'bg-purple-500 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  PANA
                </button>
              </div>
            )}
          </div>

          {/* Right: Saved Patterns + AI Brain + 3-Mode Layout Switcher (Split / Big Chart / Big Chat) */}
          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <button
              onClick={() => setShowSavedDrawer((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                showSavedDrawer
                  ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                  : 'bg-slate-900 border-slate-700 text-amber-300 hover:border-amber-400/70'
              }`}
              title="Saved Patterns & Today Trigger Scanner"
            >
              <Star className="w-3.5 h-3.5" />
              <span>Saved ({savedPatterns.length})</span>
            </button>

            <button
              onClick={() => {
                setLlmDraft(llmConfig);
                setShowLlmModal(true);
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                llmConfig.enabled && llmConfig.apiKey
                  ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 shadow'
                  : 'bg-slate-900 border-slate-700 text-amber-300 hover:border-amber-400/70'
              }`}
              title="Connect optional Free Gemini / Groq / OpenAI key for LLM Brain"
            >
              <Brain className="w-3.5 h-3.5" />
              <span>{llmConfig.enabled && llmConfig.apiKey ? `${llmConfig.provider.toUpperCase()} AI` : 'AI Brain'}</span>
            </button>

            <div className="inline-flex items-center bg-slate-900 p-1 rounded-xl border border-slate-700 shrink-0 gap-0.5">
              {[
                { id: 'split', label: 'Split', Icon: Columns },
                { id: 'chart', label: 'Big Chart', Icon: Table },
                { id: 'chat', label: 'Big Chat', Icon: MessageSquare }
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => setViewMode(id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                    viewMode === id
                      ? 'bg-gradient-to-r from-sky-400 to-cyan-400 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* BIG UNIFIED ASK / SEARCH INPUT BAR + VOICE MIC */}
        <div className="flex items-center gap-1.5 sm:gap-2">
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
              placeholder='Ask naturally: "08 family pakkana 3 total", "16 kindha 03 unnaya"...'
              className="w-full pl-9 pr-9 py-2.5 bg-slate-900 border-2 border-sky-500/60 focus:border-sky-400 rounded-xl text-sm font-mono text-white placeholder-slate-400 outline-none focus:ring-2 focus:ring-sky-500/30"
            />
            {commandInput && (
              <button
                onClick={() => setCommandInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 cursor-pointer"
                title="Clear input"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            onClick={toggleVoiceInput}
            className={`p-2.5 rounded-xl border-2 transition cursor-pointer shrink-0 ${
              isListening
                ? 'bg-rose-600 border-rose-400 text-white animate-pulse shadow-lg'
                : 'bg-slate-900 border-slate-700 hover:border-sky-400 text-sky-300'
            }`}
            title={isListening ? 'Stop voice listening' : 'Speak in Telugu / Hindi / English'}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <button
            onClick={() => handleRunCommand()}
            disabled={isAiThinking}
            className="bg-gradient-to-r from-sky-400 to-cyan-400 hover:from-sky-300 hover:to-cyan-300 disabled:opacity-60 text-slate-950 font-black px-3.5 sm:px-4 py-2.5 rounded-xl text-sm flex items-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer shrink-0"
          >
            {isAiThinking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{isAiThinking ? '...' : 'Ask'}</span>
          </button>
        </div>

        {/* SAVED PATTERNS + "TRIGGERED THIS WEEK (ALL MARKETS)" DRAWER */}
        {showSavedDrawer && (
          <div className="bg-slate-900/95 border border-amber-500/45 rounded-2xl p-2.5 space-y-2 shadow-xl">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-black text-amber-300 font-mono">
                <Star className="w-3.5 h-3.5 fill-amber-300" />
                <span>MY SAVED PATTERNS ({savedPatterns.length})</span>
              </div>
              <button
                onClick={handleScanTodayTriggers}
                className="flex items-center gap-1.5 text-[11px] font-black bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 px-3 py-1 rounded-xl shadow active:scale-95 transition cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Scan Today (All Markets)</span>
              </button>
            </div>

            {savedPatterns.length > 0 ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                {savedPatterns.map((pat) => (
                  <div
                    key={pat.id}
                    className="inline-flex items-center gap-1 bg-slate-950 border border-slate-700 hover:border-amber-400/70 rounded-xl pl-2.5 pr-1 py-1 text-xs font-mono"
                  >
                    <button
                      onClick={() => {
                        setShowSavedDrawer(false);
                        handleRunCommand(pat.query);
                      }}
                      className="text-amber-200 hover:text-white font-bold cursor-pointer"
                      title={`Run: ${pat.query}`}
                    >
                      {pat.name}
                    </button>
                    <button
                      onClick={() => setSavedPatterns(deletePatternItem(pat.id))}
                      className="text-slate-500 hover:text-rose-400 p-0.5 rounded cursor-pointer"
                      title="Delete saved pattern"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-400 font-mono">
                No saved patterns yet — run any formula and tap ⭐ Save on the Active bar!
              </div>
            )}

            {/* Today / This-Week Trigger Scan Results Across All Markets */}
            {todayTriggers !== null && (
              <div className="bg-slate-950 border border-emerald-500/35 rounded-xl p-2 space-y-1.5 max-h-40 overflow-y-auto">
                <div className="flex items-center justify-between text-[10px] font-mono font-black text-emerald-300">
                  <span>🔔 RECENT TRIGGERS (LATEST 2 WEEKS ACROSS ALL MARKETS): {todayTriggers.length}</span>
                  <button onClick={() => setTodayTriggers(null)} className="text-slate-400 hover:text-white cursor-pointer">✕</button>
                </div>
                {todayTriggers.length === 0 ? (
                  <div className="text-[11px] text-slate-400 font-mono">
                    None of your saved patterns triggered in the latest 2 weeks right now.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {todayTriggers.slice(0, 14).map((tr) => (
                      <button
                        key={tr.id}
                        onClick={() => {
                          setShowSavedDrawer(false);
                          if (viewMode === 'chat') setViewMode('split');
                          handleRunCommand(tr.query, tr.chartKey);
                        }}
                        className={`text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition flex items-center gap-1.5 ${
                          tr.isCurrentWeek
                            ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200 hover:bg-emerald-900'
                            : 'bg-slate-900 border-slate-700 text-sky-200 hover:border-sky-400'
                        }`}
                      >
                        <span className="font-black text-amber-300">{tr.chartKey}</span>
                        <span>• {tr.patternName}</span>
                        <span className="text-[10px] text-slate-300">(R#{tr.rowNum}: {tr.vals})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* LIVE ACTIVE CONVERSATION MEMORY BAR (shows what step the bot remembers + 1-Tap Save!) */}
        {chatSession && chatSession.chains?.length > 0 && (
          <div className="flex items-center justify-between gap-2 bg-cyan-950/50 border border-cyan-500/40 rounded-xl px-3 py-1.5 text-xs font-mono">
            <div className="truncate text-cyan-200">
              <span className="text-amber-300 font-black">🔗 Active:</span>{' '}
              <span className="font-bold text-white">{describeRecipe(chatSession.recipe) || chatSession.chartKey}</span>{' '}
              <span className="text-cyan-300">({chatSession.chains.length})</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={handleSaveCurrentPattern}
                className="inline-flex items-center gap-1 text-[11px] font-black text-amber-200 hover:text-slate-950 bg-amber-500/20 hover:bg-amber-400 border border-amber-400/60 px-2 py-0.5 rounded-lg cursor-pointer transition"
                title="Save this pattern to My Patterns"
              >
                <Star className="w-3 h-3" />
                <span>{justSavedToast ? 'Saved ✓' : 'Save'}</span>
              </button>
              <button
                onClick={() => handleRunCommand('remove all')}
                className="text-[11px] font-black text-rose-300 hover:text-rose-200 bg-rose-950/70 border border-rose-700/60 px-2 py-0.5 rounded-lg cursor-pointer"
              >
                Remove ✕
              </button>
            </div>
          </div>
        )}

        {/* Quick Pills (shown in Split and Big Chat; hidden in Big Chart to maximize chart space) */}
        {viewMode !== 'chart' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            {(latestBotMsg?.followUps?.length > 0
              ? latestBotMsg.followUps.map((f) => ({ label: f, q: f }))
              : [
                  { label: '08 Fam + 3 Tot', q: '08 family pakkana 3 total chudu' },
                  { label: '54 Open Pana', q: '54 lo open pana ni circle chey' },
                  { label: 'Twin', q: 'twin chupinchu' },
                  { label: 'Red Jodi', q: 'red jodi' },
                  { label: 'Scan Latest', q: 'last cell scan chey' },
                  { label: 'Remove All', q: 'remove chey' }
                ]
            ).map((chip) => (
              <button
                key={chip.label}
                onClick={() => handleRunCommand(chip.q)}
                className="text-xs font-mono font-bold px-3 py-1.5 rounded-full bg-slate-900 hover:bg-sky-950 text-sky-200 border border-slate-700 hover:border-sky-500 whitespace-nowrap transition cursor-pointer shrink-0"
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        {/* BIG READABLE CHAT VIEW (Full height in 'chat' mode; clean readable reply card in 'split' mode) */}
        {viewMode === 'chat' && (
          <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-3 sm:p-4 h-[62vh] overflow-y-auto space-y-3 text-sm sm:text-[15px] font-mono">
            {chatMessages.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[92%] sm:max-w-[82%] px-4 py-2.5 rounded-2xl leading-relaxed space-y-2 shadow-md ${
                    msg.role === 'user'
                      ? 'bg-sky-600 text-white font-bold rounded-br-sm'
                      : 'bg-slate-950 border border-cyan-700/70 text-cyan-50 rounded-bl-sm'
                  }`}
                >
                  <div className="whitespace-pre-line">{msg.text}</div>
                  {msg.matches?.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                      {msg.matches.map((m, mi) => (
                        <button
                          key={mi}
                          onClick={() => scrollToRowIndex(m.r, m.c)}
                          className="text-xs font-black bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 border border-amber-400/60 px-2.5 py-1 rounded-lg cursor-pointer transition flex items-center gap-1"
                        >
                          <span>{m.label}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
        )}

        {viewMode === 'split' && latestBotMsg && (
          <div className="bg-slate-900/90 border border-cyan-800/70 rounded-xl px-3.5 py-2.5 text-[13px] sm:text-sm font-mono text-cyan-50 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="whitespace-pre-line leading-relaxed flex-1">{latestBotMsg.text}</div>
              <button
                onClick={() => setViewMode('chat')}
                className="text-xs font-bold text-cyan-300 hover:text-cyan-200 bg-slate-950 border border-cyan-800 px-2.5 py-1 rounded-lg shrink-0 flex items-center gap-1 cursor-pointer"
                title="Open full screen Chat"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Full Chat ({chatMessages.length})</span>
              </button>
            </div>
            {latestBotMsg.matches?.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {latestBotMsg.matches.map((m, mi) => (
                  <button
                    key={mi}
                    onClick={() => scrollToRowIndex(m.r, m.c)}
                    className="text-xs font-black bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 border border-amber-500/60 px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition flex items-center gap-1"
                  >
                    <span>{m.label}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Sequence Controls */}
        {viewMode !== 'chat' && (activeSearchQuery.toLowerCase().includes('sequence') || activeSearchQuery.toLowerCase().includes('serial total')) && (
          <div className="bg-slate-900 border border-purple-500/50 rounded-xl p-2 flex items-center justify-between flex-wrap gap-2 text-xs font-mono">
            <div className="flex items-center gap-2">
              <span className="font-black text-purple-300">Gap:</span>
              <button onClick={() => setSeqGap((p) => Math.max(0, p - 1))} className="w-7 h-7 rounded bg-slate-800 border border-slate-700 text-white font-black cursor-pointer">-</button>
              <span className="w-6 text-center text-amber-300 font-black">{seqGap}</span>
              <button onClick={() => setSeqGap((p) => Math.min(5, p + 1))} className="w-7 h-7 rounded bg-slate-800 border border-slate-700 text-white font-black cursor-pointer">+</button>
            </div>
            <div className="flex items-center gap-1">
              {['both', 'horizontal', 'vertical'].map((dir) => (
                <button
                  key={dir}
                  onClick={() => setSeqDirection(dir)}
                  className={`text-xs font-bold px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                    seqDirection === dir ? 'bg-purple-600 text-white' : 'bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {dir}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active Family Chips */}
        {viewMode !== 'chat' && activeFamilies.length > 0 && (
          <div className="flex items-center justify-between flex-wrap bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs text-slate-400 font-bold uppercase">Families:</span>
              {activeFamilies.map((fam) => (
                <div
                  key={fam.jodi}
                  className={`flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-xs font-black font-mono ${fam.colorObj.bg} ${fam.colorObj.text}`}
                  style={{ borderColor: fam.colorObj.exact }}
                >
                  <span>{fam.jodi}</span>
                  <button
                    onClick={() => setActiveFamilies((prev) => prev.filter((f) => f.jodi !== fam.jodi))}
                    className="hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <button onClick={() => setActiveFamilies([])} className="text-xs font-bold text-red-400 cursor-pointer">
              Clear
            </button>
          </div>
        )}

        {/* Relational Matches Strip */}
        {viewMode !== 'chat' && matches.length > 0 && (
          <div className="bg-slate-900/90 p-2 rounded-xl border border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-amber-300 font-black uppercase">
                Matches ({matches.some((m) => m.pairId) ? new Set(matches.map((m) => m.pairId)).size : matches.length})
                {isRelational ? ' • Relational' : ''}
              </span>
              <div className="flex items-center gap-1.5">
                <button onClick={() => scrollToRowIndex(matches[0].r, matches[0].c)} className="bg-cyan-950 text-cyan-300 border border-cyan-800 px-2.5 py-0.5 rounded-md font-bold cursor-pointer">Oldest</button>
                <button onClick={() => scrollToRowIndex(matches[matches.length - 1].r, matches[matches.length - 1].c)} className="bg-amber-950 text-amber-300 border border-amber-800 px-2.5 py-0.5 rounded-md font-bold cursor-pointer">Latest</button>
              </div>
            </div>
            <div ref={matchesBarRef} className="flex items-center gap-1.5 overflow-x-auto py-0.5">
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
                  className="text-xs font-black font-mono px-2.5 py-1 rounded-md shrink-0 whitespace-nowrap cursor-pointer"
                >
                  R#{m.rowNum} {m.day}: {m.val}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* BIG LOCKED DPBOSS CHART + ZERO-LAG DRAWING STUDIO (Hidden only in Full Chat mode) */}
      {viewMode !== 'chat' && (
        <div className="bg-slate-950 sm:p-2 p-0.5 rounded-none sm:rounded-2xl -mx-0.5 sm:mx-0 shadow-2xl space-y-1.5 border-y sm:border border-slate-800 relative">
          {/* DRAW, ERASE, UNDO/REDO, ZOOM & SCAN DRAWN TOOLBAR */}
          <div className="flex items-center justify-between gap-1.5 px-1.5 py-1.5 bg-slate-900/95 border border-slate-800 rounded-xl flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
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
                    className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      drawTool === id
                        ? id === 'erase'
                          ? 'bg-rose-600 text-white shadow'
                          : 'bg-sky-500 text-slate-950 shadow'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>

              {drawTool !== 'inspect' && drawTool !== 'erase' && (
                <div className="flex items-center gap-1.5 bg-slate-950 px-2 py-1.5 rounded-xl border border-slate-800">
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
                  <span className="w-px h-4 bg-slate-800" />
                  <button
                    onClick={() => setStrokeWidth((w) => (w === 3 ? 5 : 3))}
                    className="text-[11px] font-black text-slate-200 hover:text-white px-1 cursor-pointer"
                  >
                    {strokeWidth === 3 ? 'Thin' : 'Bold'}
                  </button>
                </div>
              )}

              {userDrawings.length > 0 && (
                <button
                  onClick={handleScanDrawn}
                  className="flex items-center gap-1 text-xs font-black px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow cursor-pointer active:scale-95 transition"
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                  <span>Scan Drawn</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              {/* Zoom S / M / L (visible on mobile & desktop!) */}
              <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px] font-black">
                {[
                  { id: 'compact', label: 'S' },
                  { id: 'normal', label: 'M' },
                  { id: 'large', label: 'L' }
                ].map((d) => (
                  <button
                    key={d.id}
                    onClick={() => setDensity(d.id)}
                    className={`px-2 py-1 rounded cursor-pointer ${
                      density === d.id ? 'bg-slate-700 text-amber-300' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <button
                onClick={handleExportChartImage}
                className="flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg bg-emerald-950/80 hover:bg-emerald-900 text-emerald-200 border border-emerald-600/70 cursor-pointer"
                title="Save or Share marked chart image (WhatsApp / Telegram)"
              >
                <Camera className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{exportStatus || 'Share'}</span>
              </button>

              <button
                onClick={() => grid.length > 0 && scrollToRowIndex(grid.length - 1)}
                className="flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 cursor-pointer"
                title="Jump to latest week"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Latest</span>
              </button>

              <button
                onClick={handleUndo}
                disabled={historyPast.length === 0}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border border-slate-700 cursor-pointer"
                title="Undo"
              >
                <Undo2 className="w-4 h-4" />
              </button>

              <button
                onClick={handleRedo}
                disabled={historyFuture.length === 0}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border border-slate-700 cursor-pointer"
                title="Redo"
              >
                <Redo2 className="w-4 h-4" />
              </button>

              <button
                onClick={handleClearDrawings}
                disabled={totalMarkedCount === 0 && !activeSearchQuery}
                className="p-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 disabled:opacity-35 text-rose-300 border border-rose-800/70 cursor-pointer"
                title="Clear all marks & drawings"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* FIT-TO-SCREEN FULL-HEIGHT DPBOSS CHART (Covers full mobile height right down to bottom nav!) */}
          <div
            ref={containerRef}
            onScroll={handleScroll}
            className={`smooth-scroll-container overflow-y-auto overflow-x-clip ${
              viewMode === 'chart'
                ? 'h-[calc(100dvh-132px)] sm:h-[calc(100dvh-165px)]'
                : 'h-[calc(100dvh-168px)] sm:h-[74vh]'
            } border-y sm:border border-slate-700 rounded-none sm:rounded-xl ${isPanaChart ? 'bg-[#ffe4c4]' : 'bg-[#fef3c7]'} relative`}
          >
            <div ref={tableWrapRef} className={`${chartMinWidthClass} relative`}>
              <ChartDrawOverlay
                wrapRef={tableWrapRef}
                drawTool={drawTool}
                drawColor={drawColor}
                strokeWidth={strokeWidth}
                userDrawings={userDrawings}
                botAnnotations={botAnnotations}
                theadHeight={headerOffsetPx}
                rowHeight={rowHeight}
                colsInput={colsInput}
                totalRows={totalRows}
                numColPct={dataStartPct}
                onCommitStroke={handleCommitStroke}
                onEraseHits={handleEraseHits}
              />

              <FinderChartTable
                theadRef={theadRef}
                firstDayThRef={firstDayThRef}
                bannerTitle={displayTitle}
                visibleRows={visibleRows}
                dates={displayDates}
                hasDateCol={hasDateCol}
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

          {/* ORIGIN BREAKDOWN CARD */}
          {originResult && (
            <div className="bg-slate-900 border border-amber-500/60 rounded-2xl p-3.5 space-y-3 shadow-2xl text-slate-100">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div>
                  <h4 className="text-sm font-black text-amber-400 uppercase font-mono">
                    🎯 Origin Breakdown: Row #{originResult.targetRow} {originResult.targetDay} Jodi "{originResult.targetVal}"
                  </h4>
                  <p className="text-xs text-slate-300 font-mono">
                    Open: <span className="text-cyan-300 font-bold">{originResult.openDigit}</span> | Close:{' '}
                    <span className="text-purple-300 font-bold">{originResult.closeDigit}</span> | Total:{' '}
                    <span className="text-emerald-300 font-bold">{originResult.jodiTotal}</span>
                  </p>
                </div>
                <button
                  onClick={() => setOriginResult(null)}
                  className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 cursor-pointer"
                >
                  Close ✕
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono">
                <div className="bg-slate-950/90 p-3 rounded-xl border border-cyan-500/40 space-y-2">
                  <h5 className="text-xs font-black text-cyan-400 uppercase flex justify-between border-b border-slate-800 pb-1">
                    <span>🔓 Open "{originResult.openDigit}" Rules</span>
                    <span>{originResult.openOrigins.length} found</span>
                  </h5>
                  {originResult.openOrigins.length > 0 ? (
                    <div className="space-y-2 text-xs">
                      {originResult.openOrigins.map((orig, idx) => (
                        <div key={idx} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                          <div className="font-bold text-amber-300">#{idx + 1} {orig.title}</div>
                          <div className="text-slate-200 leading-snug">{orig.desc}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 italic">No direct Open pattern in preceding 6 rows.</div>
                  )}
                </div>

                <div className="bg-slate-950/90 p-3 rounded-xl border border-purple-500/40 space-y-2">
                  <h5 className="text-xs font-black text-purple-400 uppercase flex justify-between border-b border-slate-800 pb-1">
                    <span>🔒 Close "{originResult.closeDigit}" Rules</span>
                    <span>{originResult.closeOrigins.length} found</span>
                  </h5>
                  {originResult.closeOrigins.length > 0 ? (
                    <div className="space-y-2 text-xs">
                      {originResult.closeOrigins.map((orig, idx) => (
                        <div key={idx} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                          <div className="font-bold text-amber-300">#{idx + 1} {orig.title}</div>
                          <div className="text-slate-200 leading-snug">{orig.desc}</div>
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
                <div className="text-xs text-cyan-300 font-mono bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                  {selectedProjModal.reason}
                </div>
                <button
                  onClick={() => setSelectedProjModal(null)}
                  className="w-full bg-pink-600 hover:bg-pink-500 text-white font-black py-2.5 rounded-xl text-sm font-mono cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* AI BRAIN SETTINGS MODAL (Optional Free Gemini / Groq / OpenAI Key — Stored Only On Device) */}
      {showLlmModal && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-3">
          <div className="bg-slate-900 border-2 border-sky-500/70 rounded-2xl max-w-md w-full p-4 space-y-3 shadow-2xl relative">
            <button
              onClick={() => setShowLlmModal(false)}
              className="absolute top-3 right-3 text-slate-400 hover:text-white bg-slate-800 w-7 h-7 rounded-full flex items-center justify-center font-bold cursor-pointer"
            >
              ✕
            </button>
            <div className="flex items-center gap-2">
              <div className="bg-sky-500/20 border border-sky-400/50 p-2 rounded-xl text-sky-300">
                <Brain className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-sky-300 font-mono">HYBRID AI BRAIN SETTINGS</h3>
                <p className="text-[11px] text-slate-400 font-mono">
                  Local 0ms NLP works free offline. Add an optional free Gemini/Groq key for full human-level Telugu/Hindi/English LLM NLU!
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs font-mono">
              <label className="flex items-center justify-between bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl cursor-pointer">
                <span className="font-bold text-slate-200">Enable Live LLM Brain</span>
                <input
                  type="checkbox"
                  checked={Boolean(llmDraft.enabled)}
                  onChange={(e) => setLlmDraft((d) => ({ ...d, enabled: e.target.checked }))}
                  className="w-4 h-4 accent-sky-400"
                />
              </label>

              <div>
                <label className="block text-[10px] text-slate-400 font-bold uppercase mb-1">Provider</label>
                <select
                  value={llmDraft.provider}
                  onChange={(e) => {
                    const p = e.target.value;
                    setLlmDraft((d) => ({ ...d, provider: p, model: LLM_PROVIDERS[p]?.defaultModel || '' }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-white px-3 py-2 rounded-xl outline-none"
                >
                  {Object.values(LLM_PROVIDERS).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <p className="text-[10px] text-cyan-400 mt-1">{LLM_PROVIDERS[llmDraft.provider]?.hint}</p>
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 font-bold uppercase mb-1">API Key (Saved locally on your device only)</label>
                <input
                  type="password"
                  value={llmDraft.apiKey}
                  onChange={(e) => setLlmDraft((d) => ({ ...d, apiKey: e.target.value, enabled: Boolean(e.target.value.trim()) }))}
                  placeholder="Paste API key here..."
                  className="w-full bg-slate-950 border border-slate-700 text-white px-3 py-2 rounded-xl outline-none focus:border-sky-400"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 font-bold uppercase mb-1">Model</label>
                <input
                  type="text"
                  value={llmDraft.model}
                  onChange={(e) => setLlmDraft((d) => ({ ...d, model: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-200 px-3 py-2 rounded-xl outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => {
                  const saved = saveLlmConfig(llmDraft);
                  setLlmConfig(saved);
                  setShowLlmModal(false);
                }}
                className="flex-1 bg-gradient-to-r from-sky-400 to-cyan-400 text-slate-950 font-black py-2.5 rounded-xl text-xs font-mono cursor-pointer"
              >
                Save AI Settings
              </button>
              <button
                onClick={() => {
                  const cleared = saveLlmConfig({ enabled: false, provider: 'gemini', apiKey: '', model: 'gemini-2.5-flash' });
                  setLlmConfig(cleared);
                  setLlmDraft(cleared);
                  setShowLlmModal(false);
                }}
                className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-rose-300 font-bold rounded-xl text-xs font-mono cursor-pointer"
              >
                Clear Key
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
