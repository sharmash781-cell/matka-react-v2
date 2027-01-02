// Pure ES module: Strictly causal walk-forward Testing Results engine for Jodi & Pana charts.
// Evaluates the last N valid draws (default 50) directly against the live chart database.
// Uses Top-2 Totals ONLY (exact & with cut +5), 2-Family Cut Rule on Open/Close, and zero mutation.

import {
  computePositionStrictJodiPrediction,
  computePositionStrictJodiBatch,
  computePositionStrictSingleProbsBatch,
  calculatePlusTotal,
  calculateMinusTotal,
  calculateCN,
  calculateCloseCond,
  isRedJodi,
  cutDigit
} from './jodiPositionEngine.js';
import {
  computePanaPrediction,
  computePanaBatch,
  getPanaMarketProfile,
  getPanaFamilyKey,
  getPanaTotal,
  normalizeMatkaPana
} from './panaPredictorEngine.js';
import { normalizePanaCell } from '../utils/panaParser.js';

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const RESULT_CACHE = new Map();

export const clearTestingCache = () => {
  RESULT_CACHE.clear();
};

const pct = (hits, total) => (total > 0 ? parseFloat(((100 * hits) / total).toFixed(2)) : 0);

const yieldToFrame = () =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });

export const getJodiFamilyKey = (o, c) => {
  const om = o % 5;
  const cm = c % 5;
  return om <= cm ? `${om}${cm}` : `${cm}${om}`;
};

const get2FamCutInfo = (top3Items = []) => {
  const digits = top3Items.map((x) => x.digit);
  const standalone = top3Items.find((x) => x.pairWith === null || x.pairWith === undefined) || null;
  const standaloneMain = standalone ? standalone.digit : null;
  const extraCut = standalone ? cutDigit(standalone.digit) : null;
  return { digits, standaloneMain, extraCut };
};

const getTop2TotalCutInfo = (topPlusTotals = [], actualPlusTotal) => {
  const top2Totals = (topPlusTotals || []).slice(0, 2).map((x) => x.digit);
  const cutSet = new Set();
  for (const d of top2Totals) {
    const cd = cutDigit(d);
    if (!top2Totals.includes(cd)) cutSet.add(cd);
  }
  const top2TotalCuts = Array.from(cutSet);
  const totalExactPass = top2Totals.includes(actualPlusTotal);
  const totalCutPass = !totalExactPass && top2TotalCuts.includes(actualPlusTotal);
  const totalPassWithCut = totalExactPass || totalCutPass;
  const totalStatus = totalExactPass ? 'EXACT' : totalCutPass ? 'CUT' : 'FAIL';
  return { top2Totals, top2TotalCuts, totalExactPass, totalCutPass, totalPassWithCut, totalStatus };
};

const cleanDateLabel = (raw) =>
  (raw || '')
    .toString()
    .replace(/\s+/g, ' ')
    .replace(/\bto\b/gi, 'to')
    .trim();

const hashUpdate = (h, str) => {
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h;
};

export const getChartFingerprint = (chart, chartName, mode = 'jodi', days = 50, customAIPatterns = []) => {
  const grid = Array.isArray(chart?.data) ? chart.data : [];
  const cols = chart?.cols || (grid[0]?.length || 7);
  const updatedAt = chart?.updatedAt || 0;
  let h = 2166136261;
  h = hashUpdate(h, `${mode}|${days}|${chartName}|${cols}|${grid.length}|${updatedAt}|`);

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const maxC = Math.min(cols, row.length);
    for (let c = 0; c < maxC; c++) {
      const cell = row[c];
      if (!cell || typeof cell !== 'object') continue;
      const v = (cell.val || '').toString().trim();
      const op = (cell.openPana || '').toString().trim();
      const cp = (cell.closePana || '').toString().trim();
      if (v || op || cp) {
        h = hashUpdate(h, `${r}:${c}:${v}|${op}|${cp};`);
      }
    }
  }

  if (mode === 'jodi' && Array.isArray(customAIPatterns) && customAIPatterns.length > 0) {
    h = hashUpdate(h, '|AI:');
    for (let i = 0; i < customAIPatterns.length; i++) {
      const p = customAIPatterns[i];
      if (!p || typeof p !== 'object') continue;
      h = hashUpdate(
        h,
        `${p.id || ''}:${p.name || ''}:${p.enabled !== false ? 1 : 0}:${JSON.stringify(p.rules || p.rule || '')};`
      );
    }
  }

  return `${mode}|${days}|${chartName}|${cols}|${grid.length}|${(h >>> 0).toString(36)}`;
};

const selectWindowCells = (cells, safeDays) => {
  const completed = cells.filter((c) => !c.isOpenOnly);
  const compSlice = completed.slice(-safeDays);
  const hasComp = compSlice.length > 0;
  const minR = hasComp ? compSlice[0].r : -1;
  const minC = hasComp ? compSlice[0].c : -1;
  const liveInWindow = cells.filter(
    (c) => c.isOpenOnly && (!hasComp || c.r > minR || (c.r === minR && c.c >= minC))
  );
  return [...compSlice, ...liveInWindow].sort((a, b) => a.r - b.r || a.c - b.c);
};

const isHolidayCell = (val) => {
  const s = (val || '').toString().trim().toUpperCase();
  return s === '**' || s === '*' || s === 'XX' || s === 'X';
};

const extractJodiCells = (chart) => {
  const grid = Array.isArray(chart?.data) ? chart.data : [];
  const cols = Math.max(1, Math.min(8, parseInt(chart?.cols, 10) || (grid[0]?.length || 7)));
  const cells = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < Math.min(cols, row.length); c++) {
      const v = (row[c]?.val || '').toString().trim();
      if (/^\d{2}$/.test(v)) {
        cells.push({ r, c, val: v, o: parseInt(v[0], 10), cl: parseInt(v[1], 10), isOpenOnly: false });
      } else if (/^\d$/.test(v)) {
        cells.push({ r, c, val: v, o: parseInt(v[0], 10), cl: null, isOpenOnly: true });
      }
    }
  }
  return { grid, cols, cells };
};

