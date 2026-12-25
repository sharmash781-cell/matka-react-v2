// Pure ES module: Strictly causal walk-forward Testing Results engine for Jodi & Pana charts.
// Evaluates the last N valid draws (default 50) directly against the live chart database.
// Uses Top-2 Totals ONLY (exact & with cut +5), 2-Family Cut Rule on Open/Close, and zero mutation.

import {
  computePositionStrictJodiPrediction,
  calculatePlusTotal,
  calculateMinusTotal,
  calculateCN,
  calculateCloseCond,
  isRedJodi,
  cutDigit
} from './jodiPositionEngine.js';
import {
  computePanaPrediction,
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

export const getChartFingerprint = (chart, chartName, mode = 'jodi', days = 50) => {
  const grid = Array.isArray(chart?.data) ? chart.data : [];
  const cols = chart?.cols || (grid[0]?.length || 7);
  const updatedAt = chart?.updatedAt || 0;
  const tail = [];
  for (let r = grid.length - 1; r >= 0 && tail.length < 6; r--) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = Math.min(cols, row.length) - 1; c >= 0 && tail.length < 6; c--) {
      const cell = row[c];
      if (!cell || typeof cell !== 'object') continue;
      const v = (cell.val || '').toString().trim();
      const op = (cell.openPana || '').toString().trim();
      const cp = (cell.closePana || '').toString().trim();
      if (v || op || cp) tail.push(`${r}:${c}:${v}|${op}|${cp}`);
    }
  }
  return `${mode}|${days}|${chartName}|${cols}|${grid.length}|${updatedAt}|${tail.join(',')}`;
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
      if (!/^\d{2}$/.test(v)) continue;
      cells.push({ r, c, val: v, o: parseInt(v[0], 10), cl: parseInt(v[1], 10) });
    }
  }
  return { grid, cols, cells };
};

