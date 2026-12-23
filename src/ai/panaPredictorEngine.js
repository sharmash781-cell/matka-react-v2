// Pure ES module: Satta Matka 220-Pana & 35-Family Prediction Engine
// Supports:
//   - Canonical 220 Panas in exact Matka order (1 < 2 < 3 < 4 < 5 < 6 < 7 < 8 < 9 < 0)
//   - 120 SP + 90 DP + 10 TP = 22 Panas per Single (0..9)
//   - 35 Cut-Digit Pana Families
//   - Per-market tuned Pana Predictor profiles (plus dynamic custom chart profiles)
//   - Strictly causal multi-layer scoring: Single Ank Markov + Family Markov + Exact Pana Harmonics + Jodi/Bracket Coupling
//   - Outputs: Top 4 OTC Panas, Open Panas (6) + Singles (3), Close Panas (6) + Singles (3),
//              Top 6 Brackets (Jodis), Half Sangam A (6), Half Sangam B (6), Full Sangam (5)

import { normalizePanaCell } from '../utils/panaParser.js';

export const MATKA_DIGIT_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const RED_PAIR_CUT = { 0: 5, 1: 6, 2: 7, 3: 8, 4: 9, 5: 0, 6: 1, 7: 2, 8: 3, 9: 4 };

export const cutDigit = (d) => (d + 5) % 10;
export const matkaRank = (d) => (d === 0 ? 10 : d);

export const stripPanaSuffix = (name) =>
  (name || '')
    .trim()
    .toUpperCase()
    .replace(/\s*\(PANA\)$/i, '')
    .replace(/\s+(?:PANA|PANEL)$/i, '')
    .trim();

export const isRedJodi = (jodi) => {
  if (!jodi || typeof jodi !== 'string' || !/^\d{2}$/.test(jodi)) return false;
  const a = parseInt(jodi[0], 10);
  const b = parseInt(jodi[1], 10);
  return a === b || RED_PAIR_CUT[a] === b;
};

export const getDeadJodi = (jodi) => {
  if (!jodi || !/^\d{2}$/.test(jodi)) return '';
  return `${cutDigit(parseInt(jodi[0], 10))}${cutDigit(parseInt(jodi[1], 10))}`;
};

export const getReverseJodi = (jodi) => {
  if (!jodi || !/^\d{2}$/.test(jodi)) return '';
  return `${jodi[1]}${jodi[0]}`;
};

/**
 * Normalizes a 3-digit Pana string into canonical Matka order (1..9, 0).
 * Returns '' if invalid.
 */
export const normalizeMatkaPana = (raw) => {
  if (raw === null || raw === undefined) return '';
  const clean = String(raw).trim();
  if (!/^\d{3}$/.test(clean)) return '';
  const digits = [
    parseInt(clean[0], 10),
    parseInt(clean[1], 10),
    parseInt(clean[2], 10)
  ].sort((a, b) => matkaRank(a) - matkaRank(b));
  return `${digits[0]}${digits[1]}${digits[2]}`;
};

export const getPanaTotal = (pana) => {
  const norm = normalizeMatkaPana(pana);
  if (!norm) return null;
  return (parseInt(norm[0], 10) + parseInt(norm[1], 10) + parseInt(norm[2], 10)) % 10;
};

export const getPanaType = (pana) => {
  const norm = normalizeMatkaPana(pana);
  if (!norm) return '';
  const a = norm[0], b = norm[1], c = norm[2];
  if (a === b && b === c) return 'TP';
  if (a === b || b === c || a === c) return 'DP';
  return 'SP';
};

const comparePanaMatkaOrder = (a, b) => {
  for (let i = 0; i < 3; i++) {
    const ra = matkaRank(parseInt(a[i], 10));
    const rb = matkaRank(parseInt(b[i], 10));
    if (ra !== rb) return ra - rb;
  }
  return 0;
};

/**
 * Computes the complete cut-digit Pana Family sorted in canonical Matka order.
 * Example: '128' -> ['123', '128', '137', '178', '236', '268', '367', '678']
 */
export const getPanaFamily = (pana) => {
  const norm = normalizeMatkaPana(pana);
  if (!norm) return [];
  const d0 = parseInt(norm[0], 10);
  const d1 = parseInt(norm[1], 10);
  const d2 = parseInt(norm[2], 10);
  const opts = [
    [d0, cutDigit(d0)],
    [d1, cutDigit(d1)],
    [d2, cutDigit(d2)]
  ];
  const famSet = new Set();
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      for (let k = 0; k < 2; k++) {
        const sorted = [opts[0][i], opts[1][j], opts[2][k]].sort((x, y) => matkaRank(x) - matkaRank(y));
        famSet.add(`${sorted[0]}${sorted[1]}${sorted[2]}`);
      }
    }
  }
  return Array.from(famSet).sort(comparePanaMatkaOrder);
};

export const getPanaFamilyKey = (pana) => {
  const fam = getPanaFamily(pana);
  return fam.length > 0 ? fam[0] : '';
};

// Precompute canonical 220-Pana catalog & 35 cut families at module load
export const ALL_220_PANAS = [];
export const PANA_BY_SINGLE = Array.from({ length: 10 }, () => []);
export const PANA_META = {};
export const ALL_35_FAMILIES = {};

for (let i = 0; i < 10; i++) {
  for (let j = i; j < 10; j++) {
    for (let k = j; k < 10; k++) {
      const pana = `${MATKA_DIGIT_ORDER[i]}${MATKA_DIGIT_ORDER[j]}${MATKA_DIGIT_ORDER[k]}`;
      const total = getPanaTotal(pana);
      const type = getPanaType(pana);
      const family = getPanaFamily(pana);
      const familyKey = family[0];
      const digits = [MATKA_DIGIT_ORDER[i], MATKA_DIGIT_ORDER[j], MATKA_DIGIT_ORDER[k]];
      ALL_220_PANAS.push(pana);
      PANA_BY_SINGLE[total].push(pana);
      PANA_META[pana] = { pana, total, type, familyKey, family, digits };
      if (!ALL_35_FAMILIES[familyKey]) {
        ALL_35_FAMILIES[familyKey] = family;
      }
    }
  }
}

export const PANA_INDEX = {};
ALL_220_PANAS.forEach((p, idx) => {
  PANA_INDEX[p] = idx;
});

export const isValidPana = (raw) => {
  const norm = normalizeMatkaPana(raw);
  return Boolean(norm && PANA_META[norm]);
};