const buildJodiRowRecord = (cell, idx, res, dates) => {
  const { r, c, val, o, cl, isOpenOnly = false } = cell;
  const openInfo = get2FamCutInfo(res.topOpens || []);
  const closeInfo = get2FamCutInfo(res.topCloses || []);
  const openDirect = openInfo.digits.includes(o);
  const openCut = !openDirect && openInfo.extraCut === o;
  const openPass = openDirect || openCut;
  const openStatus = openDirect ? 'DIRECT' : openCut ? 'CUT' : 'FAIL';

  const top2TotalsRaw = (res.topPlusTotals || []).slice(0, 2).map((x) => x.digit);
  const top2TotalCutsRaw = Array.from(
    new Set(top2TotalsRaw.map((d) => cutDigit(d)).filter((cd) => !top2TotalsRaw.includes(cd)))
  );
  const top2MinusTotals = (res.topMinusTotals || []).slice(0, 2).map((x) => x.digit);
  const top6Items = res.top6 || (res.top10 || res.top8 || res.top5 || res.top3 || []).slice(0, 6);
  const top6Jodis = top6Items.map((x) => x.jodi);
  const top10Jodis = top6Jodis;
  const top8Jodis = top6Jodis;
  const top3Jodis = top6Jodis;
  const jodiSharp = Boolean(res.jodiSharpInfo?.isSharp);
  const jodiMassPct = res.jodiSharpInfo?.massPct ?? null;
  const top2Conds = (res.topConditionPairs || []).slice(0, 2).map((x) => x.condPair);
  const ci = res.confidenceInfo || null;
  const mlGrade = ci?.mlGrade || null;
  const mlStrong = Boolean(ci?.mlStrong);
  const mlLabel = ci?.label || null;
  const mlScore = ci?.mlScore ?? null;
  const mlSummary = ci?.mlSummary || '';

  if (isOpenOnly) {
    return {
      index: idx + 1,
      rowNum: r + 1,
      colNum: c + 1,
      dayLabel: COL_HEADERS[c] || `Col ${c + 1}`,
      dateLabel: cleanDateLabel(dates?.[r]),
      actualJodi: val,
      actualO: o,
      actualC: null,
      actualPlusTotal: null,
      actualMinusTotal: null,
      actualCondPair: null,
      isRed: false,
      isOpenOnly: true,
      mlGrade,
      mlStrong,
      mlLabel,
      mlScore,
      mlSummary,
      mlRight: null,
      openDigits: openInfo.digits,
      openExtraCut: openInfo.extraCut,
      openStandaloneMain: openInfo.standaloneMain,
      openDirect,
      openCut,
      openPass,
      openStatus,
      closeDigits: closeInfo.digits,
      closeExtraCut: closeInfo.extraCut,
      closeStandaloneMain: closeInfo.standaloneMain,
      closeDirect: false,
      closeCut: false,
      closePass: false,
      closeStatus: 'PENDING',
      dayPass: openPass,
      dayBoth: false,
      dayDirectPass: openDirect,
      dayResult: openPass ? 'OPEN_PASS' : 'OPEN_FAIL',
      top2Totals: top2TotalsRaw,
      top2TotalCuts: top2TotalCutsRaw,
      totalExactPass: false,
      totalCutPass: false,
      totalPassWithCut: false,
      totalStatus: 'PENDING',
      top2MinusTotals,
      minusExactPass: false,
      top3Jodis,
      top6Jodis,
      top8Jodis,
      top10Jodis,
      jodiSharp,
      jodiMassPct,
      jodiTop1Pass: false,
      jodiExactPass: false,
      jodiRevPass: false,
      jodiFamPass: false,
      jodiStatus: 'PENDING',
      top2Conds,
      condPass: false
    };
  }

  const actualPlusTotal = calculatePlusTotal(o, cl);
  const actualMinusTotal = calculateMinusTotal(o, cl);
  const actualCondPair = `${calculateCN(o, cl)}-${calculateCloseCond(o, cl)}`;
  const actualFam = getJodiFamilyKey(o, cl);
  const revJodi = `${cl}${o}`;

  const closeDirect = closeInfo.digits.includes(cl);
  const closeCut = !closeDirect && closeInfo.extraCut === cl;
  const closePass = closeDirect || closeCut;
  const closeStatus = closeDirect ? 'DIRECT' : closeCut ? 'CUT' : 'FAIL';

  const dayPass = openPass || closePass;
  const dayBoth = openPass && closePass;
  const dayDirectPass = openDirect || closeDirect;
  const dayResult = dayBoth ? 'BOTH' : dayPass ? 'PASS' : 'FAIL';

  const totalInfo = getTop2TotalCutInfo(res.topPlusTotals, actualPlusTotal);
  const minusExactPass = top2MinusTotals.includes(actualMinusTotal);

  const jodiTop1Pass = top6Jodis[0] === val;
  const jodiExactPass = top6Jodis.includes(val);
  const jodiRevPass = !jodiExactPass && o !== cl && top6Jodis.includes(revJodi);
  const jodiFamPass = top6Items.some((x) => getJodiFamilyKey(x.open, x.close) === actualFam);
  const jodiStatus = jodiTop1Pass
    ? 'TOP1'
    : jodiExactPass
    ? 'EXACT'
    : jodiRevPass
    ? 'REV'
    : jodiFamPass
    ? 'FAM'
    : 'FAIL';

  const condPass = top2Conds.includes(actualCondPair);
  // ML accuracy check: PLAY/WATCH right when draw passed; SKIP right when draw failed (avoided fail!)
  const mlRight = mlGrade ? (mlGrade === 'SKIP' ? !dayPass : dayPass) : null;

  return {
    index: idx + 1,
    rowNum: r + 1,
    colNum: c + 1,
    dayLabel: COL_HEADERS[c] || `Col ${c + 1}`,
    dateLabel: cleanDateLabel(dates?.[r]),
    actualJodi: val,
    actualO: o,
    actualC: cl,
    actualPlusTotal,
    actualMinusTotal,
    actualCondPair,
    isRed: isRedJodi(val),
    isOpenOnly: false,
    mlGrade,
    mlStrong,
    mlLabel,
    mlScore,
    mlSummary,
    mlRight,
    openDigits: openInfo.digits,
    openExtraCut: openInfo.extraCut,
    openStandaloneMain: openInfo.standaloneMain,
    openDirect,
    openCut,
    openPass,
    openStatus,
    closeDigits: closeInfo.digits,
    closeExtraCut: closeInfo.extraCut,
    closeStandaloneMain: closeInfo.standaloneMain,
    closeDirect,
    closeCut,
    closePass,
    closeStatus,
    dayPass,
    dayBoth,
    dayDirectPass,
    dayResult,
    ...totalInfo,
    top2MinusTotals,
    minusExactPass,
    top3Jodis,
    top6Jodis,
    top8Jodis,
    top10Jodis,
    jodiSharp,
    jodiMassPct,
    jodiTop1Pass,
    jodiExactPass,
    jodiRevPass,
    jodiFamPass,
    jodiStatus,
    top2Conds,
    condPass
  };
};

