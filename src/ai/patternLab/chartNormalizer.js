// Pure ES module: Read-Only Chart Normalizer & Fast Multi-Index for Super AI Pattern Studio
// Supports BOTH Jodi charts (2-digit val) and Pana charts (openPana - val - closePana)
// Never mutates the original chart data.

import { normalizePanaCell } from '../../utils/panaParser.js';
import {
  cutDigit,
  isRedJodi,
  getDeadJodi,
  getReverseJodi,
  calculatePlusTotal,
  calculateMinusTotal,
  calculateCN,
  calculateCloseCond,
  normalizeMatkaPana,
  getPanaTotal,
  getPanaType,
  getPanaFamily,
  getPanaFamilyKey,
  computeDoubleJodiTotalFamily
} from '../panaPredictorEngine.js';

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
export const DAY_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Day 8'];

export const LAYER_DEFINITIONS = [
  { id: 'original', num: 1, name: 'Original Chart', desc: 'Read-only source chart values & dates', locked: true, color: '#94a3b8' },
  { id: 'recognition', num: 2, name: 'Number Recognition', desc: 'Red pairs, twins, SP/DP/TP badges & digit tags', color: '#f43f5e' },
  { id: 'pannaJodi', num: 3, name: 'Panna & Jodi Layer', desc: 'Cut-family keys, Plus Total (T), Diff (D) & CN', color: '#38bdf8' },
  { id: 'mathPattern', num: 4, name: 'Mathematical Patterns', desc: '2x(Jodi+Total), digit sums, modular & step formulas', color: '#f59e0b' },
  { id: 'historical', num: 5, name: 'Historical Relationships', desc: 'Recurring twin sets, equal intervals & past echoes', color: '#a855f7' },
  { id: 'crossDir', num: 6, name: 'Cross & Direction', desc: 'Horizontal, vertical, cross & diagonal connectors', color: '#10b981' },
  { id: 'customRules', num: 7, name: 'Custom User Rules', desc: 'Multi-filter search & custom math matches', color: '#ec4899' },
  { id: 'annotations', num: 8, name: 'Visual Annotations', desc: 'Arrows, lines, circles, rectangles, labels & distances', color: '#22d3ee' }
];

export const DEFAULT_LAYERS = {
  original: true,
  recognition: true,
  pannaJodi: true,
  mathPattern: true,
  historical: true,
  crossDir: true,
  customRules: true,
  annotations: true
};

export const isHolidayVal = (raw) => {
  if (!raw) return false;
  const s = String(raw).trim().toUpperCase();
  return s === '**' || s === '*' || s === '***' || s === 'XX' || s === 'X';
};

export const getJodiFamilySet = (jodi) => {
  if (!jodi || !/^\d{2}$/.test(jodi)) return new Set();
  const o = parseInt(jodi[0], 10);
  const c = parseInt(jodi[1], 10);
  const co = cutDigit(o);
  const cc = cutDigit(c);
  return new Set([
    `${o}${c}`, `${co}${c}`, `${o}${cc}`, `${co}${cc}`,
    `${c}${o}`, `${cc}${o}`, `${c}${co}`, `${cc}${co}`
  ]);
};

export const getJodiFamilyKey = (jodi) => {
  const fam = Array.from(getJodiFamilySet(jodi)).sort();
  return fam[0] || '';
};

export const formatDateSingleLine = (rawDate) => {
  if (!rawDate) return '';
  return String(rawDate).replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
};

export const formatCellCoord = (r, c, dates = []) => {
  const day = DAY_SHORT[c] || `C${c + 1}`;
  const dStr = dates?.[r] ? ` (${formatDateSingleLine(dates[r])})` : '';
  return `Wk #${r + 1} ${day}${dStr}`;
};

export const formatCellShort = (r, c) => `W${r + 1} ${DAY_SHORT[c] || `C${c + 1}`}`;

export const detectChartKind = (chartName = '', chartObj = null) => {
  if (chartObj?.chartType === 'pana') return 'pana';
  if (/\(PANA\)|\bPANA\b|\bPANEL\b/i.test(chartName || '')) return 'pana';
  const grid = chartObj?.data;
  if (Array.isArray(grid)) {
    const sampleStart = Math.max(0, grid.length - 25);
    for (let r = sampleStart; r < grid.length; r++) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < row.length; c++) {
        const cell = row[c];
        if (cell && (typeof cell.openPana === 'string' && /^\d{3}$/.test(cell.openPana))) {
          return 'pana';
        }
      }
    }
  }
  return 'jodi';
};

/**
 * Normalizes any Jodi or Pana chart into an immutable, fast multi-indexed analysis structure.
 * O(R * C) single pass (~2-8ms even on 4,200 draws).
 */