// Dedicated per-market Pana Predictor profiles (with clean dynamic fallback for custom charts)
export const PANA_MARKET_PROFILES = {
  'STAR TARA MORNING': {
    marketKey: 'STAR TARA MORNING',
    title: 'STAR TARA MORNING Pana Predictor',
    badge: 'Dedicated Morning Pana Engine',
    lookbackRows: 180,
    cycleGaps: [5, 10, 15, 20, 30],
    recencyDecay: 0.985,
    weights: { single: 1.05, family: 1.15, exact: 1.1, dow: 0.95, cycle: 1.1 }
  },
  'SRIDEVI': {
    marketKey: 'SRIDEVI',
    title: 'SRIDEVI Pana Predictor',
    badge: 'Dedicated Sridevi Pana Engine',
    lookbackRows: 220,
    cycleGaps: [4, 5, 8, 10, 15, 20, 30],
    recencyDecay: 0.986,
    weights: { single: 1.1, family: 1.2, exact: 1.18, dow: 1.0, cycle: 1.22 }
  },
  'TIME BAZAR': {
    marketKey: 'TIME BAZAR',
    title: 'TIME BAZAR Pana Predictor',
    badge: 'Dedicated Time Bazar Pana Engine',
    lookbackRows: 220,
    cycleGaps: [5, 10, 15, 20, 25],
    recencyDecay: 0.985,
    weights: { single: 1.12, family: 1.15, exact: 1.12, dow: 1.05, cycle: 1.18 }
  },
  'MILAN DAYY': {
    marketKey: 'MILAN DAYY',
    title: 'MILAN DAYY Pana Predictor',
    badge: 'Dedicated Milan Day Pana Engine',
    lookbackRows: 220,
    cycleGaps: [5, 7, 10, 14, 20],
    recencyDecay: 0.985,
    weights: { single: 1.08, family: 1.22, exact: 1.15, dow: 1.0, cycle: 1.15 }
  },
  'KALYAN': {
    marketKey: 'KALYAN',
    title: 'KALYAN Pana Predictor',
    badge: 'Dedicated Kalyan Pana Engine',
    lookbackRows: 260,
    cycleGaps: [4, 5, 8, 10, 12, 16, 20, 30],
    recencyDecay: 0.988,
    weights: { single: 1.15, family: 1.25, exact: 1.22, dow: 1.08, cycle: 1.25 }
  },
  'KALYAN NIGHT': {
    marketKey: 'KALYAN NIGHT',
    title: 'KALYAN NIGHT Pana Predictor',
    badge: 'Dedicated Kalyan Night Pana Engine',
    lookbackRows: 220,
    cycleGaps: [5, 10, 15, 20, 25],
    recencyDecay: 0.986,
    weights: { single: 1.1, family: 1.2, exact: 1.16, dow: 1.02, cycle: 1.2 }
  },
  'SRIDEVI NIGHT': {
    marketKey: 'SRIDEVI NIGHT',
    title: 'SRIDEVI NIGHT Pana Predictor',
    badge: 'Dedicated Sridevi Night Pana Engine',
    lookbackRows: 220,
    cycleGaps: [4, 5, 10, 15, 20],
    recencyDecay: 0.985,
    weights: { single: 1.08, family: 1.18, exact: 1.14, dow: 1.0, cycle: 1.18 }
  },
  'SITA NIGHT': {
    marketKey: 'SITA NIGHT',
    title: 'SITA NIGHT Pana Predictor',
    badge: 'Dedicated Sita Night Pana Engine',
    lookbackRows: 200,
    cycleGaps: [5, 10, 15, 20],
    recencyDecay: 0.984,
    weights: { single: 1.06, family: 1.15, exact: 1.12, dow: 0.96, cycle: 1.14 }
  },
  'MILAN NIGHTT': {
    marketKey: 'MILAN NIGHTT',
    title: 'MILAN NIGHTT Pana Predictor',
    badge: 'Dedicated Milan Night Pana Engine',
    lookbackRows: 220,
    cycleGaps: [5, 7, 10, 14, 20],
    recencyDecay: 0.985,
    weights: { single: 1.08, family: 1.2, exact: 1.15, dow: 1.0, cycle: 1.16 }
  },
  'MAIN BAZAR': {
    marketKey: 'MAIN BAZAR',
    title: 'MAIN BAZAR Pana Predictor',
    badge: 'Dedicated Main Bazar Pana Engine',
    lookbackRows: 240,
    cycleGaps: [5, 8, 10, 15, 20, 30],
    recencyDecay: 0.987,
    weights: { single: 1.14, family: 1.22, exact: 1.2, dow: 1.05, cycle: 1.22 }
  },
  'RAJADHANI NIGHT': {
    marketKey: 'RAJADHANI NIGHT',
    title: 'RAJADHANI NIGHT Pana Predictor',
    badge: 'Dedicated Rajadhani Night Pana Engine',
    lookbackRows: 220,
    cycleGaps: [5, 10, 15, 20, 25],
    recencyDecay: 0.986,
    weights: { single: 1.1, family: 1.2, exact: 1.16, dow: 1.02, cycle: 1.2 }
  }
};

export const getPanaMarketProfile = (chartName) => {
  const base = stripPanaSuffix(chartName) || 'CUSTOM';
  if (PANA_MARKET_PROFILES[base]) return PANA_MARKET_PROFILES[base];
  // Match common aliases (e.g., MILAN DAY -> MILAN DAYY, TIME BAZAAR -> TIME BAZAR)
  if (base.includes('RAJADHANI')) return { ...PANA_MARKET_PROFILES['RAJADHANI NIGHT'], title: `${base} Pana Predictor` };
  if (base.includes('STAR TARA')) return { ...PANA_MARKET_PROFILES['STAR TARA MORNING'], title: `${base} Pana Predictor` };
  if (base.includes('SITA NIGHT')) return { ...PANA_MARKET_PROFILES['SITA NIGHT'], title: `${base} Pana Predictor` };
  if (base.includes('SRIDEVI NIGHT')) return { ...PANA_MARKET_PROFILES['SRIDEVI NIGHT'], title: `${base} Pana Predictor` };
  if (base.includes('SRIDEVI')) return { ...PANA_MARKET_PROFILES['SRIDEVI'], title: `${base} Pana Predictor` };
  if (base === 'TIME BAZAAR') return { ...PANA_MARKET_PROFILES['TIME BAZAR'], title: `${base} Pana Predictor` };
  if (base.includes('MILAN DAY')) return { ...PANA_MARKET_PROFILES['MILAN DAYY'], title: `${base} Pana Predictor` };
  if (base.includes('MILAN NIGHT')) return { ...PANA_MARKET_PROFILES['MILAN NIGHTT'], title: `${base} Pana Predictor` };
  if (base === 'MAIN BAZAAR') return { ...PANA_MARKET_PROFILES['MAIN BAZAR'], title: `${base} Pana Predictor` };
  if (base.includes('KALYAN NIGHT')) return { ...PANA_MARKET_PROFILES['KALYAN NIGHT'], title: `${base} Pana Predictor` };
  if (base.includes('KALYAN')) return { ...PANA_MARKET_PROFILES['KALYAN'], title: `${base} Pana Predictor` };
  return {
    marketKey: base,
    title: `${base} Pana Predictor`,
    badge: `Dedicated ${base} Pana Engine`,
    lookbackRows: 220,
    cycleGaps: [5, 10, 15, 20],
    recencyDecay: 0.985,
    weights: { single: 1.1, family: 1.18, exact: 1.15, dow: 1.0, cycle: 1.18 }
  };
};

const normalizeProbs = (arr) => {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = Number.isFinite(arr[i]) && arr[i] > 0 ? arr[i] : 0;
    sum += v;
  }
  if (sum <= 0) {
    return arr.map(() => 1 / arr.length);
  }
  return arr.map((v) => (Number.isFinite(v) && v > 0 ? v / sum : 0));
};

const normalizeMap = (obj, keys) => {
  let sum = 0;
  for (let i = 0; i < keys.length; i++) {
    const v = obj[keys[i]];
    if (Number.isFinite(v) && v > 0) sum += v;
  }
  const out = {};
  if (sum <= 0) {
    const uniform = 1 / keys.length;
    for (let i = 0; i < keys.length; i++) out[keys[i]] = uniform;
    return out;
  }
  for (let i = 0; i < keys.length; i++) {
    const v = obj[keys[i]];
    out[keys[i]] = Number.isFinite(v) && v > 0 ? v / sum : 0;
  }
  return out;
};

const countSharedDigits = (p1, p2) => {
  if (!p1 || !p2) return 0;
  const counts = {};
  for (let i = 0; i < 3; i++) {
    counts[p1[i]] = (counts[p1[i]] || 0) + 1;
  }
  let shared = 0;
  for (let i = 0; i < 3; i++) {
    const ch = p2[i];
    if (counts[ch] > 0) {
      shared++;
      counts[ch]--;
    }
  }
  return shared;
};

const countCutOverlap = (p1, p2) => {
  if (!p1 || !p2) return 0;
  const s = new Set([p2[0], p2[1], p2[2]]);
  let hits = 0;
  for (let i = 0; i < 3; i++) {
    const c = String(cutDigit(parseInt(p1[i], 10)));
    if (s.has(c)) hits++;
  }
  return hits;
};