const finalizeJodiSummary = (rows) => {
  const completedRows = rows.filter((r) => !r.isOpenOnly);
  const liveRows = rows.filter((r) => r.isOpenOnly);
  const n = completedRows.length;
  let dayPass = 0, dayDirectPass = 0, dayBoth = 0;
  let openPass = 0, openDirect = 0, openCut = 0;
  let closePass = 0, closeDirect = 0, closeCut = 0;
  let totalExactPass = 0, totalWithCutPass = 0, minusExactPass = 0;
  let jodiExactPass = 0, jodiTop1Pass = 0, jodiRevPass = 0, jodiFamPass = 0, condPass = 0;
  let jodiSharpPass = 0, jodiSharpTotal = 0;
  let mlPlayPass = 0, mlPlayTotal = 0, mlStrongPass = 0, mlStrongTotal = 0;
  let mlWatchPass = 0, mlWatchTotal = 0, mlSkipPass = 0, mlSkipTotal = 0, mlRightCount = 0, mlCheckedTotal = 0;
  const passedJodis = [];

  for (const r of completedRows) {
    if (r.dayPass) dayPass++;
    if (r.mlGrade) {
      mlCheckedTotal++;
      if (r.mlRight) mlRightCount++;
      if (r.mlGrade === 'PLAY') {
        mlPlayTotal++;
        if (r.dayPass) mlPlayPass++;
        if (r.mlStrong) {
          mlStrongTotal++;
          if (r.dayPass) mlStrongPass++;
        }
      } else if (r.mlGrade === 'WATCH') {
        mlWatchTotal++;
        if (r.dayPass) mlWatchPass++;
      } else if (r.mlGrade === 'SKIP') {
        mlSkipTotal++;
        if (r.dayPass) mlSkipPass++;
      }
    }
    if (r.dayDirectPass) dayDirectPass++;
    if (r.dayBoth) dayBoth++;
    if (r.openPass) openPass++;
    if (r.openDirect) openDirect++;
    if (r.openCut) openCut++;
    if (r.closePass) closePass++;
    if (r.closeDirect) closeDirect++;
    if (r.closeCut) closeCut++;
    if (r.totalExactPass) totalExactPass++;
    if (r.totalPassWithCut) totalWithCutPass++;
    if (r.minusExactPass) minusExactPass++;
    if (r.jodiExactPass) {
      jodiExactPass++;
      passedJodis.push(r.jodiTop1Pass ? `${r.actualJodi}(#1)` : r.actualJodi);
    }
    if (r.jodiSharp) {
      jodiSharpTotal++;
      if (r.jodiExactPass) jodiSharpPass++;
    }
    if (r.jodiTop1Pass) jodiTop1Pass++;
    if (r.jodiRevPass) jodiRevPass++;
    if (r.jodiFamPass) jodiFamPass++;
    if (r.condPass) condPass++;
  }

  return {
    n,
    liveOpenRows: liveRows.length,
    liveOpenPass: liveRows.filter((r) => r.openPass).length,
    latestRow: rows.length > 0 ? rows[rows.length - 1] : null,
    dayPass,
    dayFail: n - dayPass,
    dayPassPct: pct(dayPass, n),
    dayDirectPass,
    dayDirectPct: pct(dayDirectPass, n),
    dayBoth,
    openPass,
    openDirect,
    openCut,
    openFail: n - openPass,
    openPct: pct(openPass, n),
    closePass,
    closeDirect,
    closeCut,
    closeFail: n - closePass,
    closePct: pct(closePass, n),
    totalExactPass,
    totalExactFail: n - totalExactPass,
    totalExactPct: pct(totalExactPass, n),
    totalWithCutPass,
    totalWithCutPct: pct(totalWithCutPass, n),
    minusExactPass,
    jodiExactPass,
    jodiExactFail: n - jodiExactPass,
    jodiExactPct: pct(jodiExactPass, n),
    jodiTop1Pass,
    jodiRevPass,
    jodiExactOrRevPass: jodiExactPass + jodiRevPass,
    jodiFamPass,
    jodiFamPct: pct(jodiFamPass, n),
    jodiSharpPass,
    jodiSharpTotal,
    jodiSharpPct: pct(jodiSharpPass, jodiSharpTotal),
    condPass,
    passedJodis,
    mlPlayPass,
    mlPlayTotal,
    mlPlayPct: pct(mlPlayPass, mlPlayTotal),
    mlStrongPass,
    mlStrongTotal,
    mlStrongPct: pct(mlStrongPass, mlStrongTotal),
    mlWatchPass,
    mlWatchTotal,
    mlWatchPct: pct(mlWatchPass, mlWatchTotal),
    mlSkipPass,
    mlSkipTotal,
    mlSkipAvoidedFail: mlSkipTotal - mlSkipPass,
    mlSkipPassPct: pct(mlSkipPass, mlSkipTotal),
    mlRightCount,
    mlCheckedTotal,
    mlRightPct: pct(mlRightCount, mlCheckedTotal)
  };
};