export const normalizeChartForLab = (chartName, chartObj) => {
  const empty = {
    name: chartName || 'UNKNOWN',
    kind: 'jodi',
    rows: 0,
    cols: 6,
    dates: [],
    grid: [],
    cells: [],
    validCells: [],
    partialCells: [],
    byRC: new Map(),
    byJodi: new Map(),
    byJodiFam: new Map(),
    byTotal: Array.from({ length: 10 }, () => []),
    byDiff: Array.from({ length: 10 }, () => []),
    byOpen: Array.from({ length: 10 }, () => []),
    byClose: Array.from({ length: 10 }, () => []),
    byOpenPana: new Map(),
    byClosePana: new Map(),
    byAnyPana: new Map(),
    byOpenFam: new Map(),
    byCloseFam: new Map(),
    byAnyFam: new Map(),
    redCells: [],
    twinCells: [],
    digitFreq: new Int32Array(10),
    panaDigitFreq: new Int32Array(10),
    lastFilled: null,
    nextTarget: { r: 0, c: 0, isLiveOpen: false, liveOpenCell: null }
  };

  if (!chartObj || !Array.isArray(chartObj.data)) return empty;

  const rawGrid = chartObj.data;
  const kind = detectChartKind(chartName, chartObj);
  const cols = Math.max(1, Math.min(8, parseInt(chartObj.cols, 10) || rawGrid[0]?.length || 6));
  const rows = rawGrid.length;
  const dates = Array.isArray(chartObj.dates) ? chartObj.dates : [];

  const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
  const cells = [];
  const validCells = [];
  const partialCells = [];
  const byRC = new Map();
  const byJodi = new Map();
  const byJodiFam = new Map();
  const byTotal = Array.from({ length: 10 }, () => []);
  const byDiff = Array.from({ length: 10 }, () => []);
  const byOpen = Array.from({ length: 10 }, () => []);
  const byClose = Array.from({ length: 10 }, () => []);
  const byOpenPana = new Map();
  const byClosePana = new Map();
  const byAnyPana = new Map();
  const byOpenFam = new Map();
  const byCloseFam = new Map();
  const byAnyFam = new Map();
  const redCells = [];
  const twinCells = [];
  const digitFreq = new Int32Array(10);
  const panaDigitFreq = new Int32Array(10);

  const pushMap = (map, key, item) => {
    if (!key) return;
    let arr = map.get(key);
    if (!arr) {
      arr = [];
      map.set(key, arr);
    }
    arr.push(item);
  };

  let lastFilled = null;
  let lastAnyEntry = null;

  for (let r = 0; r < rows; r++) {
    const row = rawGrid[r];
    if (!Array.isArray(row)) continue;
    const dateLabel = formatDateSingleLine(dates[r] || '');
    for (let c = 0; c < Math.min(cols, row.length); c++) {
      const rawCell = row[c];
      const norm = normalizePanaCell(rawCell);
      const valStr = (norm.val || '').trim();
      const holiday = isHolidayVal(valStr) || isHolidayVal(norm.openPana);
      const openPana = !holiday ? normalizeMatkaPana(norm.openPana) : '';
      const closePana = !holiday ? normalizeMatkaPana(norm.closePana) : '';

      let jodi = '';
      let open = null;
      let close = null;
      if (!holiday && /^\d{2}$/.test(valStr)) {
        jodi = valStr;
        open = parseInt(valStr[0], 10);
        close = parseInt(valStr[1], 10);
      } else if (!holiday && /^\d$/.test(valStr)) {
        open = parseInt(valStr, 10);
      }
      if (open === null && openPana) open = getPanaTotal(openPana);
      if (close === null && closePana) close = getPanaTotal(closePana);
      if (!jodi && open !== null && close !== null) jodi = `${open}${close}`;

      const isComplete = jodi.length === 2;
      const isLiveOpenOnly = !isComplete && (open !== null || openPana.length === 3);

      const openFam = openPana ? getPanaFamilyKey(openPana) : '';
      const closeFam = closePana ? getPanaFamilyKey(closePana) : '';
      const openType = openPana ? getPanaType(openPana) : '';
      const closeType = closePana ? getPanaType(closePana) : '';
      const openDigits = openPana ? [parseInt(openPana[0], 10), parseInt(openPana[1], 10), parseInt(openPana[2], 10)] : null;
      const closeDigits = closePana ? [parseInt(closePana[0], 10), parseInt(closePana[1], 10), parseInt(closePana[2], 10)] : null;

      const total = isComplete ? calculatePlusTotal(open, close) : null;
      const diff = isComplete ? calculateMinusTotal(open, close) : null;
      const cn = isComplete ? calculateCN(open, close) : null;
      const closeCond = isComplete ? calculateCloseCond(open, close) : null;
      const isRed = isComplete ? isRedJodi(jodi) : false;
      const isTwin = isComplete ? open === close : false;
      const isCutPair = isComplete ? cutDigit(open) === close : false;
      const dead = isComplete ? getDeadJodi(jodi) : '';
      const reverse = isComplete ? getReverseJodi(jodi) : '';
      const jodiFamKey = isComplete ? getJodiFamilyKey(jodi) : '';
      const djt = isComplete ? computeDoubleJodiTotalFamily(jodi) : null;
      const jNum = isComplete ? parseInt(jodi, 10) : null;

      const entry = {
        r,
        c,
        weekNum: r + 1,
        dayShort: DAY_SHORT[c] || `C${c + 1}`,
        dayFull: DAY_FULL[c] || `Day ${c + 1}`,
        dateLabel,
        key: `${r}_${c}`,
        holiday,
        isComplete,
        isLiveOpenOnly,
        jodi,
        jNum,
        open,
        close,
        total,
        diff,
        cn,
        closeCond,
        isRed,
        isTwin,
        isCutPair,
        dead,
        reverse,
        jodiFamKey,
        openPana,
        closePana,
        openFam,
        closeFam,
        openType,
        closeType,
        openDigits,
        closeDigits,
        djt,
        seqIdx: validCells.length
      };

      grid[r][c] = entry;
      cells.push(entry);
      byRC.set(entry.key, entry);

      if (isComplete) {
        validCells.push(entry);
        lastFilled = entry;
        lastAnyEntry = entry;
        pushMap(byJodi, jodi, entry);
        pushMap(byJodiFam, jodiFamKey, entry);
        byTotal[total].push(entry);
        byDiff[diff].push(entry);
        byOpen[open].push(entry);
        byClose[close].push(entry);
        digitFreq[open]++;
        digitFreq[close]++;
        if (isRed) redCells.push(entry);
        if (isTwin) twinCells.push(entry);
        if (openPana) {
          pushMap(byOpenPana, openPana, entry);
          pushMap(byAnyPana, openPana, entry);
          pushMap(byOpenFam, openFam, entry);
          pushMap(byAnyFam, openFam, entry);
          openDigits.forEach((d) => { panaDigitFreq[d]++; });
        }
        if (closePana) {
          pushMap(byClosePana, closePana, entry);
          if (closePana !== openPana) pushMap(byAnyPana, closePana, entry);
          pushMap(byCloseFam, closeFam, entry);
          if (closeFam !== openFam) pushMap(byAnyFam, closeFam, entry);
          closeDigits.forEach((d) => { panaDigitFreq[d]++; });
        }
      } else if (isLiveOpenOnly) {
        partialCells.push(entry);
        lastAnyEntry = entry;
      }
    }
  }

  // Determine the live/upcoming target slot right after the last valid draw (or active open-only cell)
  let nextTarget = { r: 0, c: 0, isLiveOpen: false, liveOpenCell: null };
  if (lastAnyEntry && lastAnyEntry.isLiveOpenOnly) {
    nextTarget = {
      r: lastAnyEntry.r,
      c: lastAnyEntry.c,
      isLiveOpen: true,
      liveOpenCell: lastAnyEntry
    };
  } else if (lastFilled) {
    let nr = lastFilled.r;
    let nc = lastFilled.c + 1;
    if (nc >= cols) {
      nc = 0;
      nr += 1;
    }
    nextTarget = { r: nr, c: nc, isLiveOpen: false, liveOpenCell: null };
  }

  return {
    name: chartName,
    displayName: chartObj.displayName || chartName,
    kind,
    rows,
    cols,
    dates,
    grid,
    cells,
    validCells,
    partialCells,
    byRC,
    byJodi,
    byJodiFam,
    byTotal,
    byDiff,
    byOpen,
    byClose,
    byOpenPana,
    byClosePana,
    byAnyPana,
    byOpenFam,
    byCloseFam,
    byAnyFam,
    redCells,
    twinCells,
    digitFreq,
    panaDigitFreq,
    lastFilled,
    nextTarget
  };
};

export {
  cutDigit,
  isRedJodi,
  getDeadJodi,
  getReverseJodi,
  calculatePlusTotal,
  calculateMinusTotal,
  calculateCN,
  calculateCloseCond,
  normalizeMatkaPana,
  getPanaTotal,
  getPanaType,
  getPanaFamily,
  getPanaFamilyKey,
  computeDoubleJodiTotalFamily
};