const buildJodiRowRecord = (cell, idx, res, dates) => {
  const { r, c, val, o, cl } = cell;
  const actualPlusTotal = calculatePlusTotal(o, cl);
  const actualMinusTotal = calculateMinusTotal(o, cl);
  const actualCondPair = `${calculateCN(o, cl)}-${calculateCloseCond(o, cl)}`;
  const actualFam = getJodiFamilyKey(o, cl);
  const revJodi = `${cl}${o}`;

  const openInfo = get2FamCutInfo(res.topOpens || []);
  const closeInfo = get2FamCutInfo(res.topCloses || []);
  const openDirect = openInfo.digits.includes(o);
  const openCut = !openDirect && openInfo.extraCut === o;
  const openPass = openDirect || openCut;
  const openStatus = openDirect ? 'DIRECT' : openCut ? 'CUT' : 'FAIL';

  const closeDirect = closeInfo.digits.includes(cl);
  const closeCut = !closeDirect && closeInfo.extraCut === cl;
  const closePass = closeDirect || closeCut;
  const closeStatus = closeDirect ? 'DIRECT' : closeCut ? 'CUT' : 'FAIL';

  const dayPass = openPass || closePass;
  const dayBoth = openPass && closePass;
  const dayDirectPass = openDirect || closeDirect;
  const dayResult = dayBoth ? 'BOTH' : dayPass ? 'PASS' : 'FAIL';

  const totalInfo = getTop2TotalCutInfo(res.topPlusTotals, actualPlusTotal);
  const top2MinusTotals = (res.topMinusTotals || []).slice(0, 2).map((x) => x.digit);
  const minusExactPass = top2MinusTotals.includes(actualMinusTotal);

  const top3Items = (res.top3 || (res.top5 || []).slice(0, 3));
  const top3Jodis = top3Items.map((x) => x.jodi);
  const jodiTop1Pass = top3Jodis[0] === val;
  const jodiExactPass = top3Jodis.includes(val);
  const jodiRevPass = !jodiExactPass && o !== cl && top3Jodis.includes(revJodi);
  const jodiFamPass = top3Items.some((x) => getJodiFamilyKey(x.open, x.close) === actualFam);
  const jodiStatus = jodiTop1Pass
    ? 'TOP1'
    : jodiExactPass
    ? 'EXACT'
    : jodiRevPass
    ? 'REV'
    : jodiFamPass
    ? 'FAM'
    : 'FAIL';

  const top2Conds = (res.topConditionPairs || []).slice(0, 2).map((x) => x.condPair);
  const condPass = top2Conds.includes(actualCondPair);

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
  const n = rows.length;
  let dayPass = 0, dayDirectPass = 0, dayBoth = 0;
  let openPass = 0, openDirect = 0, openCut = 0;
  let closePass = 0, closeDirect = 0, closeCut = 0;
  let totalExactPass = 0, totalWithCutPass = 0, minusExactPass = 0;
  let jodiExactPass = 0, jodiTop1Pass = 0, jodiRevPass = 0, jodiFamPass = 0, condPass = 0;
  const passedJodis = [];

  for (const r of rows) {
    if (r.dayPass) dayPass++;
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
    if (r.jodiTop1Pass) jodiTop1Pass++;
    if (r.jodiRevPass) jodiRevPass++;
    if (r.jodiFamPass) jodiFamPass++;
    if (r.condPass) condPass++;
  }

  return {
    n,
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
    condPass,
    passedJodis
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
  const slice = cells.slice(-safeDays);
  const dates = Array.isArray(chart?.dates) ? chart.dates : [];
  const rows = [];

  for (let i = 0; i < slice.length; i++) {
    const cell = slice[i];
    const res = computePositionStrictJodiPrediction({
      grid,
      cols,
      chartName,
      targetRow: cell.r + 1,
      targetCol: cell.c + 1,
      useLiveOpen: false,
      customAIPatterns
    });
    if (res.empty) continue;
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
  const cacheKey = getChartFingerprint(chart, chartName, 'jodi', safeDays);
  if (RESULT_CACHE.has(cacheKey)) {
    const cached = RESULT_CACHE.get(cacheKey);
    if (onProgress) onProgress(cached.rows.length, cached.rows.length);
    return cached;
  }

  const { grid, cols, cells } = extractJodiCells(chart);
  const slice = cells.slice(-safeDays);
  const dates = Array.isArray(chart?.dates) ? chart.dates : [];
  const rows = [];

  for (let i = 0; i < slice.length; i++) {
    if (isCancelled && isCancelled()) return null;
    const cell = slice[i];
    const res = computePositionStrictJodiPrediction({
      grid,
      cols,
      chartName,
      targetRow: cell.r + 1,
      targetCol: cell.c + 1,
      useLiveOpen: false,
      customAIPatterns
    });
    if (!res.empty) {
      rows.push(buildJodiRowRecord(cell, rows.length, res, dates));
    }
    if (onProgress && ((i + 1) % 10 === 0 || i === slice.length - 1)) {
      onProgress(i + 1, slice.length);
    }
    if ((i + 1) % 10 === 0 && i < slice.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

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

const extractPanaCells = (chart) => {
  const grid = Array.isArray(chart?.data) ? chart.data : [];
  const cols = Math.max(1, Math.min(8, parseInt(chart?.cols, 10) || (grid[0]?.length || 7)));
  const fullCells = [];
  const fallbackCells = [];

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < Math.min(cols, row.length); c++) {
      const rawCell = row[c];
      if (!rawCell || typeof rawCell !== 'object') continue;
      const norm = normalizePanaCell(rawCell);
      const op = /^\d{3}$/.test((norm.openPana || '').trim()) ? normalizeMatkaPana(norm.openPana.trim()) : '';
      const cp = /^\d{3}$/.test((norm.closePana || '').trim()) ? normalizeMatkaPana(norm.closePana.trim()) : '';
      const val = (norm.val || '').toString().trim();

      if (op && cp) {
        const o = getPanaTotal(op);
        const cl = getPanaTotal(cp);
        if (o !== null && cl !== null) {
          fullCells.push({ r, c, openPana: op, closePana: cp, val: `${o}${cl}`, o, cl });
        }
      } else if (/^\d{2}$/.test(val) && (op || cp)) {
        fallbackCells.push({
          r,
          c,
          openPana: op,
          closePana: cp,
          val,
          o: parseInt(val[0], 10),
          cl: parseInt(val[1], 10)
        });
      }
    }
  }

  return {
    grid,
    cols,
    cells: fullCells.length > 0 ? fullCells : fallbackCells
  };
};

const buildPanaRowRecord = (cell, idx, res, dates) => {
  const { r, c, openPana, closePana, val, o, cl } = cell;
  const actualPlusTotal = calculatePlusTotal(o, cl);
  const actualMinusTotal = calculateMinusTotal(o, cl);
  const actualOpenFam = openPana ? getPanaFamilyKey(openPana) : '';
  const actualCloseFam = closePana ? getPanaFamilyKey(closePana) : '';
  const actualJodiFam = getJodiFamilyKey(o, cl);
  const revJodi = `${cl}${o}`;

  const openSingles = (res.topOpenSingles || []).slice(0, 3).map((x) => x.digit);
  const closeSingles = (res.topCloseSingles || []).slice(0, 3).map((x) => x.digit);
  const openSinglePass = openSingles.includes(o);
  const closeSinglePass = closeSingles.includes(cl);
  const singleDayPass = openSinglePass || closeSinglePass;
  const singleBothPass = openSinglePass && closeSinglePass;
  const dayResult = singleBothPass ? 'BOTH' : singleDayPass ? 'PASS' : 'FAIL';

  const top2OtcPanas = (res.top4OTCPanas || []).slice(0, 2).map((x) => x.pana);
  const otcExactPass = Boolean(
    (openPana && top2OtcPanas.includes(openPana)) ||
    (closePana && top2OtcPanas.includes(closePana))
  );
  const otcFamPass = top2OtcPanas.some((p) => {
    const fk = getPanaFamilyKey(p);
    return (actualOpenFam && fk === actualOpenFam) || (actualCloseFam && fk === actualCloseFam);
  });

  const top2OpenPanas = (res.topOpenPanas || []).slice(0, 2).map((x) => x.pana);
  const openPanaExact = Boolean(openPana && top2OpenPanas.includes(openPana));
  const openPanaFam = Boolean(actualOpenFam && top2OpenPanas.some((p) => getPanaFamilyKey(p) === actualOpenFam));

  const top2ClosePanas = (res.topClosePanas || []).slice(0, 2).map((x) => x.pana);
  const closePanaExact = Boolean(closePana && top2ClosePanas.includes(closePana));
  const closePanaFam = Boolean(actualCloseFam && top2ClosePanas.some((p) => getPanaFamilyKey(p) === actualCloseFam));

  const anyPanaExact = openPanaExact || closePanaExact || otcExactPass;
  const anyPanaFam = openPanaFam || closePanaFam || otcFamPass;

  const totalInfo = getTop2TotalCutInfo(res.topPlusTotals, actualPlusTotal);

  const top2BracketItems = (res.topBrackets || []).slice(0, 2);
  const top2Brackets = top2BracketItems.map((x) => x.jodi);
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
    actualOpenPana: openPana || '***',
    actualClosePana: closePana || '***',
    actualJodi: val,
    actualO: o,
    actualC: cl,
    actualPlusTotal,
    actualMinusTotal,
    isRed: isRedJodi(val),
    openSingles,
    closeSingles,
    openSinglePass,
    closeSinglePass,
    singleDayPass,
    singleBothPass,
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
  const n = rows.length;
  let singleDayPass = 0, singleBothPass = 0, openSinglePass = 0, closeSinglePass = 0;
  let otcExactPass = 0, otcFamPass = 0;
  let openPanaExact = 0, openPanaFam = 0, closePanaExact = 0, closePanaFam = 0;
  let anyPanaExact = 0, anyPanaFam = 0;
  let totalExactPass = 0, totalWithCutPass = 0;
  let bracketExactPass = 0, bracketRevPass = 0, bracketFamPass = 0;
  let hsaHit = 0, hsbHit = 0, fsHit = 0;

  for (const r of rows) {
    if (r.singleDayPass) singleDayPass++;
    if (r.singleBothPass) singleBothPass++;
    if (r.openSinglePass) openSinglePass++;
    if (r.closeSinglePass) closeSinglePass++;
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
  const slice = cells.slice(-safeDays);
  const dates = Array.isArray(chart?.dates) ? chart.dates : [];
  const rows = [];

  for (let i = 0; i < slice.length; i++) {
    const cell = slice[i];
    const res = computePanaPrediction({
      grid,
      cols,
      chartName,
      targetRow: cell.r + 1,
      targetCol: cell.c + 1,
      useLiveOpen: false
    });
    if (res.empty) continue;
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
  const slice = cells.slice(-safeDays);
  const dates = Array.isArray(chart?.dates) ? chart.dates : [];
  const rows = [];

  for (let i = 0; i < slice.length; i++) {
    if (isCancelled && isCancelled()) return null;
    const cell = slice[i];
    const res = computePanaPrediction({
      grid,
      cols,
      chartName,
      targetRow: cell.r + 1,
      targetCol: cell.c + 1,
      useLiveOpen: false
    });
    if (!res.empty) {
      rows.push(buildPanaRowRecord(cell, rows.length, res, dates));
    }
    if (onProgress && ((i + 1) % 6 === 0 || i === slice.length - 1)) {
      onProgress(i + 1, slice.length);
    }
    if ((i + 1) % 6 === 0 && i < slice.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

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
    condPass: 0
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
    acc.condPass += s.condPass || 0;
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
    jodiFamPct: pct(acc.jodiFamPass, acc.n)
  };
};

export const aggregatePanaSummaries = (summaries = []) => {
  const acc = {
    n: 0,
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
    singleDayFail: acc.n - acc.singleDayPass,
    singleDayPct: pct(acc.singleDayPass, acc.n),
    totalExactFail: acc.n - acc.totalExactPass,
    totalExactPct: pct(acc.totalExactPass, acc.n),
    totalWithCutPct: pct(acc.totalWithCutPass, acc.n)
  };
};