export const evaluateJodiChartLastNDays = ({
  chart,
  chartName,
  days = 50,
  customAIPatterns = []
}) => {
  const safeDays = Math.max(1, parseInt(days, 10) || 50);
  const { grid, cols, cells } = extractJodiCells(chart);
  const slice = selectWindowCells(cells, safeDays);
  const dates = Array.isArray(chart?.dates) ? chart.dates : [];
  const rows = [];

  const batchMap = computePositionStrictJodiBatch({
    grid,
    cols,
    chartName,
    targetCells: slice,
    customAIPatterns
  });

  for (let i = 0; i < slice.length; i++) {
    const cell = slice[i];
    const res = batchMap.get(`${cell.r}_${cell.c}`);
    if (!res || res.empty) continue;
    rows.push(buildJodiRowRecord(cell, rows.length, res, dates));
  }

  return {
    mode: 'jodi',
    chartName,
    days: safeDays,
    totalAvailable: cells.length,
    rows,
    summary: finalizeJodiSummary(rows)
  };
};

export const evaluateJodiChartLastNDaysAsync = async ({
  chart,
  chartName,
  days = 50,
  customAIPatterns = [],
  onProgress,
  isCancelled
}) => {
  const safeDays = Math.max(1, parseInt(days, 10) || 50);
  const cacheKey = getChartFingerprint(chart, chartName, 'jodi', safeDays, customAIPatterns);
  if (RESULT_CACHE.has(cacheKey)) {
    const cached = RESULT_CACHE.get(cacheKey);
    if (onProgress) onProgress(cached.rows.length, cached.rows.length);
    return cached;
  }

  const { grid, cols, cells } = extractJodiCells(chart);
  const slice = selectWindowCells(cells, safeDays);
  const dates = Array.isArray(chart?.dates) ? chart.dates : [];
  const rows = [];

  // Single-pass O(N) causal evaluation — ~30x-50x faster than N separate full replays!
  const batchMap = computePositionStrictJodiBatch({
    grid,
    cols,
    chartName,
    targetCells: slice,
    customAIPatterns
  });

  for (let i = 0; i < slice.length; i++) {
    if (isCancelled && isCancelled()) return null;
    const cell = slice[i];
    const res = batchMap.get(`${cell.r}_${cell.c}`);
    if (res && !res.empty) {
      rows.push(buildJodiRowRecord(cell, rows.length, res, dates));
    }
  }
  if (onProgress) onProgress(slice.length, slice.length);
  await yieldToFrame();

  if (isCancelled && isCancelled()) return null;
  const output = {
    mode: 'jodi',
    chartName,
    days: safeDays,
    totalAvailable: cells.length,
    rows,
    summary: finalizeJodiSummary(rows)
  };
  RESULT_CACHE.set(cacheKey, output);
  return output;
};

const parsePanaCellDescriptor = (rawCell, r, c) => {
  if (!rawCell || typeof rawCell !== 'object') return null;
  const norm = normalizePanaCell(rawCell);
  const rawVal = (norm.val || '').toString().trim();
  if (isHolidayCell(rawVal)) return null;

  const op = /^\d{3}$/.test((norm.openPana || '').trim()) ? normalizeMatkaPana(norm.openPana.trim()) : '';
  const cp = /^\d{3}$/.test((norm.closePana || '').trim()) ? normalizeMatkaPana(norm.closePana.trim()) : '';

  if (op && cp) {
    const o = getPanaTotal(op);
    const cl = getPanaTotal(cp);
    if (o !== null && cl !== null) {
      return { r, c, openPana: op, closePana: cp, val: `${o}${cl}`, o, cl, isOpenOnly: false };
    }
  }
  if (/^\d{2}$/.test(rawVal)) {
    return {
      r,
      c,
      openPana: op,
      closePana: cp,
      val: rawVal,
      o: parseInt(rawVal[0], 10),
      cl: parseInt(rawVal[1], 10),
      isOpenOnly: false
    };
  }
  if ((op && !cp && (!rawVal || /^\d$/.test(rawVal))) || (!op && !cp && /^\d$/.test(rawVal))) {
    const o = op ? getPanaTotal(op) : parseInt(rawVal[0], 10);
    if (o !== null && !Number.isNaN(o)) {
      return { r, c, openPana: op, closePana: '', val: `${o}`, o, cl: null, isOpenOnly: true };
    }
  }
  return null;
};

const extractPanaCells = (chart) => {
  const grid = Array.isArray(chart?.data) ? chart.data : [];
  const cols = Math.max(1, Math.min(8, parseInt(chart?.cols, 10) || (grid[0]?.length || 7)));
  const cells = [];

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < Math.min(cols, row.length); c++) {
      const desc = parsePanaCellDescriptor(row[c], r, c);
      if (desc) cells.push(desc);
    }
  }

  return { grid, cols, cells };
};

