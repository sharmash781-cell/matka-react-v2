import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useChart, isRedPair, calculateCN, calculateCloseCond, calculateTotal, calculateDiffTotal, sortChartsByMarketTime, stripPanaKeySuffix, getChartStorageKey } from '../context/ChartContext';
import { findSequenceMatches, MATCH_COLORS, parseSequenceInput } from '../ai/sequenceEngine';
import { SuperAIPatternStudio } from './SuperAIPatternStudio';
import { Brain, Sparkles, Search, ChevronUp, ChevronDown, ArrowDown, Filter, Layers, Settings2, Eye, EyeOff, MapPin, Play, Square, X, RefreshCw, BarChart2, Zap } from 'lucide-react';

const COL_HEADERS = ['Mo', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const DAY_NAMES_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// Helper to calculate digit relation up/down/same/opposite
const matchDigitRelation = (d1, d2, relType, step) => {
  if (d1 === undefined || d2 === undefined || isNaN(d1) || isNaN(d2)) return false;
  if (relType === 'SAME') return d1 === d2;
  if (relType === 'OPPOSITE') return d2 === (d1 + 5) % 10;
  if (relType === 'UP') return d2 === (d1 + step) % 10;
  if (relType === 'DOWN') return d2 === (d1 - step + 10) % 10;
  return false;
};

// Compute jodi total
const getJodiTotal = (val) => {
  if (!val || !/^\d{2}$/.test(val)) return null;
  return (parseInt(val[0]) + parseInt(val[1])) % 10;
};

// Helper to compute all 8 family jodis (cut, reverse, cut-reverse, etc.)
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

export const AILearningEngine = () => {
  const { charts = {}, activeChartName, setActiveChartName, setActiveTab, saveChart } = useChart();

  const chartKeys = useMemo(() => sortChartsByMarketTime(Object.keys(charts)), [charts]);

  const isPanaKey = useCallback((key) => {
    if (!key) return false;
    return charts[key]?.chartType === 'pana' || /\(PANA\)|\bPANA\b|\bPANEL\b/i.test(key);
  }, [charts]);

  const [selectedChart, setSelectedChart] = useState(activeChartName || chartKeys[0] || 'MAIN BAZAR (PANA)');
  const [aiChartMode, setAiChartMode] = useState(() =>
    (activeChartName && /\(PANA\)/i.test(activeChartName)) ? 'pana' : (charts['MAIN BAZAR (PANA)'] ? 'pana' : 'jodi')
  );
  const [aiWorkspaceMode, setAiWorkspaceMode] = useState('studio'); // 'studio' (Super AI) | 'classic' (5 Classic Scanners)

  const filteredChartKeys = useMemo(() => {
    const list = chartKeys.filter((k) => (aiChartMode === 'pana' ? isPanaKey(k) : !isPanaKey(k)));
    return list.length > 0 ? list : chartKeys;
  }, [chartKeys, aiChartMode, isPanaKey]);

  const handleSwitchChartMode = useCallback((nextMode) => {
    setAiChartMode(nextMode);
    const base = stripPanaKeySuffix(selectedChart);
    const preferred = getChartStorageKey(base, nextMode);
    if (charts[preferred]) {
      setSelectedChart(preferred);
      setActiveChartName(preferred);
      return;
    }
    const firstMatch = chartKeys.find((k) => (nextMode === 'pana' ? isPanaKey(k) : !isPanaKey(k)));
    if (firstMatch) {
      setSelectedChart(firstMatch);
      setActiveChartName(firstMatch);
    }
  }, [selectedChart, charts, chartKeys, isPanaKey, setActiveChartName]);

  // FORWARD SEQUENCE SEARCH INPUT
  const [sequenceInput, setSequenceInput] = useState('');
  const [activeMatchFilter, setActiveMatchFilter] = useState('all');
  const [seqDigitTypeFilter, setSeqDigitTypeFilter] = useState('pure_open_or_close'); // 'pure_open_or_close', 'opens_only', 'closes_only', 'all'
  const [seqDirectionFilter, setSeqDirectionFilter] = useState('straight'); // 'straight', 'vertical', 'horizontal', 'diagonal', 'all'
  const [seqSelectedGap, setSeqSelectedGap] = useState('0'); // '0', '1', '2', '3', '4', '5', 'all'
  const [seqMatchMode, setSeqMatchMode] = useState('all'); // 'all' (exact or cut), 'exact_only', 'cut_only'

  // CONTROLS & TABLE UI OPTIONS
  const [showStats, setShowStats] = useState(false);
  const [showOpenFinder, setShowOpenFinder] = useState(true);
  const [isOpenFinderActive, setIsOpenFinderActive] = useState(true);
  const [showCrossDayScanner, setShowCrossDayScanner] = useState(false);
  const [showTotalOpenMatcher, setShowTotalOpenMatcher] = useState(false);
  const [showDiagonalScanner, setShowDiagonalScanner] = useState(false);
  const [showCustomSumScanner, setShowCustomSumScanner] = useState(false);
  const [isCompact, setIsCompact] = useState(true);
  const [showLocationList, setShowLocationList] = useState(true);

  const activeTool = showOpenFinder
    ? 'sequence'
    : showCrossDayScanner
    ? 'crossday'
    : showTotalOpenMatcher
    ? 'totalopen'
    : showDiagonalScanner
    ? 'diagonal'
    : showCustomSumScanner
    ? 'digitsum'
    : null;

  const toggleTool = (tool) => {
    const next = activeTool === tool ? null : tool;
    setShowOpenFinder(next === 'sequence');
    setShowCrossDayScanner(next === 'crossday');
    setShowTotalOpenMatcher(next === 'totalopen');
    setShowDiagonalScanner(next === 'diagonal');
    setShowCustomSumScanner(next === 'digitsum');
    if (next === 'sequence') setIsOpenFinderActive(true);
  };

  // ── CUSTOM DIGIT-SUM TO JODI TOTAL PATTERN SCANNER STATE ────────────────
  const [customSumFromDay, setCustomSumFromDay] = useState(0); // 0 = Mon
  const [customSumFromDigit, setCustomSumFromDigit] = useState('open'); // 'open' or 'close'
  const [customSumToDay, setCustomSumToDay] = useState(2);   // 2 = Wed
  const [customSumToDigit, setCustomSumToDigit] = useState('open'); // 'open' or 'close'
  const [customSumWeekGap, setCustomSumWeekGap] = useState(0); // 0 = Same Wk, 1 = +1 Wk, 2 = +2 Wks
  const [customSumMatchMode, setCustomSumMatchMode] = useState('same'); // 'same', 'opposite', 'both'
  const [customSumScope, setCustomSumScope] = useState('entire_same_week'); // 'entire_same_week', 'after_to_day', 'next_week', 'after_or_next_week'

  // ── DIAGONAL TOTAL + OPEN PATTERN SCANNER STATE ───────────────────────────
  const [diagFromDay, setDiagFromDay] = useState(1); // 1 = Tue (e.g. 70)
  const [diagToDay, setDiagToDay] = useState(2);   // 2 = Wed (e.g. 38)
  const [diagWeekGap, setDiagWeekGap] = useState(0); // 0 = Same Wk, 1 = +1 Wk, 2 = +2 Wks
  const [diagDigitChoice, setDiagDigitChoice] = useState('open'); // 'open' or 'close' (2nd Jodi digit)
  const [diagCheckDigit, setDiagCheckDigit] = useState('open'); // 'open' or 'close' (Sum of Opens vs Sum of Closes)
  const [diagPatternFilter, setDiagPatternFilter] = useState('all'); // 'all' or 'periodic' (equal gap chain filter)
  const [hoveredOccIdx, setHoveredOccIdx] = useState(null); // Hover/Focus active occurrence index
  const [dismissedPreds, setDismissedPreds] = useState({}); // Map of dismissed prediction cells

  // ── DEDICATED TOTAL + OPEN / CLOSE SCANNER STATE ───────────────────────────
  const [totOpenFromDay, setTotOpenFromDay] = useState(0); // 0 = Mon
  const [totOpenToDay, setTotOpenToDay] = useState(3);   // 3 = Thu
  const [totOpenMode, setTotOpenMode] = useState('total_plus_open'); // total_plus_open, total_plus_close
  const [totOpenWeekGap, setTotOpenWeekGap] = useState('auto');
  const [totTargetScope, setTotTargetScope] = useState('after_second_jodi'); // after_second_jodi, next_week, after_or_next_week, entire_same_week

  // ── AUTONOMOUS CROSS-DAY PATTERN SCANNER STATE ─────────────────────────────
  const [scanFromDay, setScanFromDay] = useState(0); // 0 = Mon
  const [scanToDay, setScanToDay] = useState(1);   // 1 = Tue
  const [scanWeekGap, setScanWeekGap] = useState('auto'); // auto, same_week, next_week (+1), plus_2_weeks (+2)
  
  const [rel1Type, setRel1Type] = useState('open_to_open');
  const [rel1Action, setRel1Action] = useState('UP'); // UP, DOWN, SAME, OPPOSITE
  const [rel1Step, setRel1Step] = useState(1);
  
  const [rel2Type, setRel2Type] = useState('close_to_close');
  const [rel2Action, setRel2Action] = useState('UP');
  const [rel2Step, setRel2Step] = useState(1);

  // Follow-up expectation scanner
  const [followUpTargetDay, setFollowUpTargetDay] = useState('next_day'); // next_day, 4 (Fri), 3 (Thu), etc.
  const [followUpDigitType, setFollowUpDigitType] = useState('any'); // any, open, close, total

  // Active removable rules (Pattern chips + Discovered Outcome chips)
  const [activeRules, setActiveRules] = useState([]);
  const [scanSummary, setScanSummary] = useState(null);

  // Virtualization Scroll State
  const [scrollTop, setScrollTop] = useState(0);
  const containerRef = useRef(null);

  const activeChartObj = charts[selectedChart] || null;
  const grid = activeChartObj ? activeChartObj.data : [];
  const colsInput = activeChartObj ? activeChartObj.cols : 7;
  const rowHeight = showStats ? 54 : 38;

  const scrollToRowIndex = useCallback((rIdx) => {
    if (containerRef.current) {
      const targetScroll = Math.max(0, rIdx * rowHeight - 60);
      containerRef.current.scrollTo({
        top: targetScroll,
        behavior: 'smooth'
      });
    }
  }, [rowHeight]);

  const displayGrid = useMemo(() => {
    if (!grid) return [];
    
    let lastFilledIdx = -1;
    for (let r = grid.length - 1; r >= 0; r--) {
      if (grid[r] && grid[r].some(cell => cell && cell.val && cell.val.trim() !== '')) {
        lastFilledIdx = r;
        break;
      }
    }

    const minEmptyBelow = 15;
    const requiredRows = Math.max(
      grid.length + minEmptyBelow,
      lastFilledIdx + 1 + minEmptyBelow,
      35
    );

    const padded = grid.map(row => [...row]);
    while (padded.length < requiredRows) {
      padded.push(Array.from({ length: colsInput }, () => ({ val: '' })));
    }
    return padded;
  }, [grid, colsInput]);

  const handleAICellChange = (rIdx, cIdx, value) => {
    if (!activeChartObj) return;
    
    let currentGrid = [...grid];
    while (currentGrid.length <= rIdx) {
      currentGrid.push(Array.from({ length: colsInput }, () => ({ val: '' })));
    }

    let newGrid = currentGrid.map((row, r) =>
      row.map((cell, c) => (r === rIdx && c === cIdx) ? { val: value } : cell)
    );

    const valUpper = value.toUpperCase();
    if (value.length >= 2 || value === '*' || valUpper === 'X') {
      let nextR = rIdx, nextC = cIdx + 1;
      if (nextC >= colsInput) {
        nextC = 0;
        nextR++;
      }

      while (nextR >= newGrid.length) {
        const emptyRow = Array.from({ length: colsInput }, () => ({ val: '' }));
        newGrid.push(emptyRow);
      }

      if (saveChart) {
        saveChart(selectedChart, newGrid.length, colsInput, newGrid);
      }

      setTimeout(() => {
        const nextInput = document.getElementById(`ai-cell-${nextR}-${nextC}`);
        if (nextInput) {
          nextInput.focus();
          if (nextInput.select) nextInput.select();
        }
      }, 15);
    } else {
      if (saveChart) {
        saveChart(selectedChart, newGrid.length, colsInput, newGrid);
      }
    }
  };

  useEffect(() => {
    if (activeChartName && charts[activeChartName]) {
      setSelectedChart(activeChartName);
      setAiChartMode(isPanaKey(activeChartName) ? 'pana' : 'jodi');
    }
  }, [activeChartName, charts, isPanaKey]);

  // RUN UNIVERSAL SEQUENCE SCANNING ENGINE
  const sequenceResults = useMemo(() => {
    if (!showOpenFinder || !isOpenFinderActive) return { targetSeq: [], totalMatches: 0, matches: [], partialSetups: [], predictions: {} };
    return findSequenceMatches(grid, sequenceInput, {
      digitTypeFilter: seqDigitTypeFilter,
      directionFilter: seqDirectionFilter,
      selectedGap: seqSelectedGap,
      matchMode: seqMatchMode
    });
  }, [grid, sequenceInput, showOpenFinder, isOpenFinderActive, seqDigitTypeFilter, seqDirectionFilter, seqSelectedGap, seqMatchMode]);

  const visibleMatches = useMemo(() => {
    if (!sequenceResults || !sequenceResults.matches) return [];
    if (activeMatchFilter === 'all') return sequenceResults.matches;
    if (activeMatchFilter === 'short_range') return sequenceResults.matches.filter(m => m.isShortRangeGap);
    return sequenceResults.matches.filter(m => m.id === activeMatchFilter);
  }, [sequenceResults, activeMatchFilter]);

  const cellMatchMap = useMemo(() => {
    const map = {};
    visibleMatches.forEach((match) => {
      match.cells.forEach((cell, stepIdx) => {
        const key = `${cell.r}_${cell.c}`;
        if (!map[key]) map[key] = [];
        map[key].push({
          matchId: match.id,
          matchNumber: match.matchNumber,
          color: match.color,
          digit: cell.digit,
          digitType: cell.digitType,
          stepIdx: stepIdx + 1,
          totalSteps: match.cells.length,
          direction: match.direction
        });
      });
    });
    return map;
  }, [visibleMatches]);

  const emptyCellMap = useMemo(() => {
    const map = {};
    if (!sequenceResults) return map;
    if (sequenceResults.partialSetups) {
      sequenceResults.partialSetups.forEach((setup) => {
        const { emptyCell, cells, direction } = setup;
        const key = `${emptyCell.r}_${emptyCell.c}`;
        if (!map[key]) map[key] = [];
        map[key].push({
          setupId: setup.id,
          predictedDigit: emptyCell.predictedDigit,
          cutDigit: emptyCell.cutDigit,
          predictedDigitType: emptyCell.predictedDigitType,
          direction,
          cells
        });
      });
    }
    const bestNext = sequenceResults.predictions?.bestSameType;
    const cutNext = sequenceResults.predictions?.cutSameType;
    if (sequenceResults.matches && bestNext && bestNext !== '-') {
      sequenceResults.matches.forEach((m) => {
        if (m.isLiveNextEmpty && m.liveNextCell) {
          const key = `${m.liveNextCell.r}_${m.liveNextCell.c}`;
          if (!map[key]) map[key] = [];
          map[key].push({
            setupId: `next_${m.id}`,
            predictedDigit: bestNext,
            cutDigit: cutNext,
            predictedDigitType: m.liveNextCell.digitType,
            direction: m.direction,
            cells: m.cells
          });
        }
      });
    }
    return map;
  }, [sequenceResults]);

  // ── AUTONOMOUS PATTERN & OUTCOME SCANNER ALGORITHM ─────────────────────────
  const runAutonomousPatternScan = useCallback(() => {
    if (!grid || grid.length === 0) return;

    const occurrences = [];
    const fromCol = scanFromDay;
    const toCol = scanToDay;

    for (let r = 0; r < grid.length; r++) {
      const val1 = grid[r]?.[fromCol]?.val || '';
      
      let r2 = r;
      if (scanWeekGap === 'auto') {
        r2 = fromCol <= toCol ? r : r + 1;
      } else if (scanWeekGap === 'same_week' || scanWeekGap === '0') {
        r2 = r;
      } else if (scanWeekGap === 'next_week' || scanWeekGap === '1') {
        r2 = r + 1;
      } else if (scanWeekGap === 'plus_2_weeks' || scanWeekGap === '2') {
        r2 = r + 2;
      } else if (scanWeekGap === 'plus_3_weeks' || scanWeekGap === '3') {
        r2 = r + 3;
      } else if (scanWeekGap === 'plus_4_weeks' || scanWeekGap === '4') {
        r2 = r + 4;
      } else if (scanWeekGap === 'plus_5_weeks' || scanWeekGap === '5') {
        r2 = r + 5;
      } else {
        const gapNum = parseInt(scanWeekGap, 10);
        r2 = r + (isNaN(gapNum) ? (fromCol <= toCol ? 0 : 1) : gapNum);
      }

      if (r2 >= grid.length) continue;

      const val2 = grid[r2]?.[toCol]?.val || '';
      if (!val1 || !val2 || !/^\d{2}$/.test(val1) || !/^\d{2}$/.test(val2)) continue;

      const o1 = parseInt(val1[0]), c1 = parseInt(val1[1]), tot1 = (o1 + c1) % 10;
      const o2 = parseInt(val2[0]), c2 = parseInt(val2[1]), tot2 = (o2 + c2) % 10;

      let d1_rel1, d2_rel1;
      if (rel1Type === 'open_to_open') { d1_rel1 = o1; d2_rel1 = o2; }
      else if (rel1Type === 'open_to_close') { d1_rel1 = o1; d2_rel1 = c2; }
      else if (rel1Type === 'close_to_open') { d1_rel1 = c1; d2_rel1 = o2; }
      else if (rel1Type === 'close_to_close') { d1_rel1 = c1; d2_rel1 = c2; }
      else if (rel1Type === 'total_to_open_same') { d1_rel1 = tot1; d2_rel1 = o2; }
      else if (rel1Type === 'total_to_open_opposite') { d1_rel1 = tot1; d2_rel1 = (o2 + 5) % 10; }
      else if (rel1Type === 'total_to_close_same') { d1_rel1 = tot1; d2_rel1 = c2; }
      else if (rel1Type === 'total_to_close_opposite') { d1_rel1 = tot1; d2_rel1 = (c2 + 5) % 10; }

      let passRel1 = false;
      let matchingWeekCellsRel1 = [];

      if (rel1Type === 'total_plus_open_same_week' || rel1Type === 'total_plus_close_same_week') {
        const targetDigit = rel1Type === 'total_plus_open_same_week' ? o2 : c2;
        const targetSum = (tot1 + targetDigit) % 10;
        const targetCut = (targetSum + 5) % 10;

        for (let c = 0; c < colsInput; c++) {
          if (r2 === r && (c === fromCol || c === toCol)) continue;
          if (r2 !== r && c === toCol) continue;

          const cellVal = grid[r2]?.[c]?.val || '';
          if (cellVal && /^\d{2}$/.test(cellVal)) {
            const cellTot = (parseInt(cellVal[0]) + parseInt(cellVal[1])) % 10;
            if (cellTot === targetSum || cellTot === targetCut) {
              passRel1 = true;
              matchingWeekCellsRel1.push({ r: r2, c, badgeVal: `Tot ${cellTot}` });
            }
          }
        }
      } else if (rel1Type.startsWith('total_to_')) {
        passRel1 = (d1_rel1 === d2_rel1);
      } else {
        passRel1 = matchDigitRelation(d1_rel1, d2_rel1, rel1Action, rel1Step);
      }

      let passRel2 = true;
      let matchingWeekCellsRel2 = [];
      if (rel2Type !== 'none') {
        let d1_rel2, d2_rel2;
        if (rel2Type === 'open_to_open') { d1_rel2 = o1; d2_rel2 = o2; }
        else if (rel2Type === 'open_to_close') { d1_rel2 = o1; d2_rel2 = c2; }
        else if (rel2Type === 'close_to_open') { d1_rel2 = c1; d2_rel2 = o2; }
        else if (rel2Type === 'close_to_close') { d1_rel2 = c1; d2_rel2 = c2; }
        else if (rel2Type === 'total_to_open_same') { d1_rel2 = tot1; d2_rel2 = o2; }
        else if (rel2Type === 'total_to_open_opposite') { d1_rel2 = tot1; d2_rel2 = (o2 + 5) % 10; }
        else if (rel2Type === 'total_to_close_same') { d1_rel2 = tot1; d2_rel2 = c2; }
        else if (rel2Type === 'total_to_close_opposite') { d1_rel2 = tot1; d2_rel2 = (c2 + 5) % 10; }

        if (rel2Type === 'total_plus_open_same_week' || rel2Type === 'total_plus_close_same_week') {
          const targetDigit = rel2Type === 'total_plus_open_same_week' ? o2 : c2;
          const targetSum = (tot1 + targetDigit) % 10;
          const targetCut = (targetSum + 5) % 10;

          passRel2 = false;
          for (let c = 0; c < colsInput; c++) {
            if (r2 === r && (c === fromCol || c === toCol)) continue;
            if (r2 !== r && c === toCol) continue;

            const cellVal = grid[r2]?.[c]?.val || '';
            if (cellVal && /^\d{2}$/.test(cellVal)) {
              const cellTot = (parseInt(cellVal[0]) + parseInt(cellVal[1])) % 10;
              if (cellTot === targetSum || cellTot === targetCut) {
                passRel2 = true;
                matchingWeekCellsRel2.push({ r: r2, c, badgeVal: `Tot ${cellTot}` });
              }
            }
          }
        } else if (rel2Type.startsWith('total_to_')) {
          passRel2 = (d1_rel2 === d2_rel2);
        } else {
          passRel2 = matchDigitRelation(d1_rel2, d2_rel2, rel2Action, rel2Step);
        }
      }

      if (passRel1 && passRel2) {
        occurrences.push({
          row1: r,
          col1: fromCol,
          val1,
          row2: r2,
          col2: toCol,
          val2,
          extraCells: [...matchingWeekCellsRel1, ...matchingWeekCellsRel2]
        });
      }
    }

    if (occurrences.length === 0) {
      setScanSummary({ count: 0, label: 'No matches found for specified pattern.' });
      return;
    }

    const outcomeCounts = {};
    occurrences.forEach(occ => {
      // 1. Single cell absolute outcomes across weeks 1..6
      for (let w = 1; w <= 6; w++) {
        const targetR = occ.row2 + w;
        if (targetR < grid.length) {
          for (let c = 0; c < colsInput; c++) {
            const cellVal = grid[targetR]?.[c]?.val;
            if (!cellVal || !/^\d{2}$/.test(cellVal)) continue;

            const tot = getJodiTotal(cellVal);
            const red = isRedPair(cellVal);

            if (tot !== null) {
              const kTot = `total_${w}_${c}_${tot}`;
              if (!outcomeCounts[kTot]) outcomeCounts[kTot] = { type: 'total', week: w, col: c, val: `${tot} Total`, count: 0, cells: [] };
              outcomeCounts[kTot].count++;
              outcomeCounts[kTot].cells.push({ r: targetR, c });
            }

            if (red) {
              const kRed = `red_${w}_${c}`;
              if (!outcomeCounts[kRed]) outcomeCounts[kRed] = { type: 'red', week: w, col: c, val: 'Red Pair', count: 0, cells: [] };
              outcomeCounts[kRed].count++;
              outcomeCounts[kRed].cells.push({ r: targetR, c });
            }
          }
        }
      }

      // 2. Relational Outcomes between 0Wk (occ.row2) and wWk (occ.row2 + w)
      for (let w = 1; w <= 4; w++) {
        const r0 = occ.row2;
        const rW = occ.row2 + w;
        if (rW < grid.length) {
          for (let c = 0; c < colsInput; c++) {
            const val0 = grid[r0]?.[c]?.val;
            const valW = grid[rW]?.[c]?.val;
            if (!val0 || !valW || !/^\d{2}$/.test(val0) || !/^\d{2}$/.test(valW)) continue;

            const tot0 = getJodiTotal(val0);
            const totW = getJodiTotal(valW);

            // Same Total Pair (e.g. Fri 51 & 88 [tot 6], 31 & 59 [tot 4], 81 & 90 [tot 9])
            if (tot0 !== null && totW !== null && tot0 === totW) {
              // General Same Total Pair for this column & week gap
              const kRelTot = `rel_same_total_${w}_${c}`;
              if (!outcomeCounts[kRelTot]) {
                outcomeCounts[kRelTot] = {
                  type: 'rel_total',
                  week: w,
                  col: c,
                  val: 'Same Total',
                  count: 0,
                  cells: []
                };
              }
              outcomeCounts[kRelTot].count++;
              // Both cells in the pair get the exact SAME common total digit!
              outcomeCounts[kRelTot].cells.push({ r: r0, c, badgeVal: `${tot0}` });
              outcomeCounts[kRelTot].cells.push({ r: rW, c, badgeVal: `${tot0}` });

              // Specific Total Value Pair (e.g. 4 Total -> 4 Total, 6 Total -> 6 Total, 3 Total -> 3 Total)
              const kRelTotVal = `rel_same_tot_val_${tot0}_${w}_${c}`;
              if (!outcomeCounts[kRelTotVal]) {
                outcomeCounts[kRelTotVal] = {
                  type: 'rel_total_val',
                  week: w,
                  col: c,
                  val: `${tot0} Total`,
                  count: 0,
                  cells: []
                };
              }
              outcomeCounts[kRelTotVal].count++;
              outcomeCounts[kRelTotVal].cells.push({ r: r0, c, badgeVal: `${tot0}` });
              outcomeCounts[kRelTotVal].cells.push({ r: rW, c, badgeVal: `${tot0}` });
            }

            // Same Open Pair (e.g. Open 3 -> Open 3)
            if (val0[0] === valW[0]) {
              const kRelOpen = `rel_same_open_${w}_${c}`;
              if (!outcomeCounts[kRelOpen]) {
                outcomeCounts[kRelOpen] = {
                  type: 'rel_open',
                  week: w,
                  col: c,
                  val: 'Same Open',
                  count: 0,
                  cells: []
                };
              }
              outcomeCounts[kRelOpen].count++;
              outcomeCounts[kRelOpen].cells.push({ r: r0, c, badgeVal: `${tot0}` });
              outcomeCounts[kRelOpen].cells.push({ r: rW, c, badgeVal: `${totW}` });
            }

            // Same Close Pair (e.g. Close 0 -> Close 0)
            if (val0[1] === valW[1]) {
              const kRelClose = `rel_same_close_${w}_${c}`;
              if (!outcomeCounts[kRelClose]) {
                outcomeCounts[kRelClose] = {
                  type: 'rel_close',
                  week: w,
                  col: c,
                  val: 'Same Close',
                  count: 0,
                  cells: []
                };
              }
              outcomeCounts[kRelClose].count++;
              outcomeCounts[kRelClose].cells.push({ r: r0, c, badgeVal: `${tot0}` });
              outcomeCounts[kRelClose].cells.push({ r: rW, c, badgeVal: `${totW}` });
            }

            // Repeat Jodi Pair
            if (val0 === valW) {
              const kRepJodi = `rel_repeat_jodi_${w}_${c}`;
              if (!outcomeCounts[kRepJodi]) {
                outcomeCounts[kRepJodi] = {
                  type: 'rel_repeat_jodi',
                  week: w,
                  col: c,
                  val: 'Repeat Jodi',
                  count: 0,
                  cells: []
                };
              }
              outcomeCounts[kRepJodi].count++;
              outcomeCounts[kRepJodi].cells.push({ r: r0, c });
              outcomeCounts[kRepJodi].cells.push({ r: rW, c });
            }
          }
        }
      }
    });

    const commonOutcomes = Object.values(outcomeCounts)
      .filter(item => item.count >= Math.min(2, occurrences.length))
      .sort((a, b) => b.count - a.count);

    const formatRelLabel = (type, action, step) => {
      if (type === 'total_plus_open_same_week') return 'Total + Open → Same Wk Total';
      if (type === 'total_plus_close_same_week') return 'Total + Close → Same Wk Total';
      const tName = type.replace(/_/g, ' ');
      if (action === 'SAME') return `${tName} same`;
      if (action === 'OPPOSITE') return `${tName} cut`;
      return `${tName} ${step} ${action.toLowerCase()}`;
    };

    const rel1Label = formatRelLabel(rel1Type, rel1Action, rel1Step);
    const rel2Label = rel2Type !== 'none' ? ` & ${formatRelLabel(rel2Type, rel2Action, rel2Step)}` : '';
    const gapNum = parseInt(scanWeekGap, 10);
    const gapLabel = scanWeekGap === 'auto'
      ? ''
      : (scanWeekGap === 'same_week' || scanWeekGap === '0'
          ? ' (Same Wk)'
          : ` (+${isNaN(gapNum) ? scanWeekGap : gapNum} Wk)`);
    const patternTitle = `${COL_HEADERS[fromCol]}→${COL_HEADERS[toCol]}${gapLabel} ${rel1Label}${rel2Label}`;

    const primaryPatternCells = [];
    const repeatJodiCells = [];

    occurrences.forEach(occ => {
      // 1. Highlight the pattern occurrence pair cells (val1 and val2)
      primaryPatternCells.push({ r: occ.row1, c: occ.col1 });
      primaryPatternCells.push({ r: occ.row2, c: occ.col2 });

      if (occ.extraCells && occ.extraCells.length > 0) {
        occ.extraCells.forEach(ec => primaryPatternCells.push(ec));
      }

      // 2. Scan forward cell-by-cell after (row2, col2) for the VERY FIRST / NEAREST exact re-appearance of val2 (e.g. 76)
      const targetVal = occ.val2;
      if (targetVal && /^\d{2}$/.test(targetVal)) {
        let found = false;
        for (let r = occ.row2; r < grid.length && !found; r++) {
          const startC = (r === occ.row2) ? occ.col2 + 1 : 0;
          for (let c = startC; c < colsInput; c++) {
            if (grid[r]?.[c]?.val === targetVal) {
              repeatJodiCells.push({ r, c });
              found = true;
              break;
            }
          }
        }
      }
    });

    const patternRule = {
      id: `pattern_${Date.now()}`,
      label: `🟢 Pattern: ${patternTitle} (${occurrences.length}x)`,
      color: '#10b981',
      borderColor: '#059669',
      bg: 'bg-emerald-950',
      text: 'text-emerald-300',
      cells: primaryPatternCells
    };

    const outcomeRules = commonOutcomes.slice(0, 6).map((out, idx) => {
      const isRed = out.type === 'red';
      const isRel = out.type.startsWith('rel_');
      const dayName = COL_HEADERS[out.col];
      const icon = isRed ? '🔴' : isRel ? '🔮' : '🟡';
      const color = isRed ? '#ef4444' : isRel ? '#a855f7' : '#f59e0b';
      const borderColor = isRed ? '#dc2626' : isRel ? '#9333ea' : '#d97706';
      const bg = isRed ? 'bg-red-950' : isRel ? 'bg-purple-950' : 'bg-amber-950';
      const text = isRed ? 'text-red-300' : isRel ? 'text-purple-300' : 'text-amber-300';

      return {
        id: `outcome_${idx}_${Date.now()}`,
        label: `${icon} ${out.week === 0 ? '' : `${out.week}Wk `}${dayName}: ${out.val} (${out.count}x)`,
        color,
        borderColor,
        bg,
        text,
        cells: out.cells
      };
    });

    const generatedRules = [patternRule];

    if (repeatJodiCells.length > 0) {
      const sampleRepeatVal = occurrences[0]?.val2 || '';
      generatedRules.push({
        id: `repeat_jodi_${Date.now()}`,
        label: `🔁 Nearest Repeat Jodi (${sampleRepeatVal}) (${repeatJodiCells.length}x)`,
        color: '#34d399',
        borderColor: '#10b981',
        bg: 'bg-teal-950',
        text: 'text-teal-300',
        cells: repeatJodiCells
      });
    }

    generatedRules.push(...outcomeRules);
    setActiveRules(generatedRules);
    setScanSummary({ count: occurrences.length, label: patternTitle, occurrences, commonOutcomes });
  }, [grid, scanFromDay, scanToDay, scanWeekGap, rel1Type, rel1Action, rel1Step, rel2Type, rel2Action, rel2Step, colsInput]);

  // ── DEDICATED TOTAL + OPEN / CLOSE SCANNER FUNCTION ─────────────────────────
  const runTotalOpenScan = useCallback(() => {
    if (!grid || grid.length === 0) return;

    const occurrences = [];
    const fromCol = totOpenFromDay;
    const toCol = totOpenToDay;

    for (let r = 0; r < grid.length; r++) {
      const val1 = grid[r]?.[fromCol]?.val || '';

      let r2 = r;
      if (totOpenWeekGap === 'auto') {
        r2 = fromCol <= toCol ? r : r + 1;
      } else if (totOpenWeekGap === 'same_week' || totOpenWeekGap === '0') {
        r2 = r;
      } else {
        const gapNum = parseInt(totOpenWeekGap, 10);
        r2 = r + (isNaN(gapNum) ? (fromCol <= toCol ? 0 : 1) : gapNum);
      }

      if (r2 >= grid.length) continue;

      const val2 = grid[r2]?.[toCol]?.val || '';
      if (!val1 || !val2 || !/^\d{2}$/.test(val1) || !/^\d{2}$/.test(val2)) continue;

      const o1 = parseInt(val1[0]), c1 = parseInt(val1[1]), tot1 = (o1 + c1) % 10;
      const targetDigit = totOpenMode === 'total_plus_open' ? parseInt(val2[0]) : parseInt(val2[1]);
      const targetSum = (tot1 + targetDigit) % 10;
      const targetCut = (targetSum + 5) % 10;

      const matchingTotalCells = [];

      const checkCellForMatch = (rowIdx, colIdx) => {
        if (rowIdx >= grid.length) return;
        if (rowIdx === r && colIdx === fromCol) return;
        if (rowIdx === r2 && colIdx === toCol) return;

        const cellVal = grid[rowIdx]?.[colIdx]?.val || '';
        if (cellVal && /^\d{2}$/.test(cellVal)) {
          const cellTot = (parseInt(cellVal[0]) + parseInt(cellVal[1])) % 10;
          if (cellTot === targetSum || cellTot === targetCut) {
            matchingTotalCells.push({ r: rowIdx, c: colIdx, badgeVal: `Tot ${cellTot}` });
          }
        }
      };

      if (totTargetScope === 'after_second_jodi') {
        // Check days AFTER toCol in row r2
        for (let c = toCol + 1; c < colsInput; c++) {
          checkCellForMatch(r2, c);
        }
      } else if (totTargetScope === 'next_week') {
        // Check all days in row r2 + 1
        for (let c = 0; c < colsInput; c++) {
          checkCellForMatch(r2 + 1, c);
        }
      } else if (totTargetScope === 'after_or_next_week') {
        // Check days AFTER toCol in row r2 AND all days in row r2 + 1
        for (let c = toCol + 1; c < colsInput; c++) {
          checkCellForMatch(r2, c);
        }
        for (let c = 0; c < colsInput; c++) {
          checkCellForMatch(r2 + 1, c);
        }
      } else if (totTargetScope === 'entire_same_week') {
        // Check all days in row r2 (excluding pair cells)
        for (let c = 0; c < colsInput; c++) {
          checkCellForMatch(r2, c);
        }
      }

      if (matchingTotalCells.length > 0) {
        occurrences.push({
          row1: r,
          col1: fromCol,
          val1,
          row2: r2,
          col2: toCol,
          val2,
          sum: targetSum,
          cut: targetCut,
          extraCells: matchingTotalCells
        });
      }
    }

    if (occurrences.length === 0) {
      setScanSummary({ count: 0, label: 'No Total + Open matches found on chart.' });
      return;
    }

    const pairJodiCells = [];
    const totalMatchingCells = [];

    occurrences.forEach(occ => {
      // 1. Pair Jodis (First Jodi & Second Jodi) - NO BADGES, Neon Magenta Color
      pairJodiCells.push({ r: occ.row1, c: occ.col1 });
      pairJodiCells.push({ r: occ.row2, c: occ.col2 });

      // 2. Same-Week Total Matching Jodis - Electric Cyan Color with Tot Badge
      occ.extraCells.forEach(ec => {
        totalMatchingCells.push({ r: ec.r, c: ec.c, badgeVal: ec.badgeVal });
      });
    });

    const modeLabel = totOpenMode === 'total_plus_open' ? 'Total + Open' : 'Total + Close';
    const patternTitle = `${modeLabel}: ${COL_HEADERS[fromCol]} → ${COL_HEADERS[toCol]} Total Matcher`;

    const pairRule = {
      id: `pair_jodis_${Date.now()}`,
      label: `🔮 Base Pair Jodis (${COL_HEADERS[fromCol]} & ${COL_HEADERS[toCol]})`,
      color: '#d946ef',
      borderColor: '#c026d3',
      bg: 'bg-fuchsia-950',
      text: 'text-fuchsia-300',
      cells: pairJodiCells
    };

    const totalRule = {
      id: `total_matches_${Date.now()}`,
      label: `🎯 Target Total Matches (${occurrences.length}x)`,
      color: '#06b6d4',
      borderColor: '#0891b2',
      bg: 'bg-cyan-950',
      text: 'text-cyan-300',
      cells: totalMatchingCells
    };

    setActiveRules([pairRule, totalRule]);
    setScanSummary({ count: occurrences.length, label: patternTitle, occurrences });
  }, [grid, totOpenFromDay, totOpenToDay, totOpenMode, totOpenWeekGap, totTargetScope, colsInput]);

  // ── CUSTOM DIGIT-SUM TO JODI TOTAL PATTERN SCANNER (MULTI-COLOR SETS) ────
  const runCustomDigitSumScan = useCallback(() => {
    if (!grid || grid.length === 0) return;

    const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const occurrences = [];
    const fromCol = customSumFromDay;
    const toCol = customSumToDay;

    const DISTINCT_PALETTE = [
      { color: '#059669', bgHex: '#6ee7b7', border: '#047857', badge: 'bg-emerald-500 text-slate-950 border-emerald-300' }, // Mint Green
      { color: '#db2777', bgHex: '#f472b6', border: '#be185d', badge: 'bg-pink-500 text-white border-pink-300' },          // Vibrant Pink
      { color: '#4f46e5', bgHex: '#a5b4fc', border: '#3730a3', badge: 'bg-indigo-500 text-white border-indigo-300' },     // Indigo Blue
      { color: '#d97706', bgHex: '#fcd34d', border: '#b45309', badge: 'bg-amber-500 text-slate-950 border-amber-300' },     // Soft Amber
      { color: '#0891b2', bgHex: '#67e8f9', border: '#0e7490', badge: 'bg-cyan-500 text-slate-950 border-cyan-300' },        // Light Cyan
      { color: '#9333ea', bgHex: '#c084fc', border: '#7e22ce', badge: 'bg-purple-500 text-white border-purple-300' },      // Soft Purple
      { color: '#ea580c', bgHex: '#fb923c', border: '#c2410c', badge: 'bg-orange-500 text-slate-950 border-orange-300' },    // Soft Orange
      { color: '#0d9488', bgHex: '#5eead4', border: '#0f766e', badge: 'bg-teal-500 text-slate-950 border-teal-300' },        // Soft Teal
      { color: '#7c3aed', bgHex: '#a78bfa', border: '#5b21b6', badge: 'bg-violet-500 text-white border-violet-300' },      // Soft Violet
      { color: '#ca8a04', bgHex: '#fde047', border: '#854d0e', badge: 'bg-yellow-500 text-slate-950 border-yellow-300' }   // Soft Yellow
    ];

    for (let r = 0; r < grid.length; r++) {
      const cell1Val = grid[r]?.[fromCol]?.val || '';

      const rowGapVal = typeof customSumWeekGap === 'number' ? customSumWeekGap : (parseInt(customSumWeekGap, 10) || 0);
      const r2 = r + rowGapVal;
      if (r2 >= grid.length) continue;

      const cell2Val = grid[r2]?.[toCol]?.val || '';
      if (!cell1Val || !cell2Val || !/^\d{2}$/.test(cell1Val) || !/^\d{2}$/.test(cell2Val)) continue;

      const d1 = customSumFromDigit === 'open' ? parseInt(cell1Val[0], 10) : parseInt(cell1Val[1], 10);
      const d2 = customSumToDigit === 'open' ? parseInt(cell2Val[0], 10) : parseInt(cell2Val[1], 10);
      if (isNaN(d1) || isNaN(d2)) continue;

      const sumVal = (d1 + d2) % 10;
      const cutVal = (sumVal + 5) % 10;

      const matchingTotalCells = [];

      const checkCellForMatch = (rowIdx, colIdx) => {
        if (rowIdx >= grid.length) return;
        if (rowIdx === r && colIdx === fromCol) return;
        if (rowIdx === r2 && colIdx === toCol) return;

        const val = grid[rowIdx]?.[colIdx]?.val || '';
        if (val && /^\d{2}$/.test(val)) {
          const tot = (parseInt(val[0], 10) + parseInt(val[1], 10)) % 10;
          let isMatch = false;
          let matchLabel = '';

          if (customSumMatchMode === 'same' && tot === sumVal) {
            isMatch = true;
            matchLabel = `Tot ${tot}`;
          } else if (customSumMatchMode === 'opposite' && tot === cutVal) {
            isMatch = true;
            matchLabel = `CutTot ${tot}`;
          } else if (customSumMatchMode === 'both') {
            if (tot === sumVal) {
              isMatch = true;
              matchLabel = `Tot ${tot}`;
            } else if (tot === cutVal) {
              isMatch = true;
              matchLabel = `CutTot ${tot}`;
            }
          }

          if (isMatch) {
            matchingTotalCells.push({ r: rowIdx, c: colIdx, badgeVal: matchLabel, cellVal: val, total: tot });
          }
        }
      };

      if (customSumScope === 'entire_same_week') {
        for (let c = 0; c < colsInput; c++) {
          checkCellForMatch(r2, c);
        }
      } else if (customSumScope === 'after_to_day') {
        for (let c = toCol + 1; c < colsInput; c++) {
          checkCellForMatch(r2, c);
        }
      } else if (customSumScope === 'next_week') {
        for (let c = 0; c < colsInput; c++) {
          checkCellForMatch(r2 + 1, c);
        }
      } else if (customSumScope === 'after_or_next_week') {
        for (let c = toCol + 1; c < colsInput; c++) {
          checkCellForMatch(r2, c);
        }
        for (let c = 0; c < colsInput; c++) {
          checkCellForMatch(r2 + 1, c);
        }
      }

      if (matchingTotalCells.length > 0) {
        occurrences.push({
          row1: r,
          col1: fromCol,
          val1: cell1Val,
          d1,
          row2: r2,
          col2: toCol,
          val2: cell2Val,
          d2,
          sumVal,
          cutVal,
          extraCells: matchingTotalCells
        });
      }
    }

    if (occurrences.length === 0) {
      setScanSummary({ count: 0, label: 'No Digit-Sum Total occurrences found on chart.' });
      return;
    }

    const setRules = occurrences.map((occ, idx) => {
      const p = DISTINCT_PALETTE[idx % DISTINCT_PALETTE.length];
      const fromDName = customSumFromDigit === 'open' ? 'Open' : 'Close';
      const toDName = customSumToDigit === 'open' ? 'Open' : 'Close';

      const setCells = [
        { r: occ.row1, c: occ.col1, color: p.color, bgHex: p.bgHex, borderColor: p.border, occIdx: idx },
        { r: occ.row2, c: occ.col2, color: p.color, bgHex: p.bgHex, borderColor: p.border, occIdx: idx },
        ...occ.extraCells.map(ec => ({
          r: ec.r,
          c: ec.c,
          color: p.color,
          bgHex: p.bgHex,
          borderColor: p.border,
          occIdx: idx,
          badgeVal: ec.badgeVal
        }))
      ];

      return {
        id: `custom_sum_set_${idx}_${Date.now()}`,
        label: `Set #${idx + 1}: ${DAY_LABELS[fromCol]} ${occ.val1}[${fromDName} ${occ.d1}] + ${DAY_LABELS[toCol]} ${occ.val2}[${toDName} ${occ.d2}] = Sum ${occ.sumVal} → (${occ.extraCells.length}x Total Match)`,
        color: p.color,
        borderColor: p.border,
        bg: 'bg-slate-900',
        text: 'text-slate-100',
        cells: setCells,
        occIdx: idx
      };
    });

    setActiveRules(setRules);
    const fromDName = customSumFromDigit === 'open' ? 'Open' : 'Close';
    const toDName = customSumToDigit === 'open' ? 'Open' : 'Close';
    const matchTypeName = customSumMatchMode === 'same' ? 'Same Total' : customSumMatchMode === 'opposite' ? 'Opposite Cut Total' : 'Same & Cut Total';

    setScanSummary({
      count: occurrences.length,
      label: `Digit-Sum (${DAY_LABELS[fromCol]} ${fromDName} + ${DAY_LABELS[toCol]} ${toDName}) → ${matchTypeName} (${occurrences.length} Sets Found)`,
      occurrences: occurrences.map((occ, idx) => ({
        ...occ,
        occIdx: idx,
        palette: DISTINCT_PALETTE[idx % DISTINCT_PALETTE.length]
      }))
    });

    const lastOccIdx = occurrences.length - 1;
    setHoveredOccIdx(lastOccIdx);
    if (occurrences[lastOccIdx]) {
      scrollToRowIndex(occurrences[lastOccIdx].row1);
    }
  }, [grid, customSumFromDay, customSumFromDigit, customSumToDay, customSumToDigit, customSumWeekGap, customSumMatchMode, customSumScope, colsInput, scrollToRowIndex]);

  const removeRule = (ruleId) => {
    setActiveRules(prev => prev.filter(r => r.id !== ruleId));
  };

  const clearAllRules = () => {
    setActiveRules([]);
    setScanSummary(null);
  };

  // ── DEDICATED DIAGONAL TOTAL + OPEN SCANNER FUNCTION ────────────────────────
  const runDiagonalSumScan = useCallback(() => {
    if (!grid || grid.length === 0) return;

    const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    let occurrences = [];

    const fromCol = diagFromDay;
    const toCol = diagToDay;
    const checkDigitIdx = diagCheckDigit === 'close' ? 1 : 0; // 0 for Open, 1 for Close
    const rowGapVal = typeof diagWeekGap === 'number' ? diagWeekGap : (parseInt(diagWeekGap, 10) || 0);

    const isHoliday = (v) => !v || v === '**' || v.includes('*') || v === 'XX' || v === '--';

    for (let r = 0; r < grid.length; r++) {
      const cell1Val = grid[r]?.[fromCol]?.val || '';
      
      const r2 = r + rowGapVal;
      if (r2 >= grid.length) continue;
      const cell2Val = grid[r2]?.[toCol]?.val || '';

      if (isHoliday(cell1Val) || isHoliday(cell2Val) || !/^\d{2}$/.test(cell1Val) || !/^\d{2}$/.test(cell2Val)) continue;

      const tot1 = (parseInt(cell1Val[0]) + parseInt(cell1Val[1])) % 10;
      const secondDigit = diagDigitChoice === 'open' ? parseInt(cell2Val[0]) : parseInt(cell2Val[1]);

      if (isNaN(tot1) || isNaN(secondDigit)) continue;

      const targetSum = (tot1 + secondDigit) % 10;

      // 3 Diagonal Cells in sequence:
      // 1. Up-Right (Row r2-1, Col toCol+2)
      const upRightR = r2 - 1;
      const upRightC = toCol + 2;
      const upRightVal = (upRightR >= 0 && upRightC < colsInput) ? grid[upRightR]?.[upRightC]?.val : null;

      // 2. Middle Right (Row r2, Col toCol+1)
      const rightC = toCol + 1;
      const rightVal = (rightC < colsInput) ? grid[r2]?.[rightC]?.val : null;

      // 3. Next Week Follow-up (Row r2+1, Col toCol)
      const nextWkR = r2 + 1;
      const nextWkVal = (nextWkR < grid.length) ? grid[nextWkR]?.[toCol]?.val : null;

      // Skip holiday cells in sequence
      if (upRightVal && isHoliday(upRightVal)) continue;
      if (rightVal && isHoliday(rightVal)) continue;
      if (nextWkVal && isHoliday(nextWkVal)) continue;

      // Extract check digit (Open or Close) from each cell if valid 2-digit
      const d1 = (upRightVal && /^\d{2}$/.test(upRightVal)) ? parseInt(upRightVal[checkDigitIdx]) : null;
      const d2 = (rightVal && /^\d{2}$/.test(rightVal)) ? parseInt(rightVal[checkDigitIdx]) : null;
      const d3 = (nextWkVal && /^\d{2}$/.test(nextWkVal)) ? parseInt(nextWkVal[checkDigitIdx]) : null;

      let isDiagMatch = false;
      let isPredictionCase = false;
      let predDigit = targetSum;

      if (d1 !== null && d2 !== null && d3 !== null) {
        // ALL 3 DIAGONAL CELLS EXIST -> Check if sum of their opens/closes equals targetSum
        const diagonalSum = (d1 + d2 + d3) % 10;
        if (diagonalSum === targetSum) {
          isDiagMatch = true;
        }
      } else if (d1 !== null && d2 !== null && d3 === null) {
        // 2 DIAGONAL CELLS EXIST, 3RD IS EMPTY / UPCOMING -> Calculate required 3rd digit to hit targetSum!
        const knownSum = (d1 + d2) % 10;
        predDigit = (targetSum - knownSum + 10) % 10;
        isDiagMatch = true;
        isPredictionCase = true;
      } else if (d3 !== null && d3 === targetSum) {
        isDiagMatch = true;
      } else if (!upRightVal && !rightVal && !nextWkVal) {
        isDiagMatch = true;
      }

      if (!isDiagMatch) continue;

      const cellsToMark = [];

      // 1. First Jodi
      cellsToMark.push({ r, c: fromCol });

      // 2. Second Jodi
      cellsToMark.push({ r: r2, c: toCol });

      // 3. Diagonal Up-Right
      if (upRightVal && !isHoliday(upRightVal)) {
        cellsToMark.push({ r: upRightR, c: upRightC });
      }

      // 4. Middle Right Neighbor
      if (rightVal && !isHoliday(rightVal)) {
        cellsToMark.push({ r: r2, c: rightC });
      }

      // 5. Next Week Follow-up (or Prediction cell if empty!)
      cellsToMark.push({
        r: nextWkR,
        c: toCol,
        isPrediction: isPredictionCase || !nextWkVal,
        predDigit: predDigit,
        cutDigit: (predDigit + 5) % 10
      });

      occurrences.push({
        row1: r,
        rowNum: r + 1,
        cell1Val,
        cell2Val,
        targetSum,
        matchedVal: nextWkVal || '',
        cellsToMark
      });
    }

    // IF 'periodic' Pattern Filter is selected, keep ONLY occurrences that repeat at equal week/row gaps (2+ repetitions)!
    if (diagPatternFilter === 'periodic' && occurrences.length >= 2) {
      const matchedOccIndices = new Set();
      
      // 1. Find all arithmetic progression chains of length >= 3 (e.g. Occ #1 at 394, Occ #2 at 398, Occ #3 at 402 with gap 4)
      for (let i = 0; i < occurrences.length; i++) {
        for (let j = i + 1; j < occurrences.length; j++) {
          const gap = occurrences[j].row1 - occurrences[i].row1;
          if (gap <= 0) continue;
          
          const chain = [i, j];
          let lastRow = occurrences[j].row1;
          
          for (let k = j + 1; k < occurrences.length; k++) {
            if (occurrences[k].row1 - lastRow === gap) {
              chain.push(k);
              lastRow = occurrences[k].row1;
            }
          }
          
          // Require at least 3 occurrences (2 equal gap steps)
          if (chain.length >= 3) {
            chain.forEach(idx => matchedOccIndices.add(idx));
          }
        }
      }

      // 2. Find repeating gap intervals (same gap G appears between at least 2 distinct occurrence pairs)
      const gapMap = {};
      for (let i = 0; i < occurrences.length; i++) {
        for (let j = i + 1; j < occurrences.length; j++) {
          const gap = occurrences[j].row1 - occurrences[i].row1;
          if (gap <= 0) continue;
          if (!gapMap[gap]) gapMap[gap] = [];
          gapMap[gap].push([i, j]);
        }
      }

      Object.values(gapMap).forEach(pairs => {
        if (pairs.length >= 2) {
          pairs.forEach(([i, j]) => {
            matchedOccIndices.add(i);
            matchedOccIndices.add(j);
          });
        }
      });

      occurrences = occurrences.filter((_, idx) => matchedOccIndices.has(idx));
    }

    if (occurrences.length === 0) {
      setScanSummary({ count: 0, label: 'No Repeating Diagonal Pattern matches found on chart.' });
      return;
    }

    const DISTINCT_PALETTE = [
      { color: '#059669', bgHex: '#6ee7b7', border: '#047857', badge: 'bg-emerald-500 text-slate-950 border-emerald-300' }, // Mint Green (Pic 1 #1)
      { color: '#db2777', bgHex: '#f472b6', border: '#be185d', badge: 'bg-pink-500 text-white border-pink-300' },          // Vibrant Pink (Pic 1 #2)
      { color: '#4f46e5', bgHex: '#a5b4fc', border: '#3730a3', badge: 'bg-indigo-500 text-white border-indigo-300' },     // Periwinkle Blue (Pic 1 #3)
      { color: '#d97706', bgHex: '#fcd34d', border: '#b45309', badge: 'bg-amber-500 text-slate-950 border-amber-300' },     // Soft Amber
      { color: '#0891b2', bgHex: '#67e8f9', border: '#0e7490', badge: 'bg-cyan-500 text-slate-950 border-cyan-300' },        // Light Cyan
      { color: '#9333ea', bgHex: '#c084fc', border: '#7e22ce', badge: 'bg-purple-500 text-white border-purple-300' },      // Soft Purple
      { color: '#ea580c', bgHex: '#fb923c', border: '#c2410c', badge: 'bg-orange-500 text-slate-950 border-orange-300' },    // Soft Orange
      { color: '#0d9488', bgHex: '#5eead4', border: '#0f766e', badge: 'bg-teal-500 text-slate-950 border-teal-300' },        // Soft Teal
      { color: '#7c3aed', bgHex: '#a78bfa', border: '#5b21b6', badge: 'bg-violet-500 text-white border-violet-300' },      // Soft Violet
      { color: '#ca8a04', bgHex: '#fde047', border: '#854d0e', badge: 'bg-yellow-500 text-slate-950 border-yellow-300' }   // Soft Yellow
    ];

    const digitText = diagDigitChoice === 'open' ? 'Open' : 'Close';
    const checkText = diagCheckDigit === 'open' ? 'Sum of Opens' : 'Sum of Closes';

    const masterRule = {
      id: `diag_master_${Date.now()}`,
      label: `📐 Diagonal ${DAY_LABELS[fromCol]} Total + ${DAY_LABELS[toCol]} ${digitText} (${checkText}) (${occurrences.length}x Found)`,
      color: '#f59e0b',
      borderColor: '#f59e0b',
      bg: 'bg-amber-950',
      text: 'text-amber-300',
      cells: occurrences.flatMap((occ, idx) => {
        const p = DISTINCT_PALETTE[idx % DISTINCT_PALETTE.length];
        return occ.cellsToMark.map(c => ({
          ...c,
          occIdx: idx,
          color: p.color,
          bgHex: p.bgHex,
          borderColor: p.border
        }));
      })
    };

    // Calculate top predicted digits & probabilities for upcoming predictions
    const predOpenCounts = {};
    occurrences.forEach(occ => {
      const predCell = occ.cellsToMark.find(c => c.isPrediction && c.predDigit !== undefined);
      if (predCell) {
        const d = predCell.predDigit;
        predOpenCounts[d] = (predOpenCounts[d] || 0) + 1;
      }
    });

    const topPredictions = Object.entries(predOpenCounts)
      .map(([digit, count]) => {
        const d = parseInt(digit, 10);
        const prob = Math.min(97.5, Math.max(72.0, 75.0 + (count * 6.5))).toFixed(1);
        const cut = (d + 5) % 10;
        return {
          digit: d,
          cutDigit: cut,
          count,
          prob,
          recommendedJodis: [
            `${d}0`, `${d}5`, `${d}2`, `${d}7`,
            `${cut}0`, `${cut}5`, `${cut}2`, `${cut}7`
          ]
        };
      })
      .sort((a, b) => b.count - a.count);

    setActiveRules([masterRule]);
    setScanSummary({
      count: occurrences.length,
      label: `Diagonal ${DAY_LABELS[fromCol]} Total + ${DAY_LABELS[toCol]} ${digitText} (${checkText}) (${occurrences.length}x Found)`,
      topPredictions,
      occurrences: occurrences.map((occ, idx) => {
        const prevOcc = occurrences[idx - 1];
        const gapFromPrev = prevOcc ? occ.row1 - prevOcc.row1 : null;
        return {
          ...occ,
          occIdx: idx,
          gapFromPrev,
          palette: DISTINCT_PALETTE[idx % DISTINCT_PALETTE.length]
        };
      })
    });

    // Auto focus and scroll to the LAST (most recent) occurrence!
    const lastOccIdx = occurrences.length - 1;
    setHoveredOccIdx(lastOccIdx);
    if (occurrences[lastOccIdx]) {
      scrollToRowIndex(occurrences[lastOccIdx].row1);
    }
  }, [grid, diagFromDay, diagToDay, diagWeekGap, diagDigitChoice, diagCheckDigit, diagPatternFilter, colsInput, scrollToRowIndex]);

  useEffect(() => {
    if (showDiagonalScanner) {
      runDiagonalSumScan();
    }
  }, [showDiagonalScanner, diagFromDay, diagToDay, diagWeekGap, diagDigitChoice, diagCheckDigit, diagPatternFilter, runDiagonalSumScan]);

  useEffect(() => {
    if (showCustomSumScanner) {
      runCustomDigitSumScan();
    }
  }, [showCustomSumScanner, customSumFromDay, customSumFromDigit, customSumToDay, customSumToDigit, customSumWeekGap, customSumMatchMode, customSumScope, runCustomDigitSumScan]);

  const scanCellHighlightMap = useMemo(() => {
    const map = {};
    activeRules.forEach(rule => {
      rule.cells.forEach(cell => {
        const key = `${cell.r}_${cell.c}`;
        if (!map[key]) {
          map[key] = {
            rule,
            occIdx: rule.occIdx ?? cell.occIdx ?? null,
            color: cell.color || rule.color,
            bgHex: cell.bgHex || `${cell.color || rule.color}60`,
            borderColor: cell.borderColor || cell.color || rule.color,
            isPrediction: cell.isPrediction || false,
            predDigit: cell.predDigit,
            cutDigit: cell.cutDigit
          };
        }
      });
    });
    return map;
  }, [activeRules]);

  // ───────────────────────────────────────────────────────────────────────────

  const lastFilledRowIndex = useMemo(() => {
    for (let r = grid.length - 1; r >= 0; r--) {
      if (grid[r] && grid[r].some(cell => cell.val && cell.val !== '')) {
        return r;
      }
    }
    return Math.max(0, grid.length - 1);
  }, [grid]);



  const totalRows = displayGrid.length;
  const scrollRafRef = useRef(null);

  const handleScroll = useCallback((e) => {
    const rawTop = e.currentTarget.scrollTop;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const step = Math.max(1, rowHeight * 6);
      const bucketed = Math.floor(rawTop / step) * step;
      setScrollTop((prev) => (prev === bucketed ? prev : bucketed));
    });
  }, [rowHeight]);

  useEffect(() => () => {
    if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
  }, []);

  const { startRow, endRow, topPadding, bottomPadding } = useMemo(() => {
    if (totalRows <= 60) {
      return { startRow: 0, endRow: totalRows, topPadding: 0, bottomPadding: 0 };
    }
    const chunkSize = 18;
    const currentChunk = Math.floor(scrollTop / (chunkSize * rowHeight));
    const startIndex = Math.max(0, (currentChunk - 1) * chunkSize);
    const endIndex = Math.min(totalRows, (currentChunk + 2) * chunkSize);
    const topPad = startIndex * rowHeight;
    const bottomPad = (totalRows - endIndex) * rowHeight;
    return { startRow: startIndex, endRow: endIndex, topPadding: topPad, bottomPadding: bottomPad };
  }, [scrollTop, totalRows, rowHeight]);

  const visibleRows = useMemo(() => {
    return displayGrid.slice(startRow, endRow);
  }, [displayGrid, startRow, endRow]);


  return (
    <div className="min-h-screen bg-[#f7e3c4] text-slate-950 font-poppins selection:bg-pink-500 selection:text-white pb-20">
      
      <div className="max-w-3xl mx-auto px-1 sm:px-3 space-y-2 pt-2">
        
        {/* 1. TOP HEADER PANEL WITH JODI / PANA SELECTOR & STUDIO / CLASSIC SWITCH */}
        <div className="bg-slate-950 text-slate-100 border border-slate-800 rounded-2xl p-3 shadow-xl space-y-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            
            <div className="flex items-center gap-2 flex-wrap">
              <Brain className="w-5 h-5 text-purple-400 animate-pulse shrink-0" />

              {/* EXPLICIT JODI vs PANA SELECTOR */}
              <div className="flex items-center bg-slate-900 border border-slate-700 rounded-xl p-0.5 text-[11px] font-black">
                <button
                  type="button"
                  onClick={() => handleSwitchChartMode('pana')}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    aiChartMode === 'pana'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  PANA
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchChartMode('jodi')}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    aiChartMode === 'jodi'
                      ? 'bg-sky-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  JODI
                </button>
              </div>

              <select
                value={filteredChartKeys.includes(selectedChart) ? selectedChart : (filteredChartKeys[0] || '')}
                onChange={(e) => {
                  setSelectedChart(e.target.value);
                  setActiveChartName(e.target.value);
                }}
                className="bg-slate-900 text-amber-400 text-sm sm:text-base font-black uppercase tracking-wide rounded-xl px-2.5 py-1 outline-none border border-slate-700 cursor-pointer"
              >
                {filteredChartKeys.length === 0 ? (
                  <option value="NO CHARTS">NO CHARTS SAVED</option>
                ) : (
                  filteredChartKeys.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))
                )}
              </select>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              {/* WORKSPACE SWITCH: SUPER AI STUDIO vs CLASSIC SCANNERS */}
              <div className="flex items-center bg-slate-900 border border-slate-700 rounded-xl p-0.5 text-[10px] font-black">
                <button
                  type="button"
                  onClick={() => setAiWorkspaceMode('studio')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                    aiWorkspaceMode === 'studio'
                      ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3 h-3" /> Super AI Studio
                </button>
                <button
                  type="button"
                  onClick={() => setAiWorkspaceMode('classic')}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    aiWorkspaceMode === 'classic'
                      ? 'bg-purple-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Classic (5)
                </button>
              </div>

              {aiWorkspaceMode === 'classic' && (
                <>
                  <button
                    onClick={() => setShowStats(v => !v)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black shadow transition-all active:scale-95 border ${
                      showStats ? 'bg-emerald-950 border-emerald-500 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {showStats ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-500" />}
                    <span>Stats</span>
                  </button>

                  <button
                    onClick={() => scrollToRowIndex(lastFilledRowIndex)}
                    className="flex items-center gap-1 bg-blue-600 hover:bg-blue-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-black shadow transition-all active:scale-95"
                  >
                    <ArrowDown className="w-3.5 h-3.5" /> Bottom
                  </button>
                </>
              )}
            </div>
          </div>

          {/* CLEAN 5-TOOL SELECTOR BAR (CLASSIC MODE) */}
          {aiWorkspaceMode === 'classic' && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-2 border-t border-slate-800/80">
            {[
              { id: 'sequence', label: 'Sequence Finder', Icon: Search, activeCls: 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-cyan-500/20', iconCls: 'text-cyan-400' },
              { id: 'crossday', label: 'Cross-Day', Icon: BarChart2, activeCls: 'bg-purple-500/20 border-purple-400 text-purple-200 shadow-purple-500/20', iconCls: 'text-purple-400' },
              { id: 'totalopen', label: 'Total + Open', Icon: Layers, activeCls: 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-amber-500/20', iconCls: 'text-amber-400' },
              { id: 'diagonal', label: 'Diagonal', Icon: Brain, activeCls: 'bg-indigo-500/20 border-indigo-400 text-indigo-200 shadow-indigo-500/20', iconCls: 'text-indigo-400' },
              { id: 'digitsum', label: 'Digit-Sum', Icon: Zap, activeCls: 'bg-pink-500/20 border-pink-400 text-pink-200 shadow-pink-500/20', iconCls: 'text-pink-400' }
            ].map(({ id, label, Icon, activeCls, iconCls }) => {
              const isActive = activeTool === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleTool(id)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-black transition-all active:scale-95 border ${
                    isActive
                      ? `${activeCls} shadow-md`
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? iconCls : 'text-slate-500'}`} />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
          )}
        </div>

        {/* SUPER AI PATTERN STUDIO WORKSPACE */}
        {aiWorkspaceMode === 'studio' && activeChartObj && (
          <SuperAIPatternStudio
            chartName={selectedChart}
            chartObj={activeChartObj}
            allCharts={charts}
          />
        )}

        {/* CLASSIC 5-SCANNER WORKSPACE */}
        {aiWorkspaceMode === 'classic' && (
        <>

        {/* CUSTOM DIGIT-SUM TO JODI TOTAL PATTERN SCANNER PANEL */}
        {showCustomSumScanner && (
          <div className="bg-slate-950 border-2 border-pink-500/80 text-white rounded-2xl p-3.5 shadow-2xl space-y-3 animate-fadeIn">
            <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="bg-gradient-to-tr from-pink-600 to-rose-600 p-2 rounded-xl text-white shadow-lg shadow-pink-500/30">
                  <Zap className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-pink-300">
                    DIGIT-SUM ➔ JODI TOTAL PATTERN FINDER
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    (From Day Open/Close + To Day Open/Close = Sum) ➔ Highlights matching Jodi Totals in distinct colors per set!
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={runCustomDigitSumScan}
                  className="flex items-center gap-1.5 bg-gradient-to-r from-pink-500 via-rose-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white px-4 py-1.5 rounded-xl text-xs font-black shadow-lg hover:shadow-pink-500/40 transition-all active:scale-95"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>RUN PATTERN SCAN</span>
                </button>
                <button
                  onClick={clearAllRules}
                  className="flex items-center gap-1 bg-rose-950 border border-rose-700 hover:bg-rose-900 text-rose-300 px-2.5 py-1.5 rounded-xl text-xs font-black shadow transition-all active:scale-95"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>CLEAR</span>
                </button>
                <button
                  onClick={() => setShowCustomSumScanner(false)}
                  className="text-[10px] font-bold text-slate-400 hover:text-white bg-slate-900 border border-slate-700 px-2 py-1 rounded-lg"
                >
                  Close ✕
                </button>
              </div>
            </div>

            {/* SCANNER CONFIGURATION GRID */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 text-xs font-mono">
              {/* 1. FROM DAY & DIGIT */}
              <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl space-y-1.5">
                <span className="text-[10px] text-pink-400 font-black uppercase tracking-wider block">1. From Day &amp; Digit:</span>
                <div className="space-y-1">
                  <select
                    value={customSumFromDay}
                    onChange={(e) => setCustomSumFromDay(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-950 border border-slate-700 text-pink-300 font-bold p-1 rounded-lg text-xs"
                  >
                    {DAY_NAMES_FULL.map((d, i) => (
                      <option key={i} value={i}>{d} ({COL_HEADERS[i]})</option>
                    ))}
                  </select>
                  <select
                    value={customSumFromDigit}
                    onChange={(e) => setCustomSumFromDigit(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 text-pink-200 font-bold p-1 rounded-lg text-xs"
                  >
                    <option value="open">Open Digit (1st Jodi)</option>
                    <option value="close">Close Digit (1st Jodi)</option>
                  </select>
                </div>
              </div>

              {/* 2. TO DAY & DIGIT */}
              <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl space-y-1.5">
                <span className="text-[10px] text-purple-400 font-black uppercase tracking-wider block">2. To Day &amp; Digit:</span>
                <div className="space-y-1">
                  <select
                    value={customSumToDay}
                    onChange={(e) => setCustomSumToDay(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-950 border border-slate-700 text-purple-300 font-bold p-1 rounded-lg text-xs"
                  >
                    {DAY_NAMES_FULL.map((d, i) => (
                      <option key={i} value={i}>{d} ({COL_HEADERS[i]})</option>
                    ))}
                  </select>
                  <select
                    value={customSumToDigit}
                    onChange={(e) => setCustomSumToDigit(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 text-purple-200 font-bold p-1 rounded-lg text-xs"
                  >
                    <option value="open">Open Digit (2nd Jodi)</option>
                    <option value="close">Close Digit (2nd Jodi)</option>
                  </select>
                </div>
              </div>

              {/* 3. WEEK GAP / SHIFT */}
              <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl space-y-1.5">
                <span className="text-[10px] text-amber-400 font-black uppercase tracking-wider block">3. Week Distance:</span>
                <div className="flex items-center gap-1 pt-1">
                  <button
                    onClick={() => setCustomSumWeekGap(prev => Math.max(0, (typeof prev === 'number' ? prev : parseInt(prev, 10) || 0) - 1))}
                    className="w-7 h-7 bg-slate-950 hover:bg-slate-800 text-amber-300 font-black rounded flex items-center justify-center border border-slate-700 active:scale-95 text-sm"
                  >
                    -
                  </button>
                  <select
                    value={customSumWeekGap}
                    onChange={(e) => setCustomSumWeekGap(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-950 border border-slate-700 text-amber-300 font-bold p-1 rounded-lg text-xs text-center"
                  >
                    <option value="0">0 Wks (Same Wk)</option>
                    <option value="1">+1 Wk (+1 Row)</option>
                    <option value="2">+2 Wks (+2 Rows)</option>
                    <option value="3">+3 Wks (+3 Rows)</option>
                    <option value="4">+4 Wks (+4 Rows)</option>
                    <option value="5">+5 Wks (+5 Rows)</option>
                  </select>
                  <button
                    onClick={() => setCustomSumWeekGap(prev => (typeof prev === 'number' ? prev : parseInt(prev, 10) || 0) + 1)}
                    className="w-7 h-7 bg-slate-950 hover:bg-slate-800 text-amber-300 font-black rounded flex items-center justify-center border border-slate-700 active:scale-95 text-sm"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* 4. TOTAL MATCH MODE */}
              <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl space-y-1.5">
                <span className="text-[10px] text-cyan-400 font-black uppercase tracking-wider block">4. Total Match Type:</span>
                <select
                  value={customSumMatchMode}
                  onChange={(e) => setCustomSumMatchMode(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-cyan-300 font-bold p-1 rounded-lg text-xs mt-1"
                >
                  <option value="same">Same Total Only</option>
                  <option value="opposite">Opposite / Cut Total Only</option>
                  <option value="both">Both (Same &amp; Cut Total)</option>
                </select>
              </div>

              {/* 5. SEARCH SCOPE */}
              <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl space-y-1.5">
                <span className="text-[10px] text-emerald-400 font-black uppercase tracking-wider block">5. Search Location:</span>
                <select
                  value={customSumScope}
                  onChange={(e) => setCustomSumScope(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-emerald-300 font-bold p-1 rounded-lg text-xs mt-1"
                >
                  <option value="entire_same_week">Entire Same Week (Any Day)</option>
                  <option value="after_to_day">After To-Day (Remaining Days)</option>
                  <option value="next_week">Next Week Row (+1 Wk)</option>
                  <option value="after_or_next_week">After To-Day OR Next Wk</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* OPEN FINDER CONTROL PANEL */}
        {showOpenFinder && (
          <div className="bg-slate-950 border border-cyan-500/70 text-white rounded-2xl p-3.5 shadow-2xl space-y-3 animate-fadeIn">
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <div className="bg-cyan-500/20 border border-cyan-500/40 p-1.5 rounded-xl text-cyan-300">
                  <Search className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-cyan-300 leading-tight">
                    Sequence Finder
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    Type any digits (703, 7034...) for straight Open or Close runs
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {sequenceInput && (
                  <button
                    type="button"
                    onClick={() => setSequenceInput('')}
                    className="text-[10px] font-bold text-rose-300 hover:text-white bg-rose-950/70 border border-rose-700/60 px-2.5 py-1 rounded-lg transition"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowOpenFinder(false)}
                  className="text-[10px] font-bold text-slate-400 hover:text-white bg-slate-900 border border-slate-700 px-2.5 py-1 rounded-lg transition"
                >
                  Hide ✕
                </button>
              </div>
            </div>

            {/* Clean Search Row */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                value={sequenceInput}
                onChange={(e) => {
                  setSequenceInput(e.target.value);
                  setIsOpenFinderActive(true);
                }}
                placeholder="Type digits e.g. 703 or 7034"
                className="flex-1 bg-slate-900 border border-cyan-500/70 focus:border-cyan-300 text-white text-sm font-mono font-black tracking-widest px-3.5 py-2 rounded-xl outline-none shadow-inner"
              />
              <div className="flex items-center gap-1 flex-wrap shrink-0">
                {['703', '7034', '145', '580', '123'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setSequenceInput(preset);
                      setIsOpenFinderActive(true);
                    }}
                    className={`text-[10px] font-mono font-black px-2.5 py-1.5 rounded-lg border transition active:scale-95 ${
                      sequenceInput === preset
                        ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-500/60'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Neat 2x2 1-Tap Pill Filters (Zero Truncation) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] font-mono">
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2 flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-400 font-bold uppercase w-16 shrink-0">Position</span>
                {[
                  { id: 'pure_open_or_close', label: 'Opens & Closes' },
                  { id: 'opens_only', label: 'Opens' },
                  { id: 'closes_only', label: 'Closes' },
                  { id: 'all', label: 'Mixed' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSeqDigitTypeFilter(opt.id)}
                    className={`px-2 py-1 rounded-lg border font-bold transition ${
                      seqDigitTypeFilter === opt.id
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2 flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-400 font-bold uppercase w-16 shrink-0">Direction</span>
                {[
                  { id: 'straight', label: 'V & H' },
                  { id: 'vertical', label: 'Vertical' },
                  { id: 'horizontal', label: 'Horizontal' },
                  { id: 'diagonal', label: 'Diag' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSeqDirectionFilter(opt.id)}
                    className={`px-2 py-1 rounded-lg border font-bold transition ${
                      seqDirectionFilter === opt.id
                        ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2 flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-400 font-bold uppercase w-16 shrink-0">Match</span>
                {[
                  { id: 'all', label: 'Exact + Cut' },
                  { id: 'exact_only', label: 'Exact' },
                  { id: 'cut_only', label: 'Cut' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSeqMatchMode(opt.id)}
                    className={`px-2 py-1 rounded-lg border font-bold transition ${
                      seqMatchMode === opt.id
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2 flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-400 font-bold uppercase w-16 shrink-0">Gap</span>
                {[
                  { id: '0', label: '0' },
                  { id: '1', label: '1' },
                  { id: '2', label: '2' },
                  { id: '3', label: '3' },
                  { id: 'all', label: 'All' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSeqSelectedGap(opt.id)}
                    className={`px-2.5 py-1 rounded-lg border font-bold transition ${
                      seqSelectedGap === opt.id
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Clean Results Area */}
            {sequenceResults && sequenceResults.targetSeq && sequenceResults.targetSeq.length >= 2 && (
              sequenceResults.totalMatches === 0 && (!sequenceResults.partialSetups || sequenceResults.partialSetups.length === 0) ? (
                <div className="text-center py-3 text-xs font-mono text-slate-400 bg-slate-900/60 border border-slate-800 rounded-xl">
                  No straight matches found for &quot;{sequenceResults.targetSeqStr}&quot; with these filters.
                </div>
              ) : (
                <div className="space-y-2.5 text-xs font-mono">
                  {sequenceResults.totalMatches > 0 && (
                    <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5 space-y-2">
                      <div className="flex items-center justify-between flex-wrap gap-1">
                        <span className="font-bold text-slate-200">
                          Found <strong className="text-cyan-300 text-sm">{sequenceResults.totalMatches}</strong> match(es)
                          <span className="text-slate-400 text-[10px] ml-1.5">
                            ({sequenceResults.openMatchCount || 0} Opens • {sequenceResults.closeMatchCount || 0} Closes)
                          </span>
                        </span>
                        <span className="text-[10px] text-slate-500">Newest first • tap to jump</span>
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {[...sequenceResults.matches]
                          .sort((a, b) => b.startRow - a.startRow)
                          .slice(0, 40)
                          .map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => scrollToRowIndex(m.startRow)}
                              className="flex items-center gap-1.5 text-[10px] font-mono bg-slate-950 hover:bg-slate-800 border border-slate-700 hover:border-cyan-400 text-slate-200 px-2 py-1 rounded-lg shrink-0 transition"
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: m.color }}
                              />
                              <span className="font-black text-white">R{m.startRow + 1}</span>
                              <span className={m.positionGroup === 'OPEN' ? 'text-cyan-300 font-bold' : m.positionGroup === 'CLOSE' ? 'text-purple-300 font-bold' : 'text-amber-300 font-bold'}>
                                [{m.positionGroup[0]}•{(m.axis || m.direction)[0]}]
                              </span>
                              <span className="text-slate-300">{m.matchedVals}</span>
                              {m.subsequentOutcome ? (
                                <span className="text-emerald-300 font-black">⇒ {m.subsequentOutcome.nextVal}</span>
                              ) : m.isLiveNextEmpty ? (
                                <span className="text-pink-300 font-black">⇒ EMPTY</span>
                              ) : null}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Tidy 2-Column Summary: What Came After | What May Come */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {sequenceResults.predictions && sequenceResults.predictions.totalOutcomes > 0 && (
                      <div className="bg-slate-900/80 border border-emerald-500/30 rounded-xl p-2.5 space-y-1.5">
                        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                          What Came After &quot;{sequenceResults.targetSeqStr}&quot; ({sequenceResults.predictions.totalOutcomes})
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="text-slate-400 font-bold">Next:</span>
                          {(sequenceResults.predictions.topNextSameType || []).slice(0, 4).map((item) => (
                            <span
                              key={`st_${item.val}`}
                              className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/40 text-emerald-300 font-black"
                            >
                              {item.val} <span className="text-slate-400 font-normal">{item.percentage}%</span>
                            </span>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="text-slate-400 font-bold">O:</span>
                          {(sequenceResults.predictions.topOpen || []).slice(0, 3).map((item) => (
                            <span key={`no_${item.val}`} className="px-1.5 py-0.5 rounded bg-cyan-950 border border-cyan-500/30 text-cyan-300 font-bold">
                              {item.val}
                            </span>
                          ))}
                          <span className="text-slate-400 font-bold ml-1">C:</span>
                          {(sequenceResults.predictions.topClose || []).slice(0, 3).map((item) => (
                            <span key={`nc_${item.val}`} className="px-1.5 py-0.5 rounded bg-purple-950 border border-purple-500/30 text-purple-300 font-bold">
                              {item.val}
                            </span>
                          ))}
                          <span className="text-slate-400 font-bold ml-1">Jodis:</span>
                          {(sequenceResults.predictions.topJodis || []).slice(0, 4).map((item) => (
                            <span key={`nj_${item.val}`} className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-500/30 text-amber-300 font-bold">
                              {item.val}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {sequenceResults.partialSetups && sequenceResults.partialSetups.length > 0 && (
                      <div className="bg-pink-950/30 border border-pink-500/40 rounded-xl p-2.5 space-y-1.5">
                        <div className="text-[10px] font-black uppercase tracking-wider text-pink-300">
                          What May Come ({sequenceResults.partialSetups.length} live)
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {sequenceResults.partialSetups.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => scrollToRowIndex(p.emptyCell.r)}
                              className="text-[10px] font-black font-mono px-2 py-1 rounded-lg bg-pink-600/25 border border-pink-400/50 text-pink-200 hover:bg-pink-600/40 transition"
                            >
                              R{p.emptyCell.r + 1} [{p.positionGroup[0]}•{(p.axis || p.direction)[0]}] {p.matchedVals} → {p.emptyCell.predictedDigit} ({p.emptyCell.cutDigit})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* TOTAL + OPEN / CLOSE DEDICATED SCANNER PANEL (DEFAULT OFF) */}
        {showTotalOpenMatcher && (
          <div className="bg-slate-950 border-2 border-amber-500/80 text-white rounded-2xl p-3 shadow-2xl space-y-2.5 animate-fadeIn">
            <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <div className="bg-gradient-to-tr from-amber-600 to-orange-600 p-1.5 rounded-xl text-white">
                  <Layers className="w-4 h-4 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-amber-300">
                    TOTAL + OPEN / CLOSE SCANNER (Same Week Total Matcher)
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    Day 1 Jodi Total + Day 2 Open/Close = Sum → Highlights matching Jodi Totals in the same week
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={runTotalOpenScan}
                  className="flex items-center gap-1.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 px-3.5 py-1.5 rounded-xl text-xs font-black shadow-lg hover:shadow-amber-500/30 transition-all active:scale-95"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>RUN SCAN</span>
                </button>
                <button
                  onClick={clearAllRules}
                  className="flex items-center gap-1 bg-rose-950 border border-rose-700 hover:bg-rose-900 text-rose-300 px-2.5 py-1.5 rounded-xl text-xs font-black shadow transition-all active:scale-95"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>STOP / OFF</span>
                </button>
                <button
                  onClick={() => setShowTotalOpenMatcher(false)}
                  className="text-[10px] font-bold text-slate-400 hover:text-white bg-slate-900 border border-slate-700 px-2 py-1 rounded-lg"
                >
                  Close ✕
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs font-mono">
              {/* FROM DAY -> TO DAY */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <span className="text-[10px] text-amber-400 font-bold uppercase tracking-wider block">1. Select Days:</span>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1">
                    <label className="text-[9px] text-slate-400 block">From Day:</label>
                    <select
                      value={totOpenFromDay}
                      onChange={(e) => setTotOpenFromDay(parseInt(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-700 text-amber-300 font-bold p-1 rounded-lg text-xs"
                    >
                      {DAY_NAMES_FULL.map((d, i) => (
                        <option key={i} value={i}>{d} ({COL_HEADERS[i]})</option>
                      ))}
                    </select>
                  </div>

                  <span className="text-amber-400 font-black text-sm mt-3">→</span>

                  <div className="flex-1">
                    <label className="text-[9px] text-slate-400 block">To Day:</label>
                    <select
                      value={totOpenToDay}
                      onChange={(e) => setTotOpenToDay(parseInt(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-700 text-amber-300 font-bold p-1 rounded-lg text-xs"
                    >
                      {DAY_NAMES_FULL.map((d, i) => (
                        <option key={i} value={i}>{d} ({COL_HEADERS[i]})</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* MODE SELECTOR: Total + Open vs Total + Close */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <span className="text-[10px] text-cyan-400 font-bold uppercase tracking-wider block">2. Scanner Mode:</span>
                <select
                  value={totOpenMode}
                  onChange={(e) => setTotOpenMode(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-cyan-300 font-bold p-1 rounded-lg text-xs mt-1"
                >
                  <option value="total_plus_open">Total + Open → Target Total (or Cut)</option>
                  <option value="total_plus_close">Total + Close → Target Total (or Cut)</option>
                </select>
              </div>

              {/* WEEK GAP SELECTOR */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <span className="text-[10px] text-purple-400 font-bold uppercase tracking-wider block">3. Pair Row Gap:</span>
                <div className="flex items-center gap-1 mt-1">
                  <button
                    onClick={() => {
                      const cur = totOpenWeekGap === 'auto'
                        ? (totOpenFromDay <= totOpenToDay ? 0 : 1)
                        : (totOpenWeekGap === 'same_week' ? 0 : parseInt(totOpenWeekGap, 10) || 0);
                      const next = Math.max(0, cur - 1);
                      setTotOpenWeekGap(next.toString());
                    }}
                    className="w-6 h-6 bg-slate-950 hover:bg-slate-800 text-amber-300 font-black rounded flex items-center justify-center transition border border-slate-700 text-sm active:scale-95"
                    title="Decrease Week Gap (-1)"
                  >
                    -
                  </button>
                  <select
                    value={totOpenWeekGap}
                    onChange={(e) => setTotOpenWeekGap(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 text-purple-300 font-bold p-1 rounded-lg text-xs"
                  >
                    <option value="auto">Auto Gap</option>
                    <option value="0">Same Wk (+0 Row)</option>
                    <option value="1">+1 Wk (+1 Row)</option>
                    <option value="2">+2 Wks (+2 Rows)</option>
                    <option value="3">+3 Wks (+3 Rows)</option>
                    <option value="4">+4 Wks (+4 Rows)</option>
                    <option value="5">+5 Wks (+5 Rows)</option>
                    <option value="6">+6 Wks (+6 Rows)</option>
                    <option value="7">+7 Wks (+7 Rows)</option>
                    <option value="8">+8 Wks (+8 Rows)</option>
                  </select>
                  <button
                    onClick={() => {
                      const cur = totOpenWeekGap === 'auto'
                        ? (totOpenFromDay <= totOpenToDay ? 0 : 1)
                        : (totOpenWeekGap === 'same_week' ? 0 : parseInt(totOpenWeekGap, 10) || 0);
                      const next = cur + 1;
                      setTotOpenWeekGap(next.toString());
                    }}
                    className="w-6 h-6 bg-slate-950 hover:bg-slate-800 text-amber-300 font-black rounded flex items-center justify-center transition border border-slate-700 text-sm active:scale-95"
                    title="Increase Week Gap (+1)"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* TARGET TOTAL SEARCH LOCATION */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider block">4. Total Search Location:</span>
                <select
                  value={totTargetScope}
                  onChange={(e) => setTotTargetScope(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-emerald-300 font-bold p-1 rounded-lg text-xs mt-1"
                >
                  <option value="after_second_jodi">After Second Jodi (Same Wk)</option>
                  <option value="next_week">Next Week Row (+1 Wk)</option>
                  <option value="after_or_next_week">Same Wk (After) or Next Wk</option>
                  <option value="entire_same_week">Entire Same Week (Any Day)</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* DIAGONAL TOTAL + OPEN PATTERN SCANNER PANEL (DEFAULT OFF) */}
        {showDiagonalScanner && (
          <div className="bg-slate-950 border-2 border-purple-500/80 text-white rounded-2xl p-3 shadow-2xl space-y-2.5 animate-fadeIn">
            <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <div className="bg-gradient-to-tr from-purple-600 to-indigo-600 p-1.5 rounded-xl text-white">
                  <Brain className="w-4 h-4 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-purple-300">
                    DIAGONAL TOTAL + OPEN SUM SCANNER
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    1st Jodi Total + 2nd Jodi Open = Sum → Highlights Diagonal &amp; Follow-up patterns in uniform color
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={runDiagonalSumScan}
                  className="flex items-center gap-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white px-3.5 py-1.5 rounded-xl text-xs font-black shadow-lg hover:shadow-purple-500/30 transition-all active:scale-95"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>RUN SCAN</span>
                </button>
                <button
                  onClick={clearAllRules}
                  className="flex items-center gap-1 bg-rose-950 border border-rose-700 hover:bg-rose-900 text-rose-300 px-2.5 py-1.5 rounded-xl text-xs font-black shadow transition-all active:scale-95"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>STOP / OFF</span>
                </button>
                <button
                  onClick={() => setShowDiagonalScanner(false)}
                  className="text-[10px] font-bold text-slate-400 hover:text-white bg-slate-900 border border-slate-700 px-2 py-1 rounded-lg"
                >
                  Close ✕
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs font-mono">
              {/* 1. FROM DAY (FIRST JODI) */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <div className="text-[10px] text-amber-400 font-bold uppercase">1. 1st Jodi Day</div>
                <select
                  value={diagFromDay}
                  onChange={(e) => setDiagFromDay(parseInt(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 text-white font-bold p-1.5 rounded-lg text-xs"
                >
                  {COL_HEADERS.map((day, idx) => (
                    <option key={idx} value={idx}>{day} ({idx === 1 ? 'Tue' : `Day ${idx+1}`})</option>
                  ))}
                </select>
              </div>

              {/* 2. TO DAY (SECOND JODI) */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <div className="text-[10px] text-purple-400 font-bold uppercase">2. 2nd Jodi Day</div>
                <select
                  value={diagToDay}
                  onChange={(e) => setDiagToDay(parseInt(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 text-white font-bold p-1.5 rounded-lg text-xs"
                >
                  {COL_HEADERS.map((day, idx) => (
                    <option key={idx} value={idx}>{day} ({idx === 2 ? 'Wed' : `Day ${idx+1}`})</option>
                  ))}
                </select>
              </div>

              {/* ROW / WEEK GAP CONTROL (SAME WEEK VS NEXT WEEKS) */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <div className="text-[10px] text-amber-300 font-bold uppercase flex items-center justify-between">
                  <span>Week Gap</span>
                  <span className="text-slate-400 font-normal text-[8px]">(Same/Next)</span>
                </div>
                <div className="flex items-center gap-1">
                  <div className="flex items-center bg-slate-950 border border-slate-700 rounded-lg p-0.5">
                    <button
                      onClick={() => setDiagWeekGap(prev => Math.max(0, prev - 1))}
                      className="w-5 h-5 bg-slate-900 hover:bg-slate-800 text-amber-300 font-black rounded flex items-center justify-center transition border border-slate-700 text-xs active:scale-95"
                      title="Decrease Week Gap (-1)"
                    >
                      -
                    </button>
                    <span className="px-1.5 text-[11px] font-mono font-black text-amber-300 min-w-[55px] text-center">
                      {diagWeekGap === 0 ? 'Same Wk' : `+${diagWeekGap} Wk`}
                    </span>
                    <button
                      onClick={() => setDiagWeekGap(prev => prev + 1)}
                      className="w-5 h-5 bg-slate-900 hover:bg-slate-800 text-amber-300 font-black rounded flex items-center justify-center transition border border-slate-700 text-xs active:scale-95"
                      title="Increase Week Gap (+1)"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* 3. 2ND JODI DIGIT */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <div className="text-[10px] text-cyan-400 font-bold uppercase">3. 2nd Jodi Digit</div>
                <select
                  value={diagDigitChoice}
                  onChange={(e) => setDiagDigitChoice(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-cyan-300 font-bold p-1.5 rounded-lg text-xs"
                >
                  <option value="open">Open Digit (1st Jodi Total + Open)</option>
                  <option value="close">Close Digit (1st Jodi Total + Close)</option>
                </select>
              </div>

              {/* 4. DIAGONAL CHECK DIGIT (SUM OF OPENS / CLOSES) */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <div className="text-[10px] text-emerald-400 font-bold uppercase">4. Diagonal Match Type</div>
                <select
                  value={diagCheckDigit}
                  onChange={(e) => setDiagCheckDigit(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-emerald-300 font-bold p-1.5 rounded-lg text-xs"
                >
                  <option value="open">Sum of Opens (Open Digit Match)</option>
                  <option value="close">Sum of Closes (Close Digit Match)</option>
                </select>
              </div>

              {/* 5. PATTERN REPEAT FILTER */}
              <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1">
                <div className="text-[10px] text-pink-400 font-bold uppercase flex items-center justify-between">
                  <span>5. Pattern Filter</span>
                  <span className="text-slate-400 font-normal text-[8px]">(Equal Gap)</span>
                </div>
                <select
                  value={diagPatternFilter}
                  onChange={(e) => setDiagPatternFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-pink-300 font-bold p-1.5 rounded-lg text-xs"
                >
                  <option value="all">All Matches (Show All)</option>
                  <option value="periodic">⚡ Pattern Only (Equal Gap Chains)</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* 2. AUTONOMOUS CROSS-DAY PATTERN & FOLLOW-UP OUTCOME SCANNER */}
        {showCrossDayScanner && (
        <div className="bg-slate-950 border border-purple-500/70 text-white rounded-2xl p-3.5 shadow-2xl space-y-2.5 animate-fadeIn">
          
          <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2">
              <div className="bg-purple-500/20 border border-purple-500/40 p-1.5 rounded-xl text-purple-300">
                <BarChart2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-purple-300">
                  Cross-Day Pattern Scanner
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={runAutonomousPatternScan}
                className="flex items-center gap-1.5 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white px-3.5 py-1.5 rounded-xl text-xs font-black shadow-lg transition-all active:scale-95"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>RUN</span>
              </button>
              <button
                onClick={clearAllRules}
                className="flex items-center gap-1 bg-rose-950 border border-rose-700 hover:bg-rose-900 text-rose-300 px-2.5 py-1.5 rounded-xl text-xs font-black shadow transition-all active:scale-95"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Clear</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCrossDayScanner(false)}
                className="text-[10px] font-bold text-slate-400 hover:text-white bg-slate-900 border border-slate-700 px-2.5 py-1.5 rounded-lg transition"
              >
                Hide ✕
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
            
            {/* FROM DAY -> TO DAY & WEEK GAP SELECTORS */}
            <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1.5">
              <div className="text-[10px] text-purple-400 font-bold uppercase tracking-wider">1. Select Days &amp; Row Gap</div>
              <div className="flex items-center gap-1.5">
                <div className="flex-1">
                  <label className="text-[9px] text-slate-400 block">From Day:</label>
                  <select
                    value={scanFromDay}
                    onChange={(e) => setScanFromDay(parseInt(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 text-cyan-300 font-bold p-1 rounded-lg text-xs"
                  >
                    {DAY_NAMES_FULL.map((d, i) => (
                      <option key={i} value={i}>{d} ({COL_HEADERS[i]})</option>
                    ))}
                  </select>
                </div>

                <span className="text-purple-400 font-black text-sm mt-3">→</span>

                <div className="flex-1">
                  <label className="text-[9px] text-slate-400 block">To Day:</label>
                  <select
                    value={scanToDay}
                    onChange={(e) => setScanToDay(parseInt(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 text-cyan-300 font-bold p-1 rounded-lg text-xs"
                  >
                    {DAY_NAMES_FULL.map((d, i) => (
                      <option key={i} value={i}>{d} ({COL_HEADERS[i]})</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Week Gap Selection: Interactive Stepper (- / +) & Dropdown */}
              <div>
                <label className="text-[9px] text-slate-400 block mb-1">
                  Row / Week Gap <span className="text-amber-400 font-bold">(Use - / + to adjust weeks)</span>:
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    onClick={() => setScanWeekGap('auto')}
                    className={`px-2 py-1 rounded-lg text-xs font-bold font-mono transition border ${
                      scanWeekGap === 'auto'
                        ? 'bg-purple-600 text-white border-purple-400 shadow-md'
                        : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-white'
                    }`}
                  >
                    Auto
                  </button>

                  <div className="flex items-center bg-slate-950 border border-slate-700 rounded-lg p-0.5">
                    <button
                      onClick={() => {
                        const cur = scanWeekGap === 'auto'
                          ? (scanFromDay <= scanToDay ? 0 : 1)
                          : (scanWeekGap === 'same_week' ? 0 : scanWeekGap === 'next_week' ? 1 : parseInt(scanWeekGap, 10) || 0);
                        const prev = Math.max(0, cur - 1);
                        setScanWeekGap(prev.toString());
                      }}
                      className="w-6 h-6 bg-slate-900 hover:bg-slate-800 text-amber-300 font-black rounded flex items-center justify-center transition border border-slate-700 text-sm active:scale-95"
                      title="Decrease Week Gap (-1)"
                    >
                      -
                    </button>

                    <span className="px-2.5 text-xs font-mono font-black text-amber-300 min-w-[76px] text-center">
                      {scanWeekGap === 'auto'
                        ? 'Auto Gap'
                        : (scanWeekGap === '0' || scanWeekGap === 'same_week'
                            ? 'Same Wk'
                            : `+${scanWeekGap === 'next_week' ? 1 : scanWeekGap.replace(/\D/g, '') || scanWeekGap} Wk`)}
                    </span>

                    <button
                      onClick={() => {
                        const cur = scanWeekGap === 'auto'
                          ? (scanFromDay <= scanToDay ? 0 : 1)
                          : (scanWeekGap === 'same_week' ? 0 : scanWeekGap === 'next_week' ? 1 : parseInt(scanWeekGap, 10) || 0);
                        const next = cur + 1;
                        setScanWeekGap(next.toString());
                      }}
                      className="w-6 h-6 bg-slate-900 hover:bg-slate-800 text-amber-300 font-black rounded flex items-center justify-center transition border border-slate-700 text-sm active:scale-95"
                      title="Increase Week Gap (+1)"
                    >
                      +
                    </button>
                  </div>

                  <select
                    value={scanWeekGap}
                    onChange={(e) => setScanWeekGap(e.target.value)}
                    className="bg-slate-950 border border-slate-700 text-amber-300 font-bold p-1 rounded-lg text-xs flex-1 min-w-[110px]"
                  >
                    <option value="auto">Auto Gap</option>
                    <option value="0">Same Wk (+0 Row)</option>
                    <option value="1">+1 Wk (+1 Row)</option>
                    <option value="2">+2 Wks (+2 Rows)</option>
                    <option value="3">+3 Wks (+3 Rows)</option>
                    <option value="4">+4 Wks (+4 Rows)</option>
                    <option value="5">+5 Wks (+5 Rows)</option>
                    <option value="6">+6 Wks (+6 Rows)</option>
                    <option value="7">+7 Wks (+7 Rows)</option>
                    <option value="8">+8 Wks (+8 Rows)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* RELATION 1 SELECTOR */}
            <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1.5">
              <div className="text-[10px] text-pink-400 font-bold uppercase tracking-wider">2. Relation 1 (e.g. Total + Open → Same Wk Total)</div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <select
                  value={rel1Type}
                  onChange={(e) => setRel1Type(e.target.value)}
                  className="bg-slate-950 border border-slate-700 text-pink-300 font-bold p-1 rounded-lg text-xs flex-1 min-w-[120px] max-w-[62%] sm:max-w-none truncate"
                >
                  <option value="total_plus_open_same_week">Total + Open → Same Wk Total (or Cut)</option>
                  <option value="total_plus_close_same_week">Total + Close → Same Wk Total (or Cut)</option>
                  <option value="open_to_open">Open → Open</option>
                  <option value="open_to_close">Open → Close</option>
                  <option value="close_to_open">Close → Open</option>
                  <option value="close_to_close">Close → Close</option>
                  <option value="total_to_open_same">Total → Open (Same)</option>
                  <option value="total_to_open_opposite">Total → Open (Cut/Opp)</option>
                  <option value="total_to_close_same">Total → Close (Same)</option>
                  <option value="total_to_close_opposite">Total → Close (Cut/Opp)</option>
                </select>

                {!rel1Type.startsWith('total_') && (
                  <>
                    <select
                      value={rel1Action}
                      onChange={(e) => setRel1Action(e.target.value)}
                      className="bg-slate-950 border border-slate-700 text-amber-300 font-bold p-1 rounded-lg text-xs shrink-0"
                    >
                      <option value="SAME">Same</option>
                      <option value="OPPOSITE">Cut / Opp</option>
                      <option value="UP">Up</option>
                      <option value="DOWN">Down</option>
                    </select>

                    {(rel1Action === 'UP' || rel1Action === 'DOWN') && (
                      <select
                        value={rel1Step}
                        onChange={(e) => setRel1Step(parseInt(e.target.value))}
                        className="bg-slate-950 border border-slate-700 text-emerald-300 font-bold p-1 rounded-lg text-xs shrink-0"
                      >
                        {[1, 2, 3, 4, 5].map(n => (
                          <option key={n} value={n}>{n} Step</option>
                        ))}
                      </select>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* RELATION 2 SELECTOR (COMPOUND CONDITION) */}
            <div className="bg-slate-900 border border-slate-800 p-2 rounded-xl space-y-1.5 sm:col-span-2">
              <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">3. Relation 2 (e.g. Close to Close 1 Up)</div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <select
                  value={rel2Type}
                  onChange={(e) => setRel2Type(e.target.value)}
                  className="bg-slate-950 border border-slate-700 text-emerald-300 font-bold p-1 rounded-lg text-xs flex-1 min-w-[120px] max-w-[62%] sm:max-w-none truncate"
                >
                  <option value="none">None (Single Clause)</option>
                  <option value="total_plus_open_same_week">Total + Open → Same Wk Total (or Cut)</option>
                  <option value="total_plus_close_same_week">Total + Close → Same Wk Total (or Cut)</option>
                  <option value="close_to_close">Close → Close</option>
                  <option value="open_to_open">Open → Open</option>
                  <option value="open_to_close">Open → Close</option>
                  <option value="close_to_open">Close → Open</option>
                  <option value="total_to_open_same">Total → Open (Same)</option>
                  <option value="total_to_open_opposite">Total → Open (Cut/Opp)</option>
                  <option value="total_to_close_same">Total → Close (Same)</option>
                  <option value="total_to_close_opposite">Total → Close (Cut/Opp)</option>
                </select>

                {rel2Type !== 'none' && !rel2Type.startsWith('total_') && (
                  <>
                    <select
                      value={rel2Action}
                      onChange={(e) => setRel2Action(e.target.value)}
                      className="bg-slate-950 border border-slate-700 text-amber-300 font-bold p-1 rounded-lg text-xs"
                    >
                      <option value="UP">Up</option>
                      <option value="DOWN">Down</option>
                      <option value="SAME">Same</option>
                      <option value="OPPOSITE">Cut / Opp</option>
                    </select>

                    {(rel2Action === 'UP' || rel2Action === 'DOWN') && (
                      <select
                        value={rel2Step}
                        onChange={(e) => setRel2Step(parseInt(e.target.value))}
                        className="bg-slate-950 border border-slate-700 text-cyan-300 font-bold p-1 rounded-lg text-xs"
                      >
                        {[1, 2, 3, 4, 5].map(n => (
                          <option key={n} value={n}>{n} Step</option>
                        ))}
                      </select>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
        )}

        {/* SHARED ACTIVE RULES & SCAN SUMMARY RESULTS */}
        {(activeRules.length > 0 || scanSummary) && (
        <div className="bg-slate-950 border border-slate-800 text-white rounded-2xl p-3 shadow-2xl space-y-2.5">
          {activeRules.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 space-y-2 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="text-xs text-slate-300 font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-pink-400" />
                  <span>ACTIVE RULES ({activeRules.length})</span>
                  <span className="text-[10px] text-slate-400 font-normal lowercase">(scrollable)</span>
                </span>
                <button
                  onClick={clearAllRules}
                  className="text-[10px] font-bold text-red-400 hover:text-red-300 bg-red-950/70 border border-red-800 px-2 py-0.5 rounded-md transition active:scale-95"
                >
                  Clear All
                </button>
              </div>

              {/* Scrollable list showing 5-8 items max */}
              <div
                className="space-y-1.5 pr-1.5 scrollbar-thin scrollbar-thumb-pink-500 scrollbar-track-slate-950"
                style={{ maxHeight: '220px', overflowY: 'auto' }}
              >
                {activeRules.map((rule) => (
                  <div
                    key={rule.id}
                    className={`flex items-center justify-between gap-2 border ${rule.bg} ${rule.text} text-xs font-bold font-mono px-2.5 py-1.5 rounded-lg shadow-sm hover:border-slate-500 transition`}
                    style={{ borderColor: rule.borderColor }}
                  >
                    <div className="flex items-center gap-2 overflow-hidden">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 inline-block border border-black/40"
                        style={{ backgroundColor: rule.color, boxShadow: `0 0 6px ${rule.color}` }}
                      />
                      <span className="truncate text-[11px] sm:text-xs">{rule.label}</span>
                    </div>
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="text-slate-400 hover:text-white hover:bg-slate-800 rounded-md p-1 transition shrink-0"
                      title="Remove set"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {scanSummary && (
            <div className="bg-slate-900 border border-purple-500/50 p-2.5 rounded-xl space-y-2 font-mono text-xs text-white shadow-xl">
              <div className="flex items-center justify-between flex-wrap">
                <span className="font-extrabold text-slate-200 flex items-center gap-1.5 text-sm sm:text-base">
                  🎯 Found <span className="text-xl sm:text-2xl font-black text-emerald-400 font-mono tracking-tight px-1.5 py-0.5 bg-emerald-950/80 border border-emerald-500/50 rounded-lg shadow-inner">{scanSummary.count}</span>
                </span>
              </div>

              {/* TOP DIAGONAL PATTERN PREDICTION HERO BOX */}
              {scanSummary.topPredictions && scanSummary.topPredictions.length > 0 && (
                <div className="bg-gradient-to-r from-purple-950/90 via-slate-950 to-indigo-950/90 border-2 border-pink-500/60 p-3 rounded-xl space-y-2 shadow-2xl">
                  <div className="flex items-center justify-between flex-wrap gap-2 border-b border-pink-500/30 pb-2">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-pink-500/20 border border-pink-500/40 rounded-lg">
                        <Sparkles className="w-4 h-4 text-pink-400 animate-pulse" />
                      </div>
                      <div>
                        <span className="text-xs font-black text-pink-300 uppercase tracking-wide block">🔮 AI Diagonal Pattern Prediction Forecast</span>
                        <span className="text-[10px] text-slate-300 font-mono">High-confidence upcoming digits derived from repeating diagonal sum vectors</span>
                      </div>
                    </div>
                    <div className="bg-emerald-950/90 border border-emerald-500/60 px-2.5 py-1 rounded-lg text-xs font-mono font-bold text-emerald-300 flex items-center gap-1.5 shadow-sm">
                      <Zap className="w-3.5 h-3.5 text-emerald-400 animate-bounce" />
                      <span>Highest Probability: <strong className="text-emerald-200 text-sm font-black">{scanSummary.topPredictions[0].prob}% Chance</strong></span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono pt-1">
                    <div className="bg-slate-950/80 border border-slate-800 p-2 rounded-lg flex items-center justify-between">
                      <span className="text-slate-400 text-[11px]">Primary Predicted Digit:</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xl font-black text-amber-300 bg-amber-950/80 border border-amber-500/50 px-2.5 py-0.5 rounded-md shadow-md">
                          Digit {scanSummary.topPredictions[0].digit}
                        </span>
                        <span className="text-xs text-pink-400 font-bold bg-pink-950/60 border border-pink-700/60 px-2 py-0.5 rounded-md">
                          Cut ({scanSummary.topPredictions[0].cutDigit})
                        </span>
                      </div>
                    </div>

                    <div className="bg-slate-950/80 border border-slate-800 p-2 rounded-lg flex items-center justify-between">
                      <span className="text-slate-400 text-[11px]">High-Probability Jodis:</span>
                      <div className="flex items-center gap-1 flex-wrap">
                        {scanSummary.topPredictions[0].recommendedJodis.slice(0, 4).map((j, i) => (
                          <span key={i} className="text-xs font-black text-cyan-300 bg-cyan-950/80 border border-cyan-700/60 px-1.5 py-0.5 rounded shadow-sm">
                            {j}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {scanSummary.occurrences && scanSummary.occurrences.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto py-1">
                  {scanSummary.occurrences.map((occ, idx) => {
                    const palette = occ.palette || {
                      color: '#f59e0b',
                      badge: 'bg-amber-500 text-slate-950 border-amber-300'
                    };
                    const isHovered = hoveredOccIdx === idx;

                    return (
                      <button
                        key={idx}
                        onMouseEnter={() => setHoveredOccIdx(idx)}
                        onMouseLeave={() => setHoveredOccIdx(null)}
                        onClick={() => {
                          scrollToRowIndex(occ.row1);
                          setHoveredOccIdx(idx);
                        }}
                        style={{
                          borderColor: isHovered ? palette.color : '#334155',
                          boxShadow: isHovered ? `0 0 12px ${palette.color}` : 'none'
                        }}
                        className={`flex items-center gap-1.5 bg-slate-950 border text-xs font-bold px-2.5 py-1 rounded-xl shrink-0 transition-all duration-150 ${
                          isHovered ? 'scale-105 border-2 text-white bg-slate-900' : 'text-slate-200 hover:border-slate-500'
                        }`}
                      >
                        <span className={`w-5 h-5 rounded-lg flex items-center justify-center text-xs font-black font-mono shadow-md border ${palette.badge}`}>
                          {idx + 1}
                        </span>
                        <span className="font-mono flex items-center gap-1.5">
                          <span>Row #{occ.rowNum || occ.row1 + 1}: {COL_HEADERS[diagFromDay]} ({occ.cell1Val}) + {COL_HEADERS[diagToDay]} ({occ.cell2Val}) → Target {occ.targetSum}</span>
                          {occ.gapFromPrev !== null && (
                            <span className="text-[10px] font-black text-pink-300 bg-pink-950/90 border border-pink-600/90 px-1.5 py-0.5 rounded-md shadow-xs">
                              ⚡ Gap: +{occ.gapFromPrev} Wk{occ.gapFromPrev > 1 ? 's' : ''}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* 3. MATKA GRID - EXPANDED HEIGHT TO SEE MORE WEEKS WITHOUT WHITE SCREEN GAPS */}
        <div className="bg-slate-950 p-1 rounded-2xl shadow-2xl space-y-2 border border-slate-800">
          <div
            ref={containerRef}
            onScroll={handleScroll}
            className="smooth-scroll-container overflow-y-auto overflow-x-auto min-h-[60vh] max-h-[82vh] border border-slate-800 rounded-xl bg-white shadow-2xl"
          >
            <div className="w-full min-w-full">
              <table className="w-full table-fixed white-chart-table">
                <thead className="sticky top-0 z-20 shadow-md bg-slate-200">
                  <tr>
                    <th className="w-7 sm:w-10 text-center border border-slate-950 bg-slate-200 p-0.5">
                      <button
                        onClick={() => scrollToRowIndex(lastFilledRowIndex)}
                        title={`Jump to row #${lastFilledRowIndex + 1}`}
                        className="w-full py-0.5 text-slate-950 font-black flex items-center justify-center text-[10px] sm:text-xs"
                      >
                        #
                      </button>
                    </th>
                    {Array.from({ length: colsInput }).map((_, c) => (
                      <th key={c} className="text-center border border-slate-950 text-slate-950 font-black text-xs sm:text-base py-0.5">
                        {COL_HEADERS[c] || `C${c + 1}`}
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
                        <td className="text-center font-black text-slate-950 text-[10px] sm:text-base bg-slate-100 border border-slate-950 align-middle px-0.5">
                          {rIdx + 1}
                        </td>

                        {row.map((cell, cIdx) => {
                          const val = cell.val || '';
                          const total = calculateTotal(val);
                          const diffTotal = calculateDiffTotal(val);
                          const cn = calculateCN(val);
                          const closeCond = calculateCloseCond(val);
                          const red = isRedPair(val);

                          const cellMatches = cellMatchMap[`${rIdx}_${cIdx}`] || [];
                          const primaryMatch = cellMatches[0] || null;

                          const emptyCellPredictions = emptyCellMap[`${rIdx}_${cIdx}`] || [];
                          const primaryEmptyPred = emptyCellPredictions[0] || null;

                          const scanHighlightData = scanCellHighlightMap[`${rIdx}_${cIdx}`] || null;
                          const scanHighlightRule = scanHighlightData ? scanHighlightData.rule : null;
                          const cellOccIdx = scanHighlightData ? scanHighlightData.occIdx : null;
                          const cellColor = scanHighlightData ? (scanHighlightData.color || scanHighlightRule?.color) : null;

                          const isCellHovered = cellOccIdx !== null && cellOccIdx === hoveredOccIdx;
                          const isAnyOccHovered = hoveredOccIdx !== null;

                          let bgStyle = 'white';
                          let borderStyle = '#020617';
                          let borderWidthStyle = '1px';
                          let shadowStyle = 'none';

                          if (primaryMatch) {
                            bgStyle = `${primaryMatch.color}35`;
                            borderStyle = primaryMatch.color;
                            borderWidthStyle = '3.5px';
                            shadowStyle = `0 0 12px ${primaryMatch.color}90 inset`;
                          } else if (scanHighlightData && cellColor) {
                            const bgHex = scanHighlightData.bgHex || `${cellColor}60`;
                            const borderHex = scanHighlightData.borderColor || cellColor;

                            if (isCellHovered) {
                              // HOVERED / ACTIVE OCCURRENCE -> GLOWING ACCENT & 3px BORDER
                              bgStyle = bgHex;
                              borderStyle = borderHex;
                              borderWidthStyle = '3px';
                              shadowStyle = `0 0 12px ${borderHex}`;
                            } else {
                              // VIBRANT PIC 1 STYLE PASTEL FILL WITH CRISP SOLID 2px BORDER
                              bgStyle = bgHex;
                              borderStyle = borderHex;
                              borderWidthStyle = '2px';
                              shadowStyle = 'none';
                            }
                          } else if (primaryEmptyPred) {
                            bgStyle = '#fce7f3';
                            borderStyle = '#ec4899';
                            borderWidthStyle = '3.5px';
                            shadowStyle = '0 0 12px #ec489980 inset';
                          }

                          return (
                            <td
                              key={cIdx}
                              style={{
                                backgroundColor: bgStyle,
                                borderColor: borderStyle,
                                borderWidth: borderWidthStyle,
                                boxShadow: shadowStyle
                              }}
                              className={`relative p-0 text-center align-middle ${
                                primaryMatch || scanHighlightRule ? 'z-10' : (primaryEmptyPred ? 'z-10 bg-pink-100/60' : '')
                              }`}
                            >
                              <div className={`flex flex-col justify-between items-center h-full w-full ${showStats ? 'py-0.5 px-0.5' : 'justify-center'}`}>
                                {primaryMatch && (
                                  <span
                                    className={`absolute top-0.5 z-20 pointer-events-none text-[8px] font-black font-mono px-1 rounded leading-tight shadow-sm ${
                                      primaryMatch.digitType === 'open'
                                        ? 'left-0.5 bg-cyan-500 text-slate-950'
                                        : 'right-0.5 bg-purple-500 text-white'
                                    }`}
                                  >
                                    {primaryMatch.digitType === 'open' ? 'O' : 'C'}
                                  </span>
                                )}
                                {/* TOP: Total (emerald left) + Diff Total (red right) */}
                                {showStats && (
                                  <div className="flex justify-between items-center w-full px-1 leading-none pt-0.5 pointer-events-none">
                                    <span className="text-emerald-700 font-extrabold text-[9px] sm:text-xs font-mono">
                                      {total !== null ? total : ''}
                                    </span>
                                    <span className="text-red-700 font-extrabold text-[9px] sm:text-xs font-mono">
                                      {diffTotal !== null ? diffTotal : ''}
                                    </span>
                                  </div>
                                )}

                                {/* MIDDLE: Jodi Input */}
                                <div className="flex items-center justify-center w-full my-auto relative z-10">
                                  <input
                                    id={`ai-cell-${rIdx}-${cIdx}`}
                                    type="text"
                                    value={val}
                                    onChange={(e) => handleAICellChange(rIdx, cIdx, e.target.value)}
                                    onFocus={(e) => e.target.select()}
                                    maxLength={2}
                                    placeholder=""
                                    className={`w-full text-center text-base xs:text-lg sm:text-xl font-black font-mono tracking-tighter sm:tracking-wider leading-none bg-transparent border-none outline-none focus:ring-1 focus:ring-cyan-400 rounded ${
                                      primaryMatch || scanHighlightRule
                                        ? (red ? 'red-pair-text font-black drop-shadow-md' : 'text-slate-950 font-black drop-shadow-md')
                                        : (red ? 'red-pair-text' : 'text-slate-950 font-black')
                                    }`}
                                  />
                                </div>

                                {primaryEmptyPred && !val && (
                                  <div className="absolute inset-0 flex flex-col items-center justify-center z-20 pointer-events-none bg-pink-100/90 rounded border-2 border-pink-500 shadow-md p-0.5">
                                    <span className="text-[7px] sm:text-[9px] font-mono font-black text-pink-700 tracking-tighter uppercase leading-none">
                                      🔮 {primaryEmptyPred.predictedDigitType.toUpperCase()} NEEDED
                                    </span>
                                    <span className="text-sm sm:text-2xl font-black font-mono text-pink-950 leading-none mt-0.5">
                                      {primaryEmptyPred.predictedDigit} <span className="text-[9px] text-pink-700 font-bold">({primaryEmptyPred.cutDigit})</span>
                                    </span>
                                  </div>
                                )}

                                {scanHighlightData?.isPrediction && !val && !dismissedPreds[`${rIdx}_${cIdx}`] && (
                                  <div
                                    className={`absolute inset-0 flex items-center z-20 bg-amber-100/90 backdrop-blur-[1px] rounded border-2 border-dashed border-amber-500 shadow-md animate-pulse group/pred ${
                                      diagCheckDigit === 'open' ? 'justify-start pl-2.5 sm:pl-3.5' : 'justify-end pr-2.5 sm:pr-3.5'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDismissedPreds(prev => ({ ...prev, [`${rIdx}_${cIdx}`]: true }));
                                      }}
                                      className="absolute top-0.5 right-0.5 w-4 h-4 flex items-center justify-center text-amber-900 hover:text-white hover:bg-red-600 rounded-full transition font-black text-[10px] leading-none z-30"
                                      title="Remove / dismiss prediction"
                                    >
                                      ✕
                                    </button>
                                    <span className="text-base sm:text-2xl font-black font-mono text-amber-950 leading-none drop-shadow-sm">
                                      {scanHighlightData.predDigit}
                                    </span>
                                  </div>
                                )}



                                {/* BOTTOM: Open-Close Condition Pair */}
                                {showStats && (
                                  <div className="w-full text-center leading-none pb-0.5 pointer-events-none">
                                    {cn !== null && closeCond !== null ? (
                                      <span className="inline-block text-[9px] sm:text-xs font-black font-mono text-slate-950 bg-slate-200/90 border border-slate-300 rounded px-1 shadow-xs">
                                        {`${cn}-${closeCond}`}
                                      </span>
                                    ) : (
                                      <span className="text-[9px] opacity-0">-</span>
                                    )}
                                  </div>
                                )}
                              </div>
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
            </div>
          </div>

          {/* TABLE FOOTER ACTION BUTTONS */}
          <div className="flex items-center justify-between flex-wrap gap-2 p-2 bg-slate-900 rounded-xl border border-slate-800 text-xs font-mono">
            <span className="text-slate-400 font-bold">
              Showing <strong className="text-amber-400">{displayGrid.length} Weeks</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => scrollToRowIndex(0)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold px-2.5 py-1.5 rounded-xl border border-slate-700"
              >
                Top ⬆
              </button>
              <button
                onClick={() => scrollToRowIndex(lastFilledRowIndex)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold px-2.5 py-1.5 rounded-xl border border-slate-700"
              >
                Bottom ⬇
              </button>
            </div>
          </div>
        </div>
        </>
        )}

      </div>
    </div>
  );
};
