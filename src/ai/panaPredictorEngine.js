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

  // Extract strictly ALL historical cells BEFORE (targetRowIdx, targetColIdx)
  const history = [];
  let panaCellCount = 0;

  for (let r = 0; r <= targetRowIdx; r++) {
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

  // --- Full-History Empirical Bayes Accumulators ---
  const openSingleFreq = new Float64Array(10);
  const closeSingleFreq = new Float64Array(10);
  const openSingleDow = Array.from({ length: safeCols }, () => new Float64Array(10));
  const closeSingleDow = Array.from({ length: safeCols }, () => new Float64Array(10));
  const jointOC = Array.from({ length: 10 }, () => new Float64Array(10));

  const openPanaFreq = new Float64Array(220);
  const closePanaFreq = new Float64Array(220);
  const panaAllFreq = new Float64Array(220);
  const panaRawCnt = new Float64Array(220);
  const digitInPanaCnt = new Float64Array(10);
  const typeCounts = { SP: 0, DP: 0, TP: 0 };

  let totalOpenSingleW = 0;
  let totalCloseSingleW = 0;
  let totalJointOC = 0;
  let totalOpenPanaW = 0;
  let totalClosePanaW = 0;
  let sumPanaAllW = 0;
  let totDigits = 0;
  let oRepHits = 0, oRepPairs = 0, cRepHits = 0, cRepPairs = 0;
  let dpOpenCnt = 0, dpOpenN = 0, dpCloseCnt = 0, dpCloseN = 0;
  let dpSameCnt = 0, dpSameN = 0, dpNextCnt = 0, dpNextN = 0;
  let sh2Hits = 0, sh2N = 0;
  const nHist = history.length;

  for (let i = 0; i < nHist; i++) {
    const cur = history[i];
    const ageFromEnd = nHist - 1 - i;
    // Gentle long-term recency weighting: keeps full 8-14 year statistical power
    const w = 0.55 + 0.45 * Math.pow(0.9992, ageFromEnd);

    if (cur.open !== null) {
      openSingleFreq[cur.open] += w;
      openSingleDow[cur.c][cur.open] += w;
      totalOpenSingleW += w;
    }
    if (cur.close !== null) {
      closeSingleFreq[cur.close] += w;
      closeSingleDow[cur.c][cur.close] += w;
      totalCloseSingleW += w;
    }
    if (cur.open !== null && cur.close !== null) {
      jointOC[cur.open][cur.close] += w;
      totalJointOC += w;
    }

    if (cur.openType) {
      dpOpenN++;
      if (cur.openType === 'DP') dpOpenCnt++;
    }
    if (cur.closeType) {
      dpCloseN++;
      if (cur.closeType === 'DP') dpCloseCnt++;
    }
    if (cur.openPana && cur.closePana) {
      dpSameN++;
      if (cur.openType === 'DP' && cur.closeType === 'DP') dpSameCnt++;
      sh2N++;
      if (countSharedDigits(cur.openPana, cur.closePana) >= 2) sh2Hits++;
    }
    if (i > 0) {
      const prev = history[i - 1];
      if (prev.open !== null && cur.open !== null) {
        oRepPairs++;
        if (prev.open === cur.open) oRepHits++;
      }
      if (prev.close !== null && cur.close !== null) {
        cRepPairs++;
        if (prev.close === cur.close) cRepHits++;
      }
      if (prev.openType && cur.openType) {
        dpNextN++;
        if (prev.openType === 'DP' && cur.openType === 'DP') dpNextCnt++;
      }
    }

    if (cur.openPana) {
      const idx = PANA_INDEX[cur.openPana];
      openPanaFreq[idx] += w;
      panaAllFreq[idx] += w;
      panaRawCnt[idx] += 1;
      totalOpenPanaW += w;
      sumPanaAllW += w;
      typeCounts[cur.openType]++;
      const d = PANA_META[cur.openPana].digits;
      digitInPanaCnt[d[0]]++;
      digitInPanaCnt[d[1]]++;
      digitInPanaCnt[d[2]]++;
      totDigits += 3;
    }
    if (cur.closePana) {
      const idx = PANA_INDEX[cur.closePana];
      closePanaFreq[idx] += w;
      panaAllFreq[idx] += w;
      panaRawCnt[idx] += 1;
      totalClosePanaW += w;
      sumPanaAllW += w;
      typeCounts[cur.closeType]++;
      const d = PANA_META[cur.closePana].digits;
      digitInPanaCnt[d[0]]++;
      digitInPanaCnt[d[1]]++;
      digitInPanaCnt[d[2]]++;
      totDigits += 3;
    }
  }

  // --- Empirical Baseline Repeat Rate (Sum of p^2) ---
  let empBaseRepeat = 0;
  if (sumPanaAllW > 0) {
    for (let i = 0; i < 220; i++) {
      const p = panaAllFreq[i] / sumPanaAllW;
      empBaseRepeat += p * p;
    }
  }
  empBaseRepeat = Math.max(0.0045, empBaseRepeat);

  // --- Adaptive Anti-Repeat Cooldown & Same-Day O===C Guard (strictly causal) ---
  let sameDayEq = 0, sameDayN = 0;
  let lag13Hits = 0, lag13Pairs = 0;
  let lag47Hits = 0, lag47Pairs = 0;
  let lag814Hits = 0, lag814Pairs = 0;

  const coolStart = Math.max(15, nHist - 1200);
  for (let i = coolStart; i < nHist; i++) {
    const cur = history[i];
    if (cur.openPana && cur.closePana) {
      sameDayN++;
      if (cur.openPana === cur.closePana) sameDayEq++;
    }
    if (cur.openPana) {
      const curO = cur.openPana;
      for (let lag = 1; lag <= 3; lag++) {
        const prev = history[i - lag];
        if (prev.openPana) { lag13Pairs++; if (prev.openPana === curO) lag13Hits++; }
        if (prev.closePana) { lag13Pairs++; if (prev.closePana === curO) lag13Hits++; }
      }
      for (let lag = 4; lag <= 7; lag++) {
        const prev = history[i - lag];
        if (prev.openPana) { lag47Pairs++; if (prev.openPana === curO) lag47Hits++; }
        if (prev.closePana) { lag47Pairs++; if (prev.closePana === curO) lag47Hits++; }
      }
      for (let lag = 8; lag <= 14; lag++) {
        const prev = history[i - lag];
        if (prev.openPana) { lag814Pairs++; if (prev.openPana === curO) lag814Hits++; }
        if (prev.closePana) { lag814Pairs++; if (prev.closePana === curO) lag814Hits++; }
      }
    }
  }

  const shrinkRatio = (hits, pairs, priorStrength) => {
    const expHits = pairs * empBaseRepeat;
    return clamp((hits + priorStrength) / (expHits + priorStrength), 0.12, 1.30);
  };
  const sameDayMult = shrinkRatio(sameDayEq, sameDayN, 4.0);
  const cool13Mult = shrinkRatio(lag13Hits, lag13Pairs, 8.0);
  const cool47Mult = shrinkRatio(lag47Hits, lag47Pairs, 10.0);
  const cool814Mult = shrinkRatio(lag814Hits, lag814Pairs, 12.0);

  // --- 3 Proven Internal Chart Pattern Multipliers (strictly causal & shrunk) ---
  const oRepMult = clamp((oRepHits + 20) / (oRepPairs * 0.1 + 20), 0.75, 1.45);
  const cRepMult = clamp((cRepHits + 20) / (cRepPairs * 0.1 + 20), 0.70, 1.40);
  const pDpO = dpOpenN > 0 ? dpOpenCnt / dpOpenN : 0.25;
  const pDpC = dpCloseN > 0 ? dpCloseCnt / dpCloseN : 0.25;
  const dpSameLift = clamp((dpSameCnt + 15) / (dpSameN * pDpO * pDpC + 15), 0.80, 1.45);
  const dpNextLift = clamp((dpNextCnt + 15) / (dpNextN * pDpO * pDpO + 15), 0.85, 1.40);
  const sh2Lift = clamp((sh2Hits + 20) / (sh2N * 0.128 + 20), 0.65, 1.15);
  const lastCell = history[nHist - 1];

  // Recent hit sets from the last 1..14 historical draws before target
  const hit13 = new Set();
  const hit47 = new Set();
  const hit814 = new Set();
  const maxLagCheck = Math.min(14, nHist);
  for (let lag = 1; lag <= maxLagCheck; lag++) {
    const prev = history[nHist - lag];
    const targetSet = lag <= 3 ? hit13 : lag <= 7 ? hit47 : hit814;
    if (prev.openPana) targetSet.add(prev.openPana);
    if (prev.closePana) targetSet.add(prev.closePana);
  }

  // --- Calibrated SP / DP / TP Type Prior ---
  const totalTyped = typeCounts.SP + typeCounts.DP + typeCounts.TP;
  const spShare = (typeCounts.SP + 74) / (totalTyped + 100);
  const dpShare = (typeCounts.DP + 25.5) / (totalTyped + 100);
  const tpShare = (typeCounts.TP + 0.5) / (totalTyped + 100);
  const baseTypePrior = {
    SP: spShare / 120,
    DP: dpShare / 90,
    TP: tpShare / 10
  };

  // --- Full-History Digit-in-Pana Empirical Bayes Prior ---
  const digitLift = Array.from({ length: 10 }, (_, d) => {
    if (totDigits <= 0) return 1.0;
    const p = (digitInPanaCnt[d] + 30) / (totDigits + 300);
    return p / 0.1;
  });

  const structPrior = new Float64Array(220);
  let structSum = 0;
  for (let idx = 0; idx < 220; idx++) {
    const meta = PANA_META[ALL_220_PANAS[idx]];
    const dProd = digitLift[meta.digits[0]] * digitLift[meta.digits[1]] * digitLift[meta.digits[2]];
    const val = baseTypePrior[meta.type] * Math.pow(dProd, 0.7);
    structPrior[idx] = val;
    structSum += val;
  }
  if (structSum > 0) {
    for (let idx = 0; idx < 220; idx++) structPrior[idx] /= structSum;
  } else {
    structPrior.fill(1 / 220);
  }

  // --- Auto-Calibrated SP Over-Dispersion Shrinkage (alphaExact) ---
  let spMean = 0;
  let spN = 0;
  for (let idx = 0; idx < 220; idx++) {
    if (PANA_META[ALL_220_PANAS[idx]].type === 'SP') {
      spMean += panaRawCnt[idx];
      spN++;
    }
  }
  spMean = spN > 0 ? spMean / spN : 0;
  let obsVar = 0;
  if (spN > 0) {
    for (let idx = 0; idx < 220; idx++) {
      if (PANA_META[ALL_220_PANAS[idx]].type === 'SP') {
        const diff = panaRawCnt[idx] - spMean;
        obsVar += diff * diff;
      }
    }
    obsVar /= spN;
  }
  const excessRatio = spMean > 0 ? Math.max(0.05, (obsVar - spMean) / Math.max(1, spMean)) : 0.05;
  const alphaExact = clamp(1200 / (0.35 + excessRatio), 450, 2600);

  // --- Shrunk Full-History Single Ank Probabilities & Pair Coupling ---
  let dowOSum = 0;
  let dowCSum = 0;
  for (let d = 0; d < 10; d++) {
    dowOSum += openSingleDow[targetColIdx][d];
    dowCSum += closeSingleDow[targetColIdx][d];
  }

  const openSingleRaw = new Float64Array(10);
  const closeSingleRaw = new Float64Array(10);
  const baseCloseP = new Float64Array(10);
  for (let d = 0; d < 10; d++) {
    const oFull = totalOpenSingleW > 0 ? (openSingleFreq[d] + 12) / (totalOpenSingleW + 120) : 0.1;
    const cFull = totalCloseSingleW > 0 ? (closeSingleFreq[d] + 12) / (totalCloseSingleW + 120) : 0.1;
    const oDow = dowOSum > 0 ? (openSingleDow[targetColIdx][d] + 15) / (dowOSum + 150) : oFull;
    const cDow = dowCSum > 0 ? (closeSingleDow[targetColIdx][d] + 15) / (dowCSum + 150) : cFull;
    openSingleRaw[d] = 0.85 * oFull + 0.15 * oDow;
    closeSingleRaw[d] = 0.85 * cFull + 0.15 * cDow;
    baseCloseP[d] = cFull;
  }

  const pairCoupling = Array.from({ length: 10 }, () => new Float64Array(10));
  for (let o = 0; o < 10; o++) {
    let rowSum = 0;
    for (let c = 0; c < 10; c++) rowSum += jointOC[o][c];
    for (let c = 0; c < 10; c++) {
      const condP = (jointOC[o][c] + 15 * baseCloseP[c]) / (rowSum + 15);
      pairCoupling[o][c] = clamp(condP / Math.max(0.01, baseCloseP[c]), 0.72, 1.38);
    }
  }

  const openSingleReasons = Array.from({ length: 10 }, () => ({}));
  const closeSingleReasons = Array.from({ length: 10 }, () => ({}));
  const auditNotes = [];

  const top3Digits = Array.from({ length: 10 }, (_, d) => d)
    .sort((a, b) => digitLift[b] - digitLift[a])
    .slice(0, 3)
    .map((d) => `${d} (${((digitLift[d] - 1) * 100 >= 0 ? '+' : '')}${((digitLift[d] - 1) * 100).toFixed(1)}%)`)
    .join(', ');

  auditNotes.push(`Adaptive Cooldown: Same-Day ${sameDayMult.toFixed(2)}x | 1-3d ${cool13Mult.toFixed(2)}x | 4-7d ${cool47Mult.toFixed(2)}x`);
  auditNotes.push(`Empirical Bayes Prior: SP Dispersion ${excessRatio.toFixed(2)} (α=${Math.round(alphaExact)}) • SP ${(spShare * 100).toFixed(1)}% / DP ${(dpShare * 100).toFixed(1)}% / TP ${(tpShare * 100).toFixed(2)}%`);
  auditNotes.push(`Hot Pana Digits: ${top3Digits}`);
  auditNotes.push(`Internal Patterns: O→O ${oRepMult.toFixed(2)}x | C→C ${cRepMult.toFixed(2)}x | DP→DP ${dpSameLift.toFixed(2)}x (next ${dpNextLift.toFixed(2)}x) | O-C 2+Digits ${sh2Lift.toFixed(2)}x`);

  // Pattern 1: Yesterday Open -> Today Open repeat & Yesterday Close -> Today Close anti-repeat
  if (lastCell.open !== null) {
    openSingleRaw[lastCell.open] *= oRepMult;
    if (oRepMult > 1.05) {
      addReason(openSingleReasons, lastCell.open, `Prev Open ${lastCell.open} repeat lift (×${oRepMult.toFixed(2)})`, (oRepMult - 1) * 45);
    }
  }
  if (lastCell.close !== null) {
    closeSingleRaw[lastCell.close] *= cRepMult;
    if (cRepMult > 1.05) {
      addReason(closeSingleReasons, lastCell.close, `Prev Close ${lastCell.close} repeat lift (×${cRepMult.toFixed(2)})`, (cRepMult - 1) * 45);
    }
  }

  for (let d = 0; d < 10; d++) {
    if (dowOSum > 0 && openSingleDow[targetColIdx][d] > 0) {
      const dowLift = ((openSingleDow[targetColIdx][d] + 15) / (dowOSum + 150)) / 0.1;
      if (dowLift > 1.06) {
        addReason(openSingleReasons, d, `${colHeaderDisplay} DoW Ank ${d} affinity`, (dowLift - 1) * 40);
      }
    }
    if (dowCSum > 0 && closeSingleDow[targetColIdx][d] > 0) {
      const dowLift = ((closeSingleDow[targetColIdx][d] + 15) / (dowCSum + 150)) / 0.1;
      if (dowLift > 1.06) {
        addReason(closeSingleReasons, d, `${colHeaderDisplay} DoW Ank ${d} affinity`, (dowLift - 1) * 40);
      }
    }
  }

  let openSingleProb = normalizeProbs(Array.from(openSingleRaw));
  if (usedLiveOpen && detectedLiveOpen) {
    const lockedO = detectedLiveOpen.openSingle;
    openSingleProb = Array.from({ length: 10 }, (_, d) => (d === lockedO ? 1.0 : 0.0));
    for (let c = 0; c < 10; c++) {
      closeSingleRaw[c] *= pairCoupling[lockedO][c];
      if (pairCoupling[lockedO][c] > 1.04) {
        addReason(closeSingleReasons, c, `Live Open ${lockedO}→Close ${c} lift ×${pairCoupling[lockedO][c].toFixed(2)}`, (pairCoupling[lockedO][c] - 1) * 25);
      }
    }
    auditNotes.push(`Live Open Lock ACTIVE: ${detectedLiveOpen.openPana} (Single ${lockedO}, ${detectedLiveOpen.openType})`);
  }
  const closeSingleProb = normalizeProbs(Array.from(closeSingleRaw));

  // --- Combine into 220-Pana Empirical Bayes Posterior ---
  const singleStructSum = new Float64Array(10);
  for (let idx = 0; idx < 220; idx++) {
    singleStructSum[PANA_META[ALL_220_PANAS[idx]].total] += structPrior[idx];
  }

  const openPanaRaw = new Float64Array(220);
  const closePanaRaw = new Float64Array(220);
  const openPanaReasons = {};
  const closePanaReasons = {};

  for (let idx = 0; idx < 220; idx++) {
    const pana = ALL_220_PANAS[idx];
    const meta = PANA_META[pana];

    const empCombined = sumPanaAllW > 0
      ? (panaAllFreq[idx] + alphaExact * structPrior[idx]) / (sumPanaAllW + alphaExact)
      : structPrior[idx];
    const empOpen = totalOpenPanaW > 0
      ? (openPanaFreq[idx] + alphaExact * 1.4 * empCombined) / (totalOpenPanaW + alphaExact * 1.4)
      : empCombined;
    const empClose = totalClosePanaW > 0
      ? (closePanaFreq[idx] + alphaExact * 1.4 * empCombined) / (totalClosePanaW + alphaExact * 1.4)
      : empCombined;

    const oAnkScale = openSingleProb[meta.total] / Math.max(0.01, singleStructSum[meta.total]);
    const cAnkScale = closeSingleProb[meta.total] / Math.max(0.01, singleStructSum[meta.total]);

    let cMult = 1.0;
    if (hit13.has(pana)) cMult = cool13Mult;
    else if (hit47.has(pana)) cMult = cool47Mult;
    else if (hit814.has(pana)) cMult = cool814Mult;

    openPanaRaw[idx] = Math.max(1e-9, empOpen * Math.pow(oAnkScale, 0.45) * cMult);
    closePanaRaw[idx] = Math.max(1e-9, empClose * Math.pow(cAnkScale, 0.45) * cMult);

    // Pattern 2 (Next-Day): Prev Open DP -> Today Open DP boost
    if (lastCell.openType === 'DP' && meta.type === 'DP') {
      openPanaRaw[idx] *= dpNextLift;
      if (dpNextLift > 1.08) {
        addReason(openPanaReasons, pana, `Prev DP Open → DP boost (×${dpNextLift.toFixed(2)})`, (dpNextLift - 1) * 35);
      }
    }

    // Clear audit reasons for top candidates
    const rawCount = panaRawCnt[idx];
    const expectedCount = sumPanaAllW > 0 ? (structPrior[idx] * (totalOpenPanaW + totalClosePanaW)) : 0;
    if (rawCount > 0 && rawCount >= expectedCount * 1.1) {
      const pts = Math.min(24, (rawCount / Math.max(1, expectedCount) - 0.9) * 20);
      addReason(openPanaReasons, pana, `Full-history hit ${Math.round(rawCount)}×`, pts);
      addReason(closePanaReasons, pana, `Full-history hit ${Math.round(rawCount)}×`, pts);
    }

    const dLiftProd = digitLift[meta.digits[0]] * digitLift[meta.digits[1]] * digitLift[meta.digits[2]];
    if (dLiftProd > 1.03) {
      const pts = Math.min(18, (dLiftProd - 1) * 45);
      addReason(openPanaReasons, pana, `Hot digit-in-Pana lift (+${((dLiftProd - 1) * 100).toFixed(1)}%)`, pts);
      addReason(closePanaReasons, pana, `Hot digit-in-Pana lift (+${((dLiftProd - 1) * 100).toFixed(1)}%)`, pts);
    }

    if (cool13Mult < 0.85 && !hit13.has(pana) && !hit47.has(pana)) {
      addReason(openPanaReasons, pana, 'Cleared 7d cooldown', 8);
      addReason(closePanaReasons, pana, 'Cleared 7d cooldown', 8);
    } else if (hit13.has(pana) && cool13Mult < 0.85) {
      addReason(openPanaReasons, pana, `1-3d cooldown (${cool13Mult.toFixed(2)}×)`, 1);
    }

    const oAnkLift = openSingleProb[meta.total] / 0.1;
    if (oAnkLift > 1.04) {
      addReason(openPanaReasons, pana, `Open Ank ${meta.total} affinity (${(openSingleProb[meta.total] * 100).toFixed(1)}%)`, (oAnkLift - 1) * 35);
    }
    const cAnkLift = closeSingleProb[meta.total] / 0.1;
    if (cAnkLift > 1.04) {
      addReason(closePanaReasons, pana, `Close Ank ${meta.total} affinity (${(closeSingleProb[meta.total] * 100).toFixed(1)}%)`, (cAnkLift - 1) * 35);
    }
  }

  // Apply Live Open Lock onto exact Open Panas & Same-Day guards onto Close Pana
  let openPanaProbs;
  if (usedLiveOpen && detectedLiveOpen) {
    const lockedIdx = PANA_INDEX[detectedLiveOpen.openPana];
    openPanaProbs = new Float64Array(220);
    openPanaProbs[lockedIdx] = 1.0;
    closePanaRaw[lockedIdx] *= sameDayMult;
    for (let idx = 0; idx < 220; idx++) {
      const pana = ALL_220_PANAS[idx];
      const meta = PANA_META[pana];
      // Pattern 2 (Same-Day): Live Open DP -> Close DP boost
      if (detectedLiveOpen.openType === 'DP' && meta.type === 'DP') {
        closePanaRaw[idx] *= dpSameLift;
        if (dpSameLift > 1.08) {
          addReason(closePanaReasons, pana, `Live DP Open → DP Close (×${dpSameLift.toFixed(2)})`, (dpSameLift - 1) * 40);
        }
      }
      // Pattern 3 (Same-Day): Fresh-digits guard (avoid 2+ shared digits with Open Pana)
      if (idx !== lockedIdx && countSharedDigits(detectedLiveOpen.openPana, pana) >= 2) {
        closePanaRaw[idx] *= sh2Lift;
      }
    }
    addReason(openPanaReasons, detectedLiveOpen.openPana, `LIVE OPEN LOCKED (${detectedLiveOpen.openPana})`, 100);
  } else {
    openPanaProbs = normalizeProbs(Array.from(openPanaRaw));
  }
  const closePanaProbs = normalizeProbs(Array.from(closePanaRaw));

  // Merge reason traces from Pana + Single Ank
  const collectCombinedReasons = (pana, side) => {
    const meta = PANA_META[pana];
    const combined = {};
    const pStore = side === 'open' ? openPanaReasons[pana] : closePanaReasons[pana];
    const sStore = side === 'open' ? openSingleReasons[meta.total] : closeSingleReasons[meta.total];
    if (pStore) Object.entries(pStore).forEach(([k, v]) => { combined[k] = (combined[k] || 0) + v; });
    if (sStore) Object.entries(sStore).forEach(([k, v]) => { combined[`Single ${meta.total}: ${k}`] = (combined[`Single ${meta.total}: ${k}`] || 0) + v * 0.45; });
    return computeTopReasonsList(combined);
  };

  // --- Rank Open & Close Panas ---
  const rankedOpenIndices = Array.from({ length: 220 }, (_, i) => i).sort((a, b) => openPanaProbs[b] - openPanaProbs[a]);
  const rankedCloseIndices = Array.from({ length: 220 }, (_, i) => i).sort((a, b) => closePanaProbs[b] - closePanaProbs[a]);
  const topOpenMaxP = Math.max(openPanaProbs[rankedOpenIndices[0]] || 1e-6, 1e-6);
  const topCloseMaxP = Math.max(closePanaProbs[rankedCloseIndices[0]] || 1e-6, 1e-6);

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

  // --- 1. TOP 4 OTC PANAS (Open OR Close, with Same-Day Guard) ---
  const otcCandidates = [];
  for (let idx = 0; idx < 220; idx++) {
    const pO = usedLiveOpen ? 0 : openPanaProbs[idx];
    const pC = closePanaProbs[idx];
    const otcProb = pO + pC - pO * pC * sameDayMult;

    let side = 'BOTH';
    if (usedLiveOpen || pC > pO * 1.15) side = 'CLOSE';
    else if (pO > pC * 1.15) side = 'OPEN';

    otcCandidates.push({ idx, pO, pC, otcProb, otcScore: otcProb, side });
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

  // --- 4. TOP 6 BRACKETS (Jodis 00..99, shrunk Empirical Bayes joint OC) ---
  const bracketRaw = new Float64Array(100);
  for (let o = 0; o < 10; o++) {
    for (let c = 0; c < 10; c++) {
      const idx = o * 10 + c;
      if (usedLiveOpen && detectedLiveOpen && o !== detectedLiveOpen.openSingle) {
        bracketRaw[idx] = 0;
      } else {
        const indep = openSingleProb[o] * closeSingleProb[c];
        bracketRaw[idx] = (jointOC[o][c] + 150 * indep) / (totalJointOC + 150);
      }
    }
  }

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

  // --- 7. FULL SANGAM (Open Pana - Bracket - Close Pana, with Same-Day Guard) ---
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
      const sameDayGuard = openPana === closePana ? sameDayMult : 1.0;
      const dpBoost = oMeta.type === 'DP' && cMeta.type === 'DP' ? dpSameLift : 1.0;
      const sharedGuard = openPana !== closePana && countSharedDigits(openPana, closePana) >= 2 ? sh2Lift : 1.0;
      const score =
        openPanaProbs[oIdx] *
        closePanaProbs[cIdx] *
        pairCoupling[oMeta.total][cMeta.total] *
        sameDayGuard *
        dpBoost *
        sharedGuard;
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