const buildPanaRowRecord = (cell, idx, res, dates) => {
  const { r, c, openPana, closePana, val, o, cl, isOpenOnly = false } = cell;
  const actualOpenFam = openPana ? getPanaFamilyKey(openPana) : '';
  const openSingles = (res.topOpenSingles || []).slice(0, 3).map((x) => x.digit);
  const closeSingles = (res.topCloseSingles || []).slice(0, 3).map((x) => x.digit);
  const openSinglePass = openSingles.includes(o);

  const top2OtcPanas = (res.top4OTCPanas || []).slice(0, 3).map((x) => x.pana);
  const top2OpenPanas = (res.topOpenPanas || []).slice(0, 3).map((x) => x.pana);
  const top2ClosePanas = (res.topClosePanas || []).slice(0, 3).map((x) => x.pana);
  const openPanaExact = Boolean(openPana && top2OpenPanas.includes(openPana));
  const openPanaFam = Boolean(actualOpenFam && top2OpenPanas.some((p) => getPanaFamilyKey(p) === actualOpenFam));

  const top2TotalsRaw = (res.topPlusTotals || []).slice(0, 2).map((x) => x.digit);
  const top2TotalCutsRaw = Array.from(
    new Set(top2TotalsRaw.map((d) => cutDigit(d)).filter((cd) => !top2TotalsRaw.includes(cd)))
  );
  const top2BracketItems = (res.topBrackets || []).slice(0, 2);
  const top2Brackets = top2BracketItems.map((x) => x.jodi);

  if (isOpenOnly) {
    const otcExactPass = Boolean(openPana && top2OtcPanas.includes(openPana));
    const otcFamPass = Boolean(actualOpenFam && top2OtcPanas.some((p) => getPanaFamilyKey(p) === actualOpenFam));
    const otcPanaHit = otcExactPass || otcFamPass;
    const openPanaHit = openPanaExact || openPanaFam;
    const ocPanaPass = openPanaHit;
    const otcRescuePass = !ocPanaPass && otcPanaHit;
    const panaDayPass = ocPanaPass || otcPanaHit;
    return {
      index: idx + 1,
      rowNum: r + 1,
      colNum: c + 1,
      dayLabel: COL_HEADERS[c] || `Col ${c + 1}`,
      dateLabel: cleanDateLabel(dates?.[r]),
      actualOpenPana: openPana || '---',
      actualClosePana: '---',
      actualJodi: val,
      actualO: o,
      actualC: null,
      actualPlusTotal: null,
      actualMinusTotal: null,
      isRed: false,
      isOpenOnly: true,
      openSingles,
      closeSingles,
      openSinglePass,
      closeSinglePass: false,
      singleDayPass: openSinglePass,
      singleBothPass: false,
      openPanaHit,
      closePanaHit: false,
      ocPanaPass,
      otcPanaHit,
      otcRescuePass,
      panaDayPass,
      panaBothPass: false,
      dayResult: panaDayPass ? 'OPEN_PASS' : 'OPEN_FAIL',
      top2OtcPanas,
      otcExactPass,
      otcFamPass,
      top2OpenPanas,
      openPanaExact,
      openPanaFam,
      top2ClosePanas,
      closePanaExact: false,
      closePanaFam: false,
      anyPanaExact: openPanaExact || otcExactPass,
      anyPanaFam: openPanaFam || otcFamPass,
      top2Totals: top2TotalsRaw,
      top2TotalCuts: top2TotalCutsRaw,
      totalExactPass: false,
      totalCutPass: false,
      totalPassWithCut: false,
      totalStatus: 'PENDING',
      top2Brackets,
      bracketExactPass: false,
      bracketRevPass: false,
      bracketFamPass: false,
      bracketStatus: 'PENDING',
      hsaHit: false,
      hsbHit: false,
      fsHit: false
    };
  }

  const actualPlusTotal = calculatePlusTotal(o, cl);
  const actualMinusTotal = calculateMinusTotal(o, cl);
  const actualCloseFam = closePana ? getPanaFamilyKey(closePana) : '';
  const actualJodiFam = getJodiFamilyKey(o, cl);
  const revJodi = `${cl}${o}`;

  const closeSinglePass = closeSingles.includes(cl);
  const singleDayPass = openSinglePass || closeSinglePass;
  const singleBothPass = openSinglePass && closeSinglePass;

  const otcExactPass = Boolean(
    (openPana && top2OtcPanas.includes(openPana)) ||
    (closePana && top2OtcPanas.includes(closePana))
  );
  const otcFamPass = top2OtcPanas.some((p) => {
    const fk = getPanaFamilyKey(p);
    return (actualOpenFam && fk === actualOpenFam) || (actualCloseFam && fk === actualCloseFam);
  });

  const closePanaExact = Boolean(closePana && top2ClosePanas.includes(closePana));
  const closePanaFam = Boolean(actualCloseFam && top2ClosePanas.some((p) => getPanaFamilyKey(p) === actualCloseFam));

  // Strict Pana Pass Rule across all 3 Top-3 boxes (Open Top 3 + Close Top 3 + Fresh OTC Top 3) — Exact OR Cut-Family ONLY (Singles never count!)
  const openPanaHit = openPanaExact || openPanaFam;
  const closePanaHit = closePanaExact || closePanaFam;
  const ocPanaPass = openPanaHit || closePanaHit;
  const otcPanaHit = otcExactPass || otcFamPass;
  const otcRescuePass = !ocPanaPass && otcPanaHit;
  const panaDayPass = ocPanaPass || otcPanaHit;
  const panaBothPass = openPanaHit && closePanaHit;
  const dayResult = panaBothPass ? 'BOTH' : ocPanaPass ? 'PASS' : otcRescuePass ? 'OTC_PASS' : 'FAIL';

  const anyPanaExact = openPanaExact || closePanaExact || otcExactPass;
  const anyPanaFam = openPanaFam || closePanaFam || otcFamPass;

  const totalInfo = getTop2TotalCutInfo(res.topPlusTotals, actualPlusTotal);

  const bracketExactPass = top2Brackets.includes(val);
  const bracketRevPass = !bracketExactPass && o !== cl && top2Brackets.includes(revJodi);
  const bracketFamPass = top2BracketItems.some((x) => getJodiFamilyKey(x.open, x.close) === actualJodiFam);
  const bracketStatus = bracketExactPass
    ? 'EXACT'
    : bracketRevPass
    ? 'REV'
    : bracketFamPass
    ? 'FAM'
    : 'FAIL';

  const hsaHit = Boolean(
    openPana &&
    (res.halfSangamA || []).slice(0, 2).some((x) => x.openPana === openPana && x.closeSingle === cl)
  );
  const hsbHit = Boolean(
    closePana &&
    (res.halfSangamB || []).slice(0, 2).some((x) => x.openSingle === o && x.closePana === closePana)
  );
  const fsHit = Boolean(
    openPana &&
    closePana &&
    (res.fullSangam || []).slice(0, 2).some((x) => x.openPana === openPana && x.closePana === closePana)
  );

  return {
    index: idx + 1,
    rowNum: r + 1,
    colNum: c + 1,
    dayLabel: COL_HEADERS[c] || `Col ${c + 1}`,
    dateLabel: cleanDateLabel(dates?.[r]),
    actualOpenPana: openPana || '---',
    actualClosePana: closePana || '---',
    actualJodi: val,
    actualO: o,
    actualC: cl,
    actualPlusTotal,
    actualMinusTotal,
    isRed: isRedJodi(val),
    isOpenOnly: false,
    openSingles,
    closeSingles,
    openSinglePass,
    closeSinglePass,
    singleDayPass,
    singleBothPass,
    openPanaHit,
    closePanaHit,
    ocPanaPass,
    otcPanaHit,
    otcRescuePass,
    panaDayPass,
    panaBothPass,
    dayResult,
    top2OtcPanas,
    otcExactPass,
    otcFamPass,
    top2OpenPanas,
    openPanaExact,
    openPanaFam,
    top2ClosePanas,
    closePanaExact,
    closePanaFam,
    anyPanaExact,
    anyPanaFam,
    ...totalInfo,
    top2Brackets,
    bracketExactPass,
    bracketRevPass,
    bracketFamPass,
    bracketStatus,
    hsaHit,
    hsbHit,
    fsHit
  };
};