const safeParseCell = (cell) => {
  const norm = normalizePanaCell(cell);
  const rawVal = (norm.val || '').trim().toUpperCase();
  const isHol = rawVal === '**' || rawVal === '*' || rawVal === 'XX' || rawVal === 'X' || norm.openPana === '***';
  if (isHol) return null;

  const openPana = isValidPana(norm.openPana) ? normalizeMatkaPana(norm.openPana) : '';
  const closePana = isValidPana(norm.closePana) ? normalizeMatkaPana(norm.closePana) : '';

  let open = null;
  let close = null;
  let jodi = '';

  if (/^\d{2}$/.test(rawVal)) {
    open = parseInt(rawVal[0], 10);
    close = parseInt(rawVal[1], 10);
    jodi = rawVal;
  } else {
    if (openPana) open = getPanaTotal(openPana);
    else if (/^\d$/.test(rawVal)) open = parseInt(rawVal, 10);
    if (closePana) close = getPanaTotal(closePana);
    if (open !== null && close !== null) jodi = `${open}${close}`;
  }

  if (open === null && close === null && !openPana && !closePana) return null;

  return {
    openPana,
    closePana,
    openType: openPana ? PANA_META[openPana].type : '',
    closeType: closePana ? PANA_META[closePana].type : '',
    openFam: openPana ? PANA_META[openPana].familyKey : '',
    closeFam: closePana ? PANA_META[closePana].familyKey : '',
    open,
    close,
    jodi,
    total: open !== null && close !== null ? (open + close) % 10 : null
  };
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const computeTopReasonsList = (reasonMap) => {
  const entries = Object.entries(reasonMap || {});
  entries.sort((a, b) => b[1] - a[1]);
  return entries.slice(0, 4).map(([label, pts]) => ({
    label,
    pts: parseFloat(pts.toFixed(1))
  }));
};

const addReason = (store, key, label, pts) => {
  if (!pts || pts <= 0) return;
  if (!store[key]) store[key] = {};
  store[key][label] = (store[key][label] || 0) + pts;
};

/**
 * Main causal Pana Predictor entry point.
 */
export const computePanaPrediction = ({
  grid = [],
  cols = 7,
  targetRow = 1,
  targetCol = 1,
  chartName = 'PANA CHART',
  useLiveOpen = true
}) => {
  const tStart = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const profile = getPanaMarketProfile(chartName);
  const displayName = stripPanaSuffix(chartName) || 'PANA CHART';
  const safeCols = Math.max(1, Math.min(8, parseInt(cols, 10) || (grid[0]?.length || 7)));
  const totalRows = Array.isArray(grid) ? grid.length : 0;
  const targetRowIdx = Math.max(0, Math.min(Math.max(0, totalRows), (parseInt(targetRow, 10) || 1) - 1));
  const targetColIdx = Math.max(0, Math.min(safeCols - 1, (parseInt(targetCol, 10) || 1) - 1));
  const colHeaderDisplay = COL_HEADERS[targetColIdx] || `Col ${targetColIdx + 1}`;

  // Detect optional Live Open inside the exact target cell
  let detectedLiveOpen = null;
  if (grid[targetRowIdx] && grid[targetRowIdx][targetColIdx]) {
    const tCell = safeParseCell(grid[targetRowIdx][targetColIdx]);
    if (tCell && tCell.openPana && !tCell.closePana) {
      const meta = PANA_META[tCell.openPana];
      detectedLiveOpen = {
        openPana: tCell.openPana,
        openSingle: meta.total,
        openType: meta.type,
        openFamilyKey: meta.familyKey,
        openFamily: meta.family
      };
    }
  }
  const usedLiveOpen = Boolean(detectedLiveOpen && useLiveOpen);

  // Extract strictly historical cells BEFORE (targetRowIdx, targetColIdx)
  const history = [];
  const startRow = Math.max(0, targetRowIdx - profile.lookbackRows);
  let panaCellCount = 0;

  for (let r = startRow; r <= targetRowIdx; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const maxC = r === targetRowIdx ? targetColIdx : Math.min(safeCols, row.length);
    for (let c = 0; c < maxC; c++) {
      const parsed = safeParseCell(row[c]);
      if (!parsed) continue;
      if (parsed.openPana || parsed.closePana) panaCellCount++;
      history.push({ r, c, ...parsed });
    }
  }

  if (history.length === 0) {
    const tEnd = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    return {
      empty: true,
      profile,
      displayName,
      chartName,
      detectedLiveOpen,
      usedLiveOpen,
      cellCountScanned: 0,
      panaCellCount: 0,
      executionTime: (tEnd - tStart).toFixed(2),
      targetRowDisplay: targetRowIdx + 1,
      targetColDisplay: targetColIdx + 1,
      colHeaderDisplay,
      top4OTCPanas: [],
      topOpenPanas: [],
      topClosePanas: [],
      topOpenSingles: [],
      topCloseSingles: [],
      topBrackets: [],
      halfSangamA: [],
      halfSangamB: [],
      fullSangam: [],
      auditNotes: []
    };
  }

  const getCellAt = (r, c) => {
    if (r < 0 || c < 0 || c >= safeCols || !Array.isArray(grid[r])) return null;
    if (r > targetRowIdx || (r === targetRowIdx && c >= targetColIdx)) return null;
    return safeParseCell(grid[r][c]);
  };

  const famKeys = Object.keys(ALL_35_FAMILIES);
  const famCount = famKeys.length; // 35

  // --- Empirical accumulators ---
  const openSingleFreq = new Float64Array(10);
  const closeSingleFreq = new Float64Array(10);
  const openSingleDow = Array.from({ length: safeCols }, () => new Float64Array(10));
  const closeSingleDow = Array.from({ length: safeCols }, () => new Float64Array(10));
  const openSingleRecent = new Float64Array(10);
  const closeSingleRecent = new Float64Array(10);

  const ooTrans = Array.from({ length: 10 }, () => new Float64Array(10));
  const coTrans = Array.from({ length: 10 }, () => new Float64Array(10));
  const totOTrans = Array.from({ length: 10 }, () => new Float64Array(10));
  const ccTrans = Array.from({ length: 10 }, () => new Float64Array(10));
  const jointOC = Array.from({ length: 10 }, () => new Float64Array(10));
  const jointJodiFreq = new Float64Array(100);
  const jointJodiDow = Array.from({ length: safeCols }, () => new Float64Array(100));

  const openFamFreq = {};
  const closeFamFreq = {};
  const openFamDow = {};
  const closeFamDow = {};
  const openFamRecent = {};
  const closeFamRecent = {};
  const ooFamTrans = {};
  const coFamTrans = {};
  const ccFamTrans = {};
  const jointFamOC = {};

  famKeys.forEach((fk) => {
    openFamFreq[fk] = 0;
    closeFamFreq[fk] = 0;
    openFamDow[fk] = 0;
    closeFamDow[fk] = 0;
    openFamRecent[fk] = 0;
    closeFamRecent[fk] = 0;
  });

  const openPanaFreq = new Float64Array(220);
  const closePanaFreq = new Float64Array(220);
  const openPanaDow = new Float64Array(220);
  const closePanaDow = new Float64Array(220);
  const openPanaRecent = new Float64Array(220);
  const closePanaRecent = new Float64Array(220);
  const typeCounts = { SP: 0, DP: 0, TP: 0 };

  let totalJointOC = 0;
  let totalFamOC = 0;
  let totalOpenSingleW = 0;
  let totalCloseSingleW = 0;
  const nHist = history.length;

  for (let i = 0; i < nHist; i++) {
    const cur = history[i];
    const ageFromEnd = nHist - 1 - i;
    const w = Math.pow(profile.recencyDecay, ageFromEnd * 0.25);
    const isRecent28 = ageFromEnd < 28;
    const isRecent40 = ageFromEnd < 40;
    const isSameDow = cur.c === targetColIdx;

    if (cur.open !== null) {
      openSingleFreq[cur.open] += w;
      openSingleDow[cur.c][cur.open] += w;
      if (isRecent28) openSingleRecent[cur.open] += 1;
      totalOpenSingleW += w;
    }
    if (cur.close !== null) {
      closeSingleFreq[cur.close] += w;
      closeSingleDow[cur.c][cur.close] += w;
      if (isRecent28) closeSingleRecent[cur.close] += 1;
      totalCloseSingleW += w;
    }
    if (cur.open !== null && cur.close !== null) {
      jointOC[cur.open][cur.close] += w;
      totalJointOC += w;
      const jIdx = cur.open * 10 + cur.close;
      jointJodiFreq[jIdx] += w;
      jointJodiDow[cur.c][jIdx] += w;
    }

    if (cur.openFam) {
      openFamFreq[cur.openFam] += w;
      if (isSameDow) openFamDow[cur.openFam] += w;
      if (isRecent40) openFamRecent[cur.openFam] += 1;
    }
    if (cur.closeFam) {
      closeFamFreq[cur.closeFam] += w;
      if (isSameDow) closeFamDow[cur.closeFam] += w;
      if (isRecent40) closeFamRecent[cur.closeFam] += 1;
    }
    if (cur.openFam && cur.closeFam) {
      if (!jointFamOC[cur.openFam]) jointFamOC[cur.openFam] = {};
      jointFamOC[cur.openFam][cur.closeFam] = (jointFamOC[cur.openFam][cur.closeFam] || 0) + w;
      totalFamOC += w;
    }

    if (cur.openPana) {
      const idx = PANA_INDEX[cur.openPana];
      openPanaFreq[idx] += w;
      if (isSameDow) openPanaDow[idx] += w;
      if (isRecent40) openPanaRecent[idx] += 1;
      typeCounts[cur.openType]++;
    }
    if (cur.closePana) {
      const idx = PANA_INDEX[cur.closePana];
      closePanaFreq[idx] += w;
      if (isSameDow) closePanaDow[idx] += w;
      if (isRecent40) closePanaRecent[idx] += 1;
      typeCounts[cur.closeType]++;
    }

    if (i > 0) {
      const prev = history[i - 1];
      if (prev.open !== null && cur.open !== null) ooTrans[prev.open][cur.open] += w;
      if (prev.close !== null && cur.open !== null) coTrans[prev.close][cur.open] += w;
      if (prev.total !== null && cur.open !== null) totOTrans[prev.total][cur.open] += w;
      if (prev.close !== null && cur.close !== null) ccTrans[prev.close][cur.close] += w;

      if (prev.openFam && cur.openFam) {
        if (!ooFamTrans[prev.openFam]) ooFamTrans[prev.openFam] = {};
        ooFamTrans[prev.openFam][cur.openFam] = (ooFamTrans[prev.openFam][cur.openFam] || 0) + w;
      }
      if (prev.closeFam && cur.openFam) {
        if (!coFamTrans[prev.closeFam]) coFamTrans[prev.closeFam] = {};
        coFamTrans[prev.closeFam][cur.openFam] = (coFamTrans[prev.closeFam][cur.openFam] || 0) + w;
      }
      if (prev.closeFam && cur.closeFam) {
        if (!ccFamTrans[prev.closeFam]) ccFamTrans[prev.closeFam] = {};
        ccFamTrans[prev.closeFam][cur.closeFam] = (ccFamTrans[prev.closeFam][cur.closeFam] || 0) + w;
      }
    }
  }

  // Type prior calibrated to chart + standard Matka draw priors (~72% SP, 27% DP, 1% TP)
  const totalTyped = typeCounts.SP + typeCounts.DP + typeCounts.TP;
  const spShare = (typeCounts.SP + 72) / (totalTyped + 100);
  const dpShare = (typeCounts.DP + 27) / (totalTyped + 100);
  const tpShare = (typeCounts.TP + 1) / (totalTyped + 100);
  // Per-single-ank share (12 SP, 9 DP, 1 TP)
  const TYPE_PRIOR = {
    SP: spShare / 12,
    DP: dpShare / 9,
    TP: tpShare / 1
  };

  // --- Empirical Single-Pair Coupling Matrix ---
  const baseCloseP = Array.from({ length: 10 }, (_, c) => (closeSingleFreq[c] + 1) / (totalCloseSingleW + 10));
  const pairCoupling = Array.from({ length: 10 }, () => new Float64Array(10));
  for (let o = 0; o < 10; o++) {
    let rowSum = 0;
    for (let c = 0; c < 10; c++) rowSum += jointOC[o][c];
    for (let c = 0; c < 10; c++) {
      const condP = (jointOC[o][c] + 0.8) / (rowSum + 8);
      pairCoupling[o][c] = clamp(condP / baseCloseP[c], 0.58, 1.82);
    }
  }

  // --- Empirical Family Coupling Matrix ---
  const baseCloseFamP = {};
  famKeys.forEach((fk) => {
    baseCloseFamP[fk] = (closeFamFreq[fk] + 0.5) / (totalFamOC + famCount * 0.5);
  });
  const getFamCoupling = (oFam, cFam) => {
    if (!oFam || !cFam) return 1.0;
    const row = jointFamOC[oFam] || {};
    let rowSum = 0;
    for (let k = 0; k < famKeys.length; k++) rowSum += row[famKeys[k]] || 0;
    const condP = ((row[cFam] || 0) + 0.35) / (rowSum + famCount * 0.35);
    return clamp(condP / baseCloseFamP[cFam], 0.7, 1.65);
  };

  // --- LAYER 1: Single Ank Scoring (Open & Close) ---
  const lastCell = history[nHist - 1];
  const openSingleRaw = new Float64Array(10).fill(1.0);
  const closeSingleRaw = new Float64Array(10).fill(1.0);
  const openSingleReasons = Array.from({ length: 10 }, () => ({}));
  const closeSingleReasons = Array.from({ length: 10 }, () => ({}));
  const auditNotes = [];

  // Markov transitions from last historical cell
  const addTransScore = (transRow, targetArr, reasonArr, label, mult) => {
    let s = 0;
    for (let d = 0; d < 10; d++) s += transRow[d];
    if (s <= 0) return;
    for (let d = 0; d < 10; d++) {
      const p = (transRow[d] + 0.6) / (s + 6);
      const lift = (p / 0.1 - 1) * mult;
      targetArr[d] += Math.max(0, lift * 0.55);
      if (lift > 0.12) addReason(reasonArr, d, label, lift * 10);
    }
  };

  if (lastCell.open !== null) {
    addTransScore(ooTrans[lastCell.open], openSingleRaw, openSingleReasons, `Prev Open ${lastCell.open} Markov`, 1.35 * profile.weights.single);
  }
  if (lastCell.close !== null) {
    addTransScore(coTrans[lastCell.close], openSingleRaw, openSingleReasons, `Prev Close ${lastCell.close} → Open`, 1.2 * profile.weights.single);
    addTransScore(ccTrans[lastCell.close], closeSingleRaw, closeSingleReasons, `Prev Close ${lastCell.close} Markov`, 1.35 * profile.weights.single);
  }
  if (lastCell.total !== null) {
    addTransScore(totOTrans[lastCell.total], openSingleRaw, openSingleReasons, `Prev Total ${lastCell.total} → Open`, 1.1 * profile.weights.single);
  }

  // Day-of-Week & Recent 28-cell Momentum
  let dowOSum = 0, dowCSum = 0, recOSum = 0, recCSum = 0;
  for (let d = 0; d < 10; d++) {
    dowOSum += openSingleDow[targetColIdx][d];
    dowCSum += closeSingleDow[targetColIdx][d];
    recOSum += openSingleRecent[d];
    recCSum += closeSingleRecent[d];
  }
  for (let d = 0; d < 10; d++) {
    if (dowOSum > 0) {
      const p = (openSingleDow[targetColIdx][d] + 0.5) / (dowOSum + 5);
      openSingleRaw[d] += p * 2.2 * profile.weights.dow;
    }
    if (dowCSum > 0) {
      const p = (closeSingleDow[targetColIdx][d] + 0.5) / (dowCSum + 5);
      closeSingleRaw[d] += p * 2.2 * profile.weights.dow;
    }
    if (recOSum > 0) openSingleRaw[d] += (openSingleRecent[d] / recOSum) * 1.4;
    if (recCSum > 0) closeSingleRaw[d] += (closeSingleRecent[d] / recCSum) * 1.4;
  }

  // Vertical column step progression (R-1 vs R-2)
  const v1 = getCellAt(targetRowIdx - 1, targetColIdx);
  const v2 = getCellAt(targetRowIdx - 2, targetColIdx);
  if (v1 && v2 && v1.open !== null && v2.open !== null) {
    const dO = (v1.open - v2.open + 10) % 10;
    const pO = (v1.open + dO) % 10;
    openSingleRaw[pO] += 0.72 * profile.weights.cycle;
    openSingleRaw[cutDigit(pO)] += 0.42 * profile.weights.cycle;
    addReason(openSingleReasons, pO, `Col step ${v2.open}→${v1.open} (Δ+${dO})`, 7.2);
    auditNotes.push(`Vertical Open Step: ${colHeaderDisplay} ${v2.open}→${v1.open} projects ${pO} / cut ${cutDigit(pO)}`);
  }
  if (v1 && v2 && v1.close !== null && v2.close !== null) {
    const dC = (v1.close - v2.close + 10) % 10;
    const pC = (v1.close + dC) % 10;
    closeSingleRaw[pC] += 0.72 * profile.weights.cycle;
    closeSingleRaw[cutDigit(pC)] += 0.42 * profile.weights.cycle;
    addReason(closeSingleReasons, pC, `Col step ${v2.close}→${v1.close} (Δ+${dC})`, 7.2);
  }

  // Same-week horizontal step progression
  const h1 = getCellAt(targetRowIdx, targetColIdx - 1);
  const h2 = getCellAt(targetRowIdx, targetColIdx - 2);
  if (h1 && h2 && h1.open !== null && h2.open !== null) {
    const dO = (h1.open - h2.open + 10) % 10;
    const pO = (h1.open + dO) % 10;
    openSingleRaw[pO] += 0.52 * profile.weights.single;
    openSingleRaw[cutDigit(pO)] += 0.28 * profile.weights.single;
    addReason(openSingleReasons, pO, `Week row step ${h2.open}→${h1.open}`, 5.2);
  }
  if (h1 && h2 && h1.close !== null && h2.close !== null) {
    const dC = (h1.close - h2.close + 10) % 10;
    const pC = (h1.close + dC) % 10;
    closeSingleRaw[pC] += 0.52 * profile.weights.single;
    closeSingleRaw[cutDigit(pC)] += 0.28 * profile.weights.single;
    addReason(closeSingleReasons, pC, `Week row step ${h2.close}→${h1.close}`, 5.2);
  }

  // Periodic cycle echoes for singles
  profile.cycleGaps.forEach((gap) => {
    const pc = getCellAt(targetRowIdx - gap, targetColIdx);
    if (!pc) return;
    const gw = (gap <= 10 ? 0.55 : 0.36) * profile.weights.cycle;
    if (pc.open !== null) {
      openSingleRaw[pc.open] += gw;
      openSingleRaw[cutDigit(pc.open)] += gw * 0.55;
      addReason(openSingleReasons, pc.open, `${gap}-wk cycle Open echo`, gw * 10);
    }
    if (pc.close !== null) {
      closeSingleRaw[pc.close] += gw;
      closeSingleRaw[cutDigit(pc.close)] += gw * 0.55;
      addReason(closeSingleReasons, pc.close, `${gap}-wk cycle Close echo`, gw * 10);
    }
  });

  // Live Open Lock sharpening for Close Singles
  let openSingleProb = normalizeProbs(Array.from(openSingleRaw));
  if (usedLiveOpen && detectedLiveOpen) {
    const lockedO = detectedLiveOpen.openSingle;
    openSingleProb = Array.from({ length: 10 }, (_, d) => (d === lockedO ? 1.0 : 0.0));
    for (let c = 0; c < 10; c++) {
      closeSingleRaw[c] *= Math.pow(pairCoupling[lockedO][c], 1.15);
      if (pairCoupling[lockedO][c] > 1.1) {
        addReason(closeSingleReasons, c, `Live Open ${lockedO}→Close ${c} lift ×${pairCoupling[lockedO][c].toFixed(2)}`, (pairCoupling[lockedO][c] - 1) * 20);
      }
    }
    auditNotes.push(`Live Open Lock ACTIVE: ${detectedLiveOpen.openPana} (Single ${lockedO}, ${detectedLiveOpen.openType})`);
  }
  const closeSingleProb = normalizeProbs(Array.from(closeSingleRaw));

  // --- LAYER 2: 35 Pana-Family Scoring ---
  const openFamRaw = {};
  const closeFamRaw = {};
  const openFamReasons = {};
  const closeFamReasons = {};
  famKeys.forEach((fk) => {
    openFamRaw[fk] = 1.0;
    closeFamRaw[fk] = 1.0;
  });

  // Family Markov transitions
  const addFamTrans = (rowMap, targetObj, reasonObj, label, mult) => {
    if (!rowMap) return;
    let s = 0;
    for (let i = 0; i < famCount; i++) s += rowMap[famKeys[i]] || 0;
    if (s <= 0) return;
    for (let i = 0; i < famCount; i++) {
      const fk = famKeys[i];
      const p = ((rowMap[fk] || 0) + 0.35) / (s + famCount * 0.35);
      const lift = Math.max(0, p * famCount - 1);
      if (lift > 0) {
        targetObj[fk] += lift * 0.32 * mult;
        if (lift > 0.35) addReason(reasonObj, fk, label, lift * 3.5);
      }
    }
  };

  if (lastCell.openFam) addFamTrans(ooFamTrans[lastCell.openFam], openFamRaw, openFamReasons, `Family Markov (${lastCell.openFam}→O)`, profile.weights.family);
  if (lastCell.closeFam) {
    addFamTrans(coFamTrans[lastCell.closeFam], openFamRaw, openFamReasons, `Family Cross (${lastCell.closeFam}→O)`, profile.weights.family * 0.9);
    addFamTrans(ccFamTrans[lastCell.closeFam], closeFamRaw, closeFamReasons, `Family Markov (${lastCell.closeFam}→C)`, profile.weights.family);
  }

  // Day-of-week & hot 40-cell family momentum
  let fDowOS = 0, fDowCS = 0, fRecOS = 0, fRecCS = 0;
  famKeys.forEach((fk) => {
    fDowOS += openFamDow[fk];
    fDowCS += closeFamDow[fk];
    fRecOS += openFamRecent[fk];
    fRecCS += closeFamRecent[fk];
  });
  famKeys.forEach((fk) => {
    if (fDowOS > 0) openFamRaw[fk] += ((openFamDow[fk] + 0.25) / (fDowOS + famCount * 0.25)) * famCount * 0.45 * profile.weights.dow;
    if (fDowCS > 0) closeFamRaw[fk] += ((closeFamDow[fk] + 0.25) / (fDowCS + famCount * 0.25)) * famCount * 0.45 * profile.weights.dow;
    if (fRecOS > 0) openFamRaw[fk] += (openFamRecent[fk] / fRecOS) * famCount * 0.35;
    if (fRecCS > 0) closeFamRaw[fk] += (closeFamRecent[fk] / fRecCS) * famCount * 0.35;
  });

  // Periodic same-column + cross-column family echoes
  const echoGaps = Array.from(new Set([1, 2, 3, 4, ...profile.cycleGaps])).sort((a, b) => a - b);
  echoGaps.forEach((gap) => {
    const center = getCellAt(targetRowIdx - gap, targetColIdx);
    const left = getCellAt(targetRowIdx - gap, targetColIdx - 1);
    const right = getCellAt(targetRowIdx - gap, targetColIdx + 1);
    const wCenter = (gap <= 4 ? 0.85 : gap <= 10 ? 0.65 : 0.45) * profile.weights.cycle;
    const wDiag = wCenter * 0.45;

    if (center) {
      if (center.openFam) {
        openFamRaw[center.openFam] += wCenter;
        closeFamRaw[center.openFam] += wCenter * 0.35;
        addReason(openFamReasons, center.openFam, `${gap}-wk col family (${center.openPana})`, wCenter * 10);
      }
      if (center.closeFam) {
        closeFamRaw[center.closeFam] += wCenter;
        openFamRaw[center.closeFam] += wCenter * 0.35;
        addReason(closeFamReasons, center.closeFam, `${gap}-wk col family (${center.closePana})`, wCenter * 10);
      }
    }
    [left, right].forEach((diag) => {
      if (!diag) return;
      if (diag.openFam) openFamRaw[diag.openFam] += wDiag;
      if (diag.closeFam) closeFamRaw[diag.closeFam] += wDiag;
    });
  });

  // Same-week adjacent carry-over (prev 1-2 days)
  [h1, h2].forEach((adj, idx) => {
    if (!adj) return;
    const aw = (idx === 0 ? 0.68 : 0.42) * profile.weights.family;
    if (adj.openFam) {
      openFamRaw[adj.openFam] += aw;
      closeFamRaw[adj.openFam] += aw * 0.35;
      addReason(openFamReasons, adj.openFam, `Same-wk -${idx + 1}d family (${adj.openPana})`, aw * 8);
    }
    if (adj.closeFam) {
      closeFamRaw[adj.closeFam] += aw;
      openFamRaw[adj.closeFam] += aw * 0.35;
      addReason(closeFamReasons, adj.closeFam, `Same-wk -${idx + 1}d family (${adj.closePana})`, aw * 8);
    }
  });

  // Live unbroken column family streaks (2+ consecutive recent weeks)
  const checkFamilyStreak = (sideKey, targetObj, reasonObj, label) => {
    const first = getCellAt(targetRowIdx - 1, targetColIdx);
    const fk = first?.[sideKey];
    if (!fk) return;
    let streak = 1;
    for (let r = targetRowIdx - 2; r >= Math.max(0, targetRowIdx - 6); r--) {
      const c = getCellAt(r, targetColIdx);
      if (c?.[sideKey] === fk) streak++;
      else break;
    }
    if (streak >= 2) {
      const bonus = (0.55 + streak * 0.25) * profile.weights.family;
      targetObj[fk] += bonus;
      addReason(reasonObj, fk, `${streak}x Live ${label} family streak`, bonus * 10);
      auditNotes.push(`Live ${streak}-week ${label} Family Streak detected: ${fk}`);
    }
  };
  checkFamilyStreak('openFam', openFamRaw, openFamReasons, 'Open');
  checkFamilyStreak('closeFam', closeFamRaw, closeFamReasons, 'Close');

  // If live Open is locked, boost Close families coupled with Open's family
  if (usedLiveOpen && detectedLiveOpen) {
    famKeys.forEach((cfk) => {
      closeFamRaw[cfk] *= getFamCoupling(detectedLiveOpen.openFamilyKey, cfk);
    });
  }

  const openFamProb = normalizeMap(openFamRaw, famKeys);
  const closeFamProb = normalizeMap(closeFamRaw, famKeys);

  // --- LAYER 3: Exact 220-Pana Scoring ---
  const openPanaRaw = new Float64Array(220);
  const closePanaRaw = new Float64Array(220);
  const openPanaReasons = {};
  const closePanaReasons = {};

  // Anchor Panas for 2-digit overlap & cut-shift harmonics
  const anchorOpenPanas = [];
  const anchorClosePanas = [];
  if (lastCell.openPana) anchorOpenPanas.push({ pana: lastCell.openPana, label: `Last Open ${lastCell.openPana}`, w: 1.0 });
  if (lastCell.closePana) anchorClosePanas.push({ pana: lastCell.closePana, label: `Last Close ${lastCell.closePana}`, w: 1.0 });
  if (v1?.openPana) anchorOpenPanas.push({ pana: v1.openPana, label: `Prev wk ${v1.openPana}`, w: 0.9 });
  if (v1?.closePana) anchorClosePanas.push({ pana: v1.closePana, label: `Prev wk ${v1.closePana}`, w: 0.9 });

  let totOpenPFreq = 0, totClosePFreq = 0, totOpenPDow = 0, totClosePDow = 0, totOpenPRec = 0, totClosePRec = 0;
  for (let idx = 0; idx < 220; idx++) {
    totOpenPFreq += openPanaFreq[idx];
    totClosePFreq += closePanaFreq[idx];
    totOpenPDow += openPanaDow[idx];
    totClosePDow += closePanaDow[idx];
    totOpenPRec += openPanaRecent[idx];
    totClosePRec += closePanaRecent[idx];
  }

  for (let idx = 0; idx < 220; idx++) {
    const pana = ALL_220_PANAS[idx];
    const meta = PANA_META[pana];
    const basePrior = TYPE_PRIOR[meta.type];

    // Backbone probability from Single Ank + Pana Family
    const openBackbone = openSingleProb[meta.total] * Math.pow(openFamProb[meta.familyKey] * famCount, 0.72);
    const closeBackbone = closeSingleProb[meta.total] * Math.pow(closeFamProb[meta.familyKey] * famCount, 0.72);

    let oMult = 1.0;
    let cMult = 1.0;

    // Historical exact frequency & Day-of-Week affinity
    const oFreqLift = totOpenPFreq > 0 ? ((openPanaFreq[idx] + 0.15) / (totOpenPFreq + 33)) * 220 : 1;
    const cFreqLift = totClosePFreq > 0 ? ((closePanaFreq[idx] + 0.15) / (totClosePFreq + 33)) * 220 : 1;
    oMult += (oFreqLift - 1) * 0.16 * profile.weights.exact;
    cMult += (cFreqLift - 1) * 0.16 * profile.weights.exact;

    if (totOpenPDow > 0 && openPanaDow[idx] > 0) {
      const lift = (openPanaDow[idx] / totOpenPDow) * 220;
      oMult += Math.min(0.65, lift * 0.12) * profile.weights.dow;
      if (lift > 2.2) addReason(openPanaReasons, pana, `${colHeaderDisplay} DoW Pana hit`, lift * 2.5);
    }
    if (totClosePDow > 0 && closePanaDow[idx] > 0) {
      const lift = (closePanaDow[idx] / totClosePDow) * 220;
      cMult += Math.min(0.65, lift * 0.12) * profile.weights.dow;
      if (lift > 2.2) addReason(closePanaReasons, pana, `${colHeaderDisplay} DoW Pana hit`, lift * 2.5);
    }

    // Hot 40-cell momentum
    if (totOpenPRec > 0 && openPanaRecent[idx] > 0) {
      const hb = Math.min(0.5, openPanaRecent[idx] * 0.22);
      oMult += hb;
      addReason(openPanaReasons, pana, `Hot ${openPanaRecent[idx]}x recent Open`, hb * 15);
    }
    if (totClosePRec > 0 && closePanaRecent[idx] > 0) {
      const hb = Math.min(0.5, closePanaRecent[idx] * 0.22);
      cMult += hb;
      addReason(closePanaReasons, pana, `Hot ${closePanaRecent[idx]}x recent Close`, hb * 15);
    }

    // 2-digit overlap & cut-shift harmonics vs recent anchor Panas
    for (let a = 0; a < anchorOpenPanas.length; a++) {
      const anc = anchorOpenPanas[a];
      const sh = countSharedDigits(pana, anc.pana);
      const co = countCutOverlap(pana, anc.pana);
      if (sh >= 2) {
        const b = (sh === 3 ? 0.36 : 0.18) * anc.w * profile.weights.exact;
        oMult += b;
        addReason(openPanaReasons, pana, `${sh}-digit overlap w/ ${anc.label}`, b * 14);
      }
      if (co >= 2) {
        oMult += 0.14 * anc.w;
      }
    }
    for (let a = 0; a < anchorClosePanas.length; a++) {
      const anc = anchorClosePanas[a];
      const sh = countSharedDigits(pana, anc.pana);
      const co = countCutOverlap(pana, anc.pana);
      if (sh >= 2) {
        const b = (sh === 3 ? 0.36 : 0.18) * anc.w * profile.weights.exact;
        cMult += b;
        addReason(closePanaReasons, pana, `${sh}-digit overlap w/ ${anc.label}`, b * 14);
      }
      if (co >= 2) {
        cMult += 0.14 * anc.w;
      }
    }

    // Flip echo: previous cell's Close Pana appearing as next Open (or vice versa)
    if (lastCell.closePana && lastCell.closePana === pana) {
      oMult += 0.28 * profile.weights.exact;
      addReason(openPanaReasons, pana, `Flip echo from prev Close ${lastCell.closePana}`, 4.2);
    }
    if (lastCell.openPana && lastCell.openPana === pana) {
      cMult += 0.28 * profile.weights.exact;
      addReason(closePanaReasons, pana, `Flip echo from prev Open ${lastCell.openPana}`, 4.2);
    }

    openPanaRaw[idx] = Math.max(1e-6, basePrior * openBackbone * Math.max(0.25, oMult));
    closePanaRaw[idx] = Math.max(1e-6, basePrior * closeBackbone * Math.max(0.25, cMult));
  }

  // Exact periodic Pana repeat boosts (direct & cross-side)
  echoGaps.forEach((gap) => {
    const center = getCellAt(targetRowIdx - gap, targetColIdx);
    const left = getCellAt(targetRowIdx - gap, targetColIdx - 1);
    const right = getCellAt(targetRowIdx - gap, targetColIdx + 1);
    const wExact = (gap <= 5 ? 0.55 : gap <= 12 ? 0.42 : 0.3) * profile.weights.cycle;

    if (center) {
      if (center.openPana) {
        const idx = PANA_INDEX[center.openPana];
        openPanaRaw[idx] *= 1 + wExact;
        closePanaRaw[idx] *= 1 + wExact * 0.3;
        addReason(openPanaReasons, center.openPana, `${gap}-wk exact Open repeat`, wExact * 18);
      }
      if (center.closePana) {
        const idx = PANA_INDEX[center.closePana];
        closePanaRaw[idx] *= 1 + wExact;
        openPanaRaw[idx] *= 1 + wExact * 0.3;
        addReason(closePanaReasons, center.closePana, `${gap}-wk exact Close repeat`, wExact * 18);
      }
    }
    [left, right].forEach((diag) => {
      if (!diag) return;
      if (diag.openPana) openPanaRaw[PANA_INDEX[diag.openPana]] *= 1 + wExact * 0.35;
      if (diag.closePana) closePanaRaw[PANA_INDEX[diag.closePana]] *= 1 + wExact * 0.35;
    });
  });

  // Apply Live Open Lock onto exact Open Panas
  let openPanaProbs;
  if (usedLiveOpen && detectedLiveOpen) {
    openPanaProbs = new Float64Array(220);
    openPanaProbs[PANA_INDEX[detectedLiveOpen.openPana]] = 1.0;
    addReason(openPanaReasons, detectedLiveOpen.openPana, `LIVE OPEN LOCKED (${detectedLiveOpen.openPana})`, 100);
  } else {
    openPanaProbs = normalizeProbs(Array.from(openPanaRaw));
  }
  const closePanaProbs = normalizeProbs(Array.from(closePanaRaw));

  // Merge reason traces from Single Ank + Family into top Panas
  const collectCombinedReasons = (pana, side) => {
    const meta = PANA_META[pana];
    const combined = {};
    const pStore = side === 'open' ? openPanaReasons[pana] : closePanaReasons[pana];
    const fStore = side === 'open' ? openFamReasons[meta.familyKey] : closeFamReasons[meta.familyKey];
    const sStore = side === 'open' ? openSingleReasons[meta.total] : closeSingleReasons[meta.total];
    if (pStore) Object.entries(pStore).forEach(([k, v]) => { combined[k] = (combined[k] || 0) + v; });
    if (fStore) Object.entries(fStore).forEach(([k, v]) => { combined[`Fam ${meta.familyKey}: ${k}`] = (combined[`Fam ${meta.familyKey}: ${k}`] || 0) + v * 0.6; });
    if (sStore) Object.entries(sStore).forEach(([k, v]) => { combined[`Single ${meta.total}: ${k}`] = (combined[`Single ${meta.total}: ${k}`] || 0) + v * 0.45; });
    return computeTopReasonsList(combined);
  };

  // --- Rank Open & Close Panas ---
  const rankedOpenIndices = Array.from({ length: 220 }, (_, i) => i).sort((a, b) => openPanaProbs[b] - openPanaProbs[a]);
  const rankedCloseIndices = Array.from({ length: 220 }, (_, i) => i).sort((a, b) => closePanaProbs[b] - closePanaProbs[a]);
  const topOpenMaxP = Math.max(openPanaProbs[rankedOpenIndices[0]] || 1e-6, 1e-6);
  const topCloseMaxP = Math.max(closePanaProbs[rankedCloseIndices[0]] || 1e-6, 1e-6);

  const openRankMap = {};
  const closeRankMap = {};
  rankedOpenIndices.forEach((idx, r) => { openRankMap[idx] = r; });
  rankedCloseIndices.forEach((idx, r) => { closeRankMap[idx] = r; });

  const formatPanaRow = (idx, side) => {
    const pana = ALL_220_PANAS[idx];
    const meta = PANA_META[pana];
    const p = side === 'open' ? openPanaProbs[idx] : closePanaProbs[idx];
    const maxP = side === 'open' ? topOpenMaxP : topCloseMaxP;
    const matchPct = Math.round(clamp((p / maxP) * 98, 12, 98));
    return {
      pana,
      total: meta.total,
      type: meta.type,
      familyKey: meta.familyKey,
      family: meta.family,
      prob: parseFloat((p * 100).toFixed(2)),
      rawProb: p,
      matchPct,
      reasons: collectCombinedReasons(pana, side)
    };
  };

  const topOpenPanas = rankedOpenIndices.slice(0, 6).map((idx) => formatPanaRow(idx, 'open'));
  const topClosePanas = rankedCloseIndices.slice(0, 6).map((idx) => formatPanaRow(idx, 'close'));

  // --- Best Pana lookup per Single (for Brackets & Singles cards) ---
  const bestOpenPanaBySingle = Array(10).fill('');
  const bestClosePanaBySingle = Array(10).fill('');
  for (let d = 0; d < 10; d++) {
    const bestO = PANA_BY_SINGLE[d].reduce((best, p) =>
      openPanaProbs[PANA_INDEX[p]] > openPanaProbs[PANA_INDEX[best]] ? p : best, PANA_BY_SINGLE[d][0]);
    const bestC = PANA_BY_SINGLE[d].reduce((best, p) =>
      closePanaProbs[PANA_INDEX[p]] > closePanaProbs[PANA_INDEX[best]] ? p : best, PANA_BY_SINGLE[d][0]);
    bestOpenPanaBySingle[d] = bestO;
    bestClosePanaBySingle[d] = bestC;
  }

  // --- Top 3 Open Singles & Top 3 Close Singles ---
  const topOpenSingles = Array.from({ length: 10 }, (_, digit) => digit)
    .sort((a, b) => openSingleProb[b] - openSingleProb[a])
    .slice(0, 3)
    .map((digit) => ({
      digit,
      prob: parseFloat((openSingleProb[digit] * 100).toFixed(1)),
      bestPanas: [...PANA_BY_SINGLE[digit]]
        .sort((a, b) => openPanaProbs[PANA_INDEX[b]] - openPanaProbs[PANA_INDEX[a]])
        .slice(0, 3)
    }));

  const topCloseSingles = Array.from({ length: 10 }, (_, digit) => digit)
    .sort((a, b) => closeSingleProb[b] - closeSingleProb[a])
    .slice(0, 3)
    .map((digit) => ({
      digit,
      prob: parseFloat((closeSingleProb[digit] * 100).toFixed(1)),
      bestPanas: [...PANA_BY_SINGLE[digit]]
        .sort((a, b) => closePanaProbs[PANA_INDEX[b]] - closePanaProbs[PANA_INDEX[a]])
        .slice(0, 3)
    }));

  // --- 1. TOP 4 OTC PANAS (Open OR Close) ---
  const otcCandidates = [];
  for (let idx = 0; idx < 220; idx++) {
    // When Live Open is locked, OTC ranks top playable Close Panas (plus keeps locked Open excluded from clutter)
    const pO = usedLiveOpen ? 0 : openPanaProbs[idx];
    const pC = closePanaProbs[idx];
    const otcProb = pO + pC - pO * pC;
    const oRankBonus = Math.max(0, 1 - openRankMap[idx] / 40);
    const cRankBonus = Math.max(0, 1 - closeRankMap[idx] / 40);
    const dualSynergy = usedLiveOpen ? 1 : (1 + 0.14 * Math.min(oRankBonus, cRankBonus));
    const otcScore = otcProb * dualSynergy;

    let side = 'BOTH';
    if (usedLiveOpen || pC > pO * 1.28) side = 'CLOSE';
    else if (pO > pC * 1.28) side = 'OPEN';

    otcCandidates.push({ idx, pO, pC, otcProb, otcScore, side });
  }
  otcCandidates.sort((a, b) => b.otcScore - a.otcScore);
  const topOtcMax = Math.max(otcCandidates[0]?.otcScore || 1e-6, 1e-6);

  const top4OTCPanas = otcCandidates.slice(0, 4).map((item) => {
    const pana = ALL_220_PANAS[item.idx];
    const meta = PANA_META[pana];
    const mergedReasons = {};
    collectCombinedReasons(pana, 'open').forEach((r) => {
      if (!usedLiveOpen) mergedReasons[`O • ${r.label}`] = r.pts * (item.pO / Math.max(item.pO + item.pC, 1e-6));
    });
    collectCombinedReasons(pana, 'close').forEach((r) => {
      mergedReasons[`C • ${r.label}`] = r.pts * (item.pC / Math.max(item.pO + item.pC, 1e-6));
    });
    return {
      pana,
      total: meta.total,
      type: meta.type,
      familyKey: meta.familyKey,
      family: meta.family,
      openProb: parseFloat((item.pO * 100).toFixed(2)),
      closeProb: parseFloat((item.pC * 100).toFixed(2)),
      otcProb: parseFloat((item.otcProb * 100).toFixed(2)),
      side: item.side,
      matchPct: Math.round(clamp((item.otcScore / topOtcMax) * 98, 25, 98)),
      reasons: computeTopReasonsList(mergedReasons)
    };
  });

  // --- 4. TOP 6 BRACKETS (Jodis 00..99) ---
  const bracketRaw = new Float64Array(100);
  let totJodiFreq = 0, totJodiDow = 0;
  for (let i = 0; i < 100; i++) {
    totJodiFreq += jointJodiFreq[i];
    totJodiDow += jointJodiDow[targetColIdx][i];
  }

  for (let o = 0; o < 10; o++) {
    for (let c = 0; c < 10; c++) {
      const idx = o * 10 + c;
      let sc = openSingleProb[o] * closeSingleProb[c] * pairCoupling[o][c];
      if (totJodiFreq > 0) {
        const jLift = ((jointJodiFreq[idx] + 0.3) / (totJodiFreq + 30)) * 100;
        sc *= 0.8 + 0.2 * clamp(jLift, 0.5, 2.2);
      }
      if (totJodiDow > 0 && jointJodiDow[targetColIdx][idx] > 0) {
        const dLift = (jointJodiDow[targetColIdx][idx] / totJodiDow) * 100;
        sc *= 1 + Math.min(0.28, dLift * 0.06);
      }
      bracketRaw[idx] = sc;
    }
  }

  // Periodic exact Bracket/Jodi & dead-family echoes
  profile.cycleGaps.forEach((gap) => {
    const pc = getCellAt(targetRowIdx - gap, targetColIdx);
    if (!pc || !pc.jodi) return;
    const o = parseInt(pc.jodi[0], 10);
    const c = parseInt(pc.jodi[1], 10);
    if (usedLiveOpen && detectedLiveOpen && o !== detectedLiveOpen.openSingle) return;
    const bw = gap <= 10 ? 0.22 : 0.14;
    bracketRaw[o * 10 + c] *= 1 + bw;
    bracketRaw[cutDigit(o) * 10 + c] *= 1 + bw * 0.45;
    bracketRaw[o * 10 + cutDigit(c)] *= 1 + bw * 0.45;
    bracketRaw[cutDigit(o) * 10 + cutDigit(c)] *= 1 + bw * 0.35;
  });

  const bracketProbs = normalizeProbs(Array.from(bracketRaw));
  const rankedBrackets = Array.from({ length: 100 }, (_, i) => i).sort((a, b) => bracketProbs[b] - bracketProbs[a]);
  const topBracketMax = Math.max(bracketProbs[rankedBrackets[0]] || 1e-6, 1e-6);

  const topBrackets = rankedBrackets.slice(0, 6).map((jIdx) => {
    const o = Math.floor(jIdx / 10);
    const c = jIdx % 10;
    const jodi = `${o}${c}`;
    const p = bracketProbs[jIdx];
    return {
      jodi,
      open: o,
      close: c,
      total: (o + c) % 10,
      diff: ((10 - c) + o) % 10,
      isRed: isRedJodi(jodi),
      dead: getDeadJodi(jodi),
      reverse: getReverseJodi(jodi),
      bestOpenPana: usedLiveOpen && detectedLiveOpen ? detectedLiveOpen.openPana : bestOpenPanaBySingle[o],
      bestClosePana: bestClosePanaBySingle[c],
      prob: parseFloat((p * 100).toFixed(2)),
      matchPct: Math.round(clamp((p / topBracketMax) * 98, 20, 98))
    };
  });

  // --- 5. HALF SANGAM A (Open Pana × Close Single) ---
  const openPoolA = usedLiveOpen && detectedLiveOpen
    ? [PANA_INDEX[detectedLiveOpen.openPana]]
    : rankedOpenIndices.slice(0, 15);
  const closeSinglePoolA = Array.from({ length: 10 }, (_, d) => d)
    .sort((a, b) => closeSingleProb[b] - closeSingleProb[a])
    .slice(0, 6);

  const hsaRaw = [];
  openPoolA.forEach((oIdx) => {
    const openPana = ALL_220_PANAS[oIdx];
    const openSingle = PANA_META[openPana].total;
    const openType = PANA_META[openPana].type;
    closeSinglePoolA.forEach((closeSingle) => {
      const score = openPanaProbs[oIdx] * closeSingleProb[closeSingle] * pairCoupling[openSingle][closeSingle];
      const jodi = `${openSingle}${closeSingle}`;
      hsaRaw.push({
        openPana,
        openSingle,
        openType,
        closeSingle,
        jodi,
        isRed: isRedJodi(jodi),
        display: `${openPana} × ${closeSingle}`,
        score
      });
    });
  });
  hsaRaw.sort((a, b) => b.score - a.score);
  const hsaMax = Math.max(hsaRaw[0]?.score || 1e-9, 1e-9);
  const halfSangamA = hsaRaw.slice(0, 6).map((item) => ({
    ...item,
    score: parseFloat((item.score * 1000).toFixed(3)),
    matchPct: Math.round(clamp((item.score / hsaMax) * 98, 20, 98))
  }));

  // --- 6. HALF SANGAM B (Open Single × Close Pana) ---
  const openSinglePoolB = usedLiveOpen && detectedLiveOpen
    ? [detectedLiveOpen.openSingle]
    : Array.from({ length: 10 }, (_, d) => d)
        .sort((a, b) => openSingleProb[b] - openSingleProb[a])
        .slice(0, 6);
  const closePoolB = rankedCloseIndices.slice(0, 15);

  const hsbRaw = [];
  openSinglePoolB.forEach((openSingle) => {
    closePoolB.forEach((cIdx) => {
      const closePana = ALL_220_PANAS[cIdx];
      const closeSingle = PANA_META[closePana].total;
      const closeType = PANA_META[closePana].type;
      const score = openSingleProb[openSingle] * closePanaProbs[cIdx] * pairCoupling[openSingle][closeSingle];
      const jodi = `${openSingle}${closeSingle}`;
      hsbRaw.push({
        openSingle,
        closePana,
        closeSingle,
        closeType,
        jodi,
        isRed: isRedJodi(jodi),
        display: `${openSingle} × ${closePana}`,
        score
      });
    });
  });
  hsbRaw.sort((a, b) => b.score - a.score);
  const hsbMax = Math.max(hsbRaw[0]?.score || 1e-9, 1e-9);
  const halfSangamB = hsbRaw.slice(0, 6).map((item) => ({
    ...item,
    score: parseFloat((item.score * 1000).toFixed(3)),
    matchPct: Math.round(clamp((item.score / hsbMax) * 98, 20, 98))
  }));

  // --- 7. FULL SANGAM (Open Pana - Bracket - Close Pana) ---
  const fsOpenPool = usedLiveOpen && detectedLiveOpen
    ? [PANA_INDEX[detectedLiveOpen.openPana]]
    : rankedOpenIndices.slice(0, 12);
  const fsClosePool = rankedCloseIndices.slice(0, 12);

  const fsCandidates = [];
  fsOpenPool.forEach((oIdx) => {
    const openPana = ALL_220_PANAS[oIdx];
    const oMeta = PANA_META[openPana];
    fsClosePool.forEach((cIdx) => {
      const closePana = ALL_220_PANAS[cIdx];
      const cMeta = PANA_META[closePana];
      const score =
        openPanaProbs[oIdx] *
        closePanaProbs[cIdx] *
        pairCoupling[oMeta.total][cMeta.total] *
        getFamCoupling(oMeta.familyKey, cMeta.familyKey);
      const jodi = `${oMeta.total}${cMeta.total}`;
      fsCandidates.push({
        openPana,
        jodi,
        closePana,
        openSingle: oMeta.total,
        closeSingle: cMeta.total,
        openType: oMeta.type,
        closeType: cMeta.type,
        total: (oMeta.total + cMeta.total) % 10,
        diff: ((10 - cMeta.total) + oMeta.total) % 10,
        isRed: isRedJodi(jodi),
        score
      });
    });
  });
  fsCandidates.sort((a, b) => b.score - a.score);

  const fsSelected = [];
  const openUsedCount = {};
  const closeUsedCount = {};
  for (let i = 0; i < fsCandidates.length && fsSelected.length < 5; i++) {
    const cand = fsCandidates[i];
    const oc = openUsedCount[cand.openPana] || 0;
    const cc = closeUsedCount[cand.closePana] || 0;
    if (!usedLiveOpen && oc >= 2) continue;
    if (cc >= 2) continue;
    fsSelected.push(cand);
    openUsedCount[cand.openPana] = oc + 1;
    closeUsedCount[cand.closePana] = cc + 1;
  }
  // Fill if diversity cap left fewer than 5
  for (let i = 0; i < fsCandidates.length && fsSelected.length < 5; i++) {
    const cand = fsCandidates[i];
    if (!fsSelected.some((x) => x.openPana === cand.openPana && x.closePana === cand.closePana)) {
      fsSelected.push(cand);
    }
  }
  const fsMax = Math.max(fsSelected[0]?.score || 1e-9, 1e-9);
  const fullSangam = fsSelected.map((item) => ({
    ...item,
    score: parseFloat((item.score * 10000).toFixed(3)),
    matchPct: Math.round(clamp((item.score / fsMax) * 98, 22, 98))
  }));

  const tEnd = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();

  return {
    empty: false,
    profile,
    displayName,
    chartName,
    detectedLiveOpen,
    usedLiveOpen,
    cellCountScanned: history.length,
    panaCellCount,
    executionTime: (tEnd - tStart).toFixed(2),
    targetRowDisplay: targetRowIdx + 1,
    targetColDisplay: targetColIdx + 1,
    colHeaderDisplay,
    top4OTCPanas,
    topOpenPanas,
    topClosePanas,
    topOpenSingles,
    topCloseSingles,
    topBrackets,
    halfSangamA,
    halfSangamB,
    fullSangam,
    auditNotes
  };
};