const finalizePanaSummary = (rows) => {
  const completedRows = rows.filter((r) => !r.isOpenOnly);
  const liveRows = rows.filter((r) => r.isOpenOnly);
  const n = completedRows.length;
  let singleDayPass = 0, singleBothPass = 0, openSinglePass = 0, closeSinglePass = 0;
  let panaDayPass = 0, panaBothPass = 0, openPanaHit = 0, closePanaHit = 0;
  let ocPanaPass = 0, otcPanaHit = 0, otcRescuePass = 0;
  let otcExactPass = 0, otcFamPass = 0;
  let openPanaExact = 0, openPanaFam = 0, closePanaExact = 0, closePanaFam = 0;
  let anyPanaExact = 0, anyPanaFam = 0;
  let totalExactPass = 0, totalWithCutPass = 0;
  let bracketExactPass = 0, bracketRevPass = 0, bracketFamPass = 0;
  let hsaHit = 0, hsbHit = 0, fsHit = 0;

  for (const r of completedRows) {
    if (r.singleDayPass) singleDayPass++;
    if (r.singleBothPass) singleBothPass++;
    if (r.openSinglePass) openSinglePass++;
    if (r.closeSinglePass) closeSinglePass++;
    if (r.panaDayPass) panaDayPass++;
    if (r.panaBothPass) panaBothPass++;
    if (r.openPanaHit) openPanaHit++;
    if (r.closePanaHit) closePanaHit++;
    if (r.ocPanaPass) ocPanaPass++;
    if (r.otcPanaHit) otcPanaHit++;
    if (r.otcRescuePass) otcRescuePass++;
    if (r.otcExactPass) otcExactPass++;
    if (r.otcFamPass) otcFamPass++;
    if (r.openPanaExact) openPanaExact++;
    if (r.openPanaFam) openPanaFam++;
    if (r.closePanaExact) closePanaExact++;
    if (r.closePanaFam) closePanaFam++;
    if (r.anyPanaExact) anyPanaExact++;
    if (r.anyPanaFam) anyPanaFam++;
    if (r.totalExactPass) totalExactPass++;
    if (r.totalPassWithCut) totalWithCutPass++;
    if (r.bracketExactPass) bracketExactPass++;
    if (r.bracketRevPass) bracketRevPass++;
    if (r.bracketFamPass) bracketFamPass++;
    if (r.hsaHit) hsaHit++;
    if (r.hsbHit) hsbHit++;
    if (r.fsHit) fsHit++;
  }

  return {
    n,
    liveOpenRows: liveRows.length,
    liveOpenPass: liveRows.filter((r) => r.panaDayPass).length,
    latestRow: rows.length > 0 ? rows[rows.length - 1] : null,
    panaDayPass,
    panaDayFail: n - panaDayPass,
    panaDayPct: pct(panaDayPass, n),
    ocPanaPass,
    ocPanaPct: pct(ocPanaPass, n),
    otcPanaHit,
    otcRescuePass,
    panaBothPass,
    openPanaHit,
    closePanaHit,
    singleDayPass,
    singleDayFail: n - singleDayPass,
    singleDayPct: pct(singleDayPass, n),
    singleBothPass,
    openSinglePass,
    closeSinglePass,
    otcExactPass,
    otcFamPass,
    openPanaExact,
    openPanaFam,
    closePanaExact,
    closePanaFam,
    anyPanaExact,
    anyPanaFam,
    totalExactPass,
    totalExactFail: n - totalExactPass,
    totalExactPct: pct(totalExactPass, n),
    totalWithCutPass,
    totalWithCutPct: pct(totalWithCutPass, n),
    bracketExactPass,
    bracketRevPass,
    bracketFamPass,
    hsaHit,
    hsbHit,
    fsHit
  };
};

export const evaluatePanaChartLastNDays = ({ chart, chartName, days = 50 }) => {
  const safeDays = Math.max(1, parseInt(days, 10) || 50);
  const { grid, cols, cells } = extractPanaCells(chart);
  const slice = selectWindowCells(cells, safeDays);
  const dates = Array.isArray(chart?.dates) ? chart.dates : [];
  const rows = [];

  const profile = getPanaMarketProfile(chartName);
  const singleHistory = cells
    .filter((d) => !d.isOpenOnly)
    .map((d) => ({ r: d.r, c: d.c, o: d.o, cl: d.cl, v: d.val }));
  const hedgeBatch = computePositionStrictSingleProbsBatch({
    history: singleHistory,
    safeCols: cols,
    marketKey: profile.marketKey,
    targetCells: slice.filter((d) => !d.isOpenOnly)
  });

  const panaBatch = computePanaBatch({
    grid,
    cols,
    chartName,
    targetCells: slice,
    precomputedHedgeMap: hedgeBatch
  });

  for (let i = 0; i < slice.length; i++) {
    const cell = slice[i];
    const res = panaBatch.get(`${cell.r}_${cell.c}`);
    if (!res || res.empty) continue;
    rows.push(buildPanaRowRecord(cell, rows.length, res, dates));
  }

  return {
    mode: 'pana',
    chartName,
    days: safeDays,
    totalAvailable: cells.length,
    rows,
    summary: finalizePanaSummary(rows)
  };
};

export const evaluatePanaChartLastNDaysAsync = async ({
  chart,
  chartName,
  days = 50,
  onProgress,
  isCancelled
}) => {
  const safeDays = Math.max(1, parseInt(days, 10) || 50);
  const cacheKey = getChartFingerprint(chart, chartName, 'pana', safeDays);
  if (RESULT_CACHE.has(cacheKey)) {
    const cached = RESULT_CACHE.get(cacheKey);
    if (onProgress) onProgress(cached.rows.length, cached.rows.length);
    return cached;
  }

  const { grid, cols, cells } = extractPanaCells(chart);
  const slice = selectWindowCells(cells, safeDays);
  const dates = Array.isArray(chart?.dates) ? chart.dates : [];
  const rows = [];

  // Single-pass O(N) causal single-prob + Pana batch — ~50x faster with zero main-thread lag!
  const profile = getPanaMarketProfile(chartName);
  const singleHistory = cells
    .filter((d) => !d.isOpenOnly)
    .map((d) => ({ r: d.r, c: d.c, o: d.o, cl: d.cl, v: d.val }));
  const hedgeBatch = computePositionStrictSingleProbsBatch({
    history: singleHistory,
    safeCols: cols,
    marketKey: profile.marketKey,
    targetCells: slice.filter((d) => !d.isOpenOnly)
  });

  if (isCancelled && isCancelled()) return null;

  const panaBatch = computePanaBatch({
    grid,
    cols,
    chartName,
    targetCells: slice,
    precomputedHedgeMap: hedgeBatch
  });

  for (let i = 0; i < slice.length; i++) {
    if (isCancelled && isCancelled()) return null;
    const cell = slice[i];
    const res = panaBatch.get(`${cell.r}_${cell.c}`);
    if (res && !res.empty) {
      rows.push(buildPanaRowRecord(cell, rows.length, res, dates));
    }
  }
  if (onProgress) onProgress(slice.length, slice.length);
  await yieldToFrame();

  if (isCancelled && isCancelled()) return null;
  const output = {
    mode: 'pana',
    chartName,
    days: safeDays,
    totalAvailable: cells.length,
    rows,
    summary: finalizePanaSummary(rows)
  };
  RESULT_CACHE.set(cacheKey, output);
  return output;
};

export const evaluateSingleCell = ({
  chart,
  chartName,
  mode = 'jodi',
  rowNum,
  colNum,
  customAIPatterns = []
}) => {
  const grid = Array.isArray(chart?.data) ? chart.data : [];
  const cols = Math.max(1, Math.min(8, parseInt(chart?.cols, 10) || (grid[0]?.length || 7)));
  const rNum = parseInt(rowNum, 10);
  const cNum = parseInt(colNum, 10);

  if (!rNum || !cNum || rNum < 1 || cNum < 1 || rNum > grid.length || cNum > cols) {
    return { empty: true, reason: `Row ${rowNum || '?'} / Col ${colNum || '?'} is outside this chart (1–${grid.length} rows, 1–${cols} cols).` };
  }

  const r = rNum - 1;
  const c = cNum - 1;
  const rawCell = grid[r]?.[c];
  if (!rawCell || typeof rawCell !== 'object') {
    return { empty: true, reason: `Row #${rNum} ${COL_HEADERS[c] || `Col ${cNum}`} is empty.` };
  }

  const rawVal = (rawCell.val || '').toString().trim();
  if (isHolidayCell(rawVal)) {
    return { empty: true, reason: `Row #${rNum} ${COL_HEADERS[c] || `Col ${cNum}`} is a holiday (**).` };
  }

  const dates = Array.isArray(chart?.dates) ? chart.dates : [];

  if (mode === 'pana') {
    const desc = parsePanaCellDescriptor(rawCell, r, c);
    if (!desc) {
      return { empty: true, reason: `Row #${rNum} ${COL_HEADERS[c] || `Col ${cNum}`} has no valid Pana or Jodi digits.` };
    }
    const res = computePanaPrediction({
      grid,
      cols,
      chartName,
      targetRow: rNum,
      targetCol: cNum,
      useLiveOpen: false
    });
    if (!res || res.empty) {
      return { empty: true, reason: 'Not enough past rows before this cell to predict.' };
    }
    return {
      empty: false,
      mode: 'pana',
      rowNum: rNum,
      colNum: cNum,
      record: buildPanaRowRecord(desc, 0, res, dates)
    };
  }

  let cellDesc = null;
  if (/^\d{2}$/.test(rawVal)) {
    cellDesc = { r, c, val: rawVal, o: parseInt(rawVal[0], 10), cl: parseInt(rawVal[1], 10), isOpenOnly: false };
  } else if (/^\d$/.test(rawVal)) {
    cellDesc = { r, c, val: rawVal, o: parseInt(rawVal[0], 10), cl: null, isOpenOnly: true };
  } else {
    return { empty: true, reason: `Row #${rNum} ${COL_HEADERS[c] || `Col ${cNum}`} has no valid 1 or 2 digit number.` };
  }

  const res = computePositionStrictJodiPrediction({
    grid,
    cols,
    chartName,
    targetRow: rNum,
    targetCol: cNum,
    useLiveOpen: false,
    customAIPatterns
  });
  if (!res || res.empty) {
    return { empty: true, reason: 'Not enough past rows before this cell to predict.' };
  }
  return {
    empty: false,
    mode: 'jodi',
    rowNum: rNum,
    colNum: cNum,
    record: buildJodiRowRecord(cellDesc, 0, res, dates)
  };
};

export const aggregateJodiSummaries = (summaries = []) => {
  const acc = {
    n: 0,
    dayPass: 0,
    dayDirectPass: 0,
    dayBoth: 0,
    openPass: 0,
    openDirect: 0,
    openCut: 0,
    closePass: 0,
    closeDirect: 0,
    closeCut: 0,
    totalExactPass: 0,
    totalWithCutPass: 0,
    minusExactPass: 0,
    jodiExactPass: 0,
    jodiTop1Pass: 0,
    jodiRevPass: 0,
    jodiFamPass: 0,
    jodiSharpPass: 0,
    jodiSharpTotal: 0,
    condPass: 0,
    mlPlayPass: 0,
    mlPlayTotal: 0,
    mlStrongPass: 0,
    mlStrongTotal: 0,
    mlWatchPass: 0,
    mlWatchTotal: 0,
    mlSkipPass: 0,
    mlSkipTotal: 0,
    mlRightCount: 0,
    mlCheckedTotal: 0
  };
  for (const s of summaries) {
    if (!s) continue;
    acc.n += s.n || 0;
    acc.dayPass += s.dayPass || 0;
    acc.dayDirectPass += s.dayDirectPass || 0;
    acc.dayBoth += s.dayBoth || 0;
    acc.openPass += s.openPass || 0;
    acc.openDirect += s.openDirect || 0;
    acc.openCut += s.openCut || 0;
    acc.closePass += s.closePass || 0;
    acc.closeDirect += s.closeDirect || 0;
    acc.closeCut += s.closeCut || 0;
    acc.totalExactPass += s.totalExactPass || 0;
    acc.totalWithCutPass += s.totalWithCutPass || 0;
    acc.minusExactPass += s.minusExactPass || 0;
    acc.jodiExactPass += s.jodiExactPass || 0;
    acc.jodiTop1Pass += s.jodiTop1Pass || 0;
    acc.jodiRevPass += s.jodiRevPass || 0;
    acc.jodiFamPass += s.jodiFamPass || 0;
    acc.jodiSharpPass += s.jodiSharpPass || 0;
    acc.jodiSharpTotal += s.jodiSharpTotal || 0;
    acc.condPass += s.condPass || 0;
    acc.mlPlayPass += s.mlPlayPass || 0;
    acc.mlPlayTotal += s.mlPlayTotal || 0;
    acc.mlStrongPass += s.mlStrongPass || 0;
    acc.mlStrongTotal += s.mlStrongTotal || 0;
    acc.mlWatchPass += s.mlWatchPass || 0;
    acc.mlWatchTotal += s.mlWatchTotal || 0;
    acc.mlSkipPass += s.mlSkipPass || 0;
    acc.mlSkipTotal += s.mlSkipTotal || 0;
    acc.mlRightCount += s.mlRightCount || 0;
    acc.mlCheckedTotal += s.mlCheckedTotal || 0;
  }
  return {
    ...acc,
    dayFail: acc.n - acc.dayPass,
    dayPassPct: pct(acc.dayPass, acc.n),
    dayDirectPct: pct(acc.dayDirectPass, acc.n),
    openFail: acc.n - acc.openPass,
    openPct: pct(acc.openPass, acc.n),
    closeFail: acc.n - acc.closePass,
    closePct: pct(acc.closePass, acc.n),
    totalExactFail: acc.n - acc.totalExactPass,
    totalExactPct: pct(acc.totalExactPass, acc.n),
    totalWithCutPct: pct(acc.totalWithCutPass, acc.n),
    jodiExactFail: acc.n - acc.jodiExactPass,
    jodiExactPct: pct(acc.jodiExactPass, acc.n),
    jodiExactOrRevPass: acc.jodiExactPass + acc.jodiRevPass,
    jodiFamPct: pct(acc.jodiFamPass, acc.n),
    jodiSharpPct: pct(acc.jodiSharpPass, acc.jodiSharpTotal),
    mlPlayPct: pct(acc.mlPlayPass, acc.mlPlayTotal),
    mlStrongPct: pct(acc.mlStrongPass, acc.mlStrongTotal),
    mlWatchPct: pct(acc.mlWatchPass, acc.mlWatchTotal),
    mlSkipPassPct: pct(acc.mlSkipPass, acc.mlSkipTotal),
    mlSkipAvoidedFail: acc.mlSkipTotal - acc.mlSkipPass,
    mlRightPct: pct(acc.mlRightCount, acc.mlCheckedTotal)
  };
};

export const aggregatePanaSummaries = (summaries = []) => {
  const acc = {
    n: 0,
    panaDayPass: 0,
    ocPanaPass: 0,
    otcPanaHit: 0,
    otcRescuePass: 0,
    panaBothPass: 0,
    openPanaHit: 0,
    closePanaHit: 0,
    singleDayPass: 0,
    singleBothPass: 0,
    openSinglePass: 0,
    closeSinglePass: 0,
    otcExactPass: 0,
    otcFamPass: 0,
    openPanaExact: 0,
    openPanaFam: 0,
    closePanaExact: 0,
    closePanaFam: 0,
    anyPanaExact: 0,
    anyPanaFam: 0,
    totalExactPass: 0,
    totalWithCutPass: 0,
    bracketExactPass: 0,
    bracketRevPass: 0,
    bracketFamPass: 0,
    hsaHit: 0,
    hsbHit: 0,
    fsHit: 0
  };
  for (const s of summaries) {
    if (!s) continue;
    acc.n += s.n || 0;
    acc.panaDayPass += s.panaDayPass || 0;
    acc.ocPanaPass += s.ocPanaPass || 0;
    acc.otcPanaHit += s.otcPanaHit || 0;
    acc.otcRescuePass += s.otcRescuePass || 0;
    acc.panaBothPass += s.panaBothPass || 0;
    acc.openPanaHit += s.openPanaHit || 0;
    acc.closePanaHit += s.closePanaHit || 0;
    acc.singleDayPass += s.singleDayPass || 0;
    acc.singleBothPass += s.singleBothPass || 0;
    acc.openSinglePass += s.openSinglePass || 0;
    acc.closeSinglePass += s.closeSinglePass || 0;
    acc.otcExactPass += s.otcExactPass || 0;
    acc.otcFamPass += s.otcFamPass || 0;
    acc.openPanaExact += s.openPanaExact || 0;
    acc.openPanaFam += s.openPanaFam || 0;
    acc.closePanaExact += s.closePanaExact || 0;
    acc.closePanaFam += s.closePanaFam || 0;
    acc.anyPanaExact += s.anyPanaExact || 0;
    acc.anyPanaFam += s.anyPanaFam || 0;
    acc.totalExactPass += s.totalExactPass || 0;
    acc.totalWithCutPass += s.totalWithCutPass || 0;
    acc.bracketExactPass += s.bracketExactPass || 0;
    acc.bracketRevPass += s.bracketRevPass || 0;
    acc.bracketFamPass += s.bracketFamPass || 0;
    acc.hsaHit += s.hsaHit || 0;
    acc.hsbHit += s.hsbHit || 0;
    acc.fsHit += s.fsHit || 0;
  }
  return {
    ...acc,
    panaDayFail: acc.n - acc.panaDayPass,
    panaDayPct: pct(acc.panaDayPass, acc.n),
    ocPanaPct: pct(acc.ocPanaPass, acc.n),
    singleDayFail: acc.n - acc.singleDayPass,
    singleDayPct: pct(acc.singleDayPass, acc.n),
    totalExactFail: acc.n - acc.totalExactPass,
    totalExactPct: pct(acc.totalExactPass, acc.n),
    totalWithCutPct: pct(acc.totalWithCutPass, acc.n)
  };
};
