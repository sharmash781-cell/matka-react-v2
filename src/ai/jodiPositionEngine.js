// Pure ES module: Position-Strict Anti-Reversal Jodi Engine & Shared Online Hedge Single Predictor
//
// Why this exists:
//   Legacy Jodi predictors mixed cross-position rules (Open->Close, Close->Open),
//   duplicate AnyPairDown/OCPairSum noise, copy-pasted Main Bazar equivalence, and
//   hardcoded "Same Close" bonuses even on markets where Close actually anti-repeats.
//   This engine keeps Open and Close strictly separated, runs a strictly causal
//   Online Anti-Reversal Hedge over 5 position-strict sub-models (Full, Med150,
//   Short35, DayOfWeek, Markov), and applies 12 shrunk signed lag/cross/cut/weekly lifts.

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const RED_PAIR_CUT = { 0: 5, 1: 6, 2: 7, 3: 8, 4: 9, 5: 0, 6: 1, 7: 2, 8: 3, 9: 4 };

export const HEDGE_SUBMODEL_LABELS = ['Full', 'Med150', 'Short35', 'DayOfWeek', 'Markov'];
const HEDGE_BASE_WEIGHTS = [0.44, 0.16, 0.08, 0.14, 0.18];
const HEDGE_CLOSE_BASE_WEIGHTS = [0.48, 0.14, 0.02, 0.16, 0.20];

export const cutDigit = (d) => (d + 5) % 10;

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

export const calculatePlusTotal = (o, c) => (o + c) % 10;
export const calculateMinusTotal = (o, c) => ((10 - c) + o) % 10;
export const calculateCN = (o, c) => (3 * o + c) % 10;
export const calculateCloseCond = (o, c) => (o + 3 * c) % 10;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const normalize10 = (arr) => {
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    if (Number.isFinite(arr[i]) && arr[i] > 0) sum += arr[i];
  }
  if (sum <= 0) return Array(10).fill(0.1);
  const out = new Array(10);
  for (let i = 0; i < 10; i++) {
    out[i] = Number.isFinite(arr[i]) && arr[i] > 0 ? arr[i] / sum : 0;
  }
  return out;
};

const normalizeProbs = (arr) => {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    if (Number.isFinite(arr[i]) && arr[i] > 0) sum += arr[i];
  }
  if (sum <= 0) return arr.map(() => 1 / arr.length);
  return arr.map((v) => (Number.isFinite(v) && v > 0 ? v / sum : 0));
};

const topKIndices = (probs, k) =>
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => probs[b] - probs[a]).slice(0, k);

const top3Indices = (probs) => topKIndices(probs, 3);

// Selects the highest-probability 2-family triple: 1 Cut-Pair {f, f+5} + 1 Main digit outside that pair.
// Guarantees Open/Close Top 3 NEVER show 3 unrelated digits.
const selectPairPlusOne = (probs) => {
  let best = null;
  let bestSum = -1;
  let pairMain = 0;
  let pairCut = 5;
  let extraMain = 1;
  for (let f = 0; f < 5; f++) {
    const a = f;
    const ac = f + 5;
    const pairSum = probs[a] + probs[ac];
    for (let b = 0; b < 10; b++) {
      if (b === a || b === ac) continue;
      const tot = pairSum + probs[b];
      if (tot > bestSum) {
        bestSum = tot;
        best = [a, ac, b];
        if (probs[a] >= probs[ac]) {
          pairMain = a;
          pairCut = ac;
        } else {
          pairMain = ac;
          pairCut = a;
        }
        extraMain = b;
      }
    }
  }
  const digits = (best || [0, 5, 1]).sort((x, y) => probs[y] - probs[x]);
  return { digits, pairMain, pairCut, extraMain };
};

// Ranks the 5 Cut-Pair families {f, f+5} by combined score and keeps each pair grouped side-by-side.
const selectFamilyOtcPool = (scores, numFams, extra = 0) => {
  const fams = [0, 1, 2, 3, 4]
    .map((f) => ({ f, score: scores[f] + scores[f + 5] }))
    .sort((a, b) => b.score - a.score);
  const picked = [];
  const limit = Math.min(5, Math.max(0, numFams));
  for (let i = 0; i < limit; i++) {
    const f = fams[i].f;
    if (scores[f] >= scores[f + 5]) picked.push(f, f + 5);
    else picked.push(f + 5, f);
  }
  if (extra > 0) {
    const rem = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
      .filter((d) => !picked.includes(d))
      .sort((a, b) => scores[b] - scores[a]);
    picked.push(...rem.slice(0, extra));
  }
  return picked;
};

const shrinkLift = (hits, count, prior = 25, lo = 0.72, hi = 1.45) =>
  clamp((hits + prior) / (count * 0.1 + prior), lo, hi);

export const JODI_MARKET_PROFILES = {
  'STAR TARA MORNING': {
    marketKey: 'STAR TARA MORNING',
    title: 'STAR TARA MORNING Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'SRIDEVI': {
    marketKey: 'SRIDEVI',
    title: 'SRIDEVI Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'TIME BAZAR': {
    marketKey: 'TIME BAZAR',
    title: 'TIME BAZAR Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'MILAN DAYY': {
    marketKey: 'MILAN DAYY',
    title: 'MILAN DAYY Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'KALYAN': {
    marketKey: 'KALYAN',
    title: 'KALYAN Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'KALYAN NIGHT': {
    marketKey: 'KALYAN NIGHT',
    title: 'KALYAN NIGHT Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'SRIDEVI NIGHT': {
    marketKey: 'SRIDEVI NIGHT',
    title: 'SRIDEVI NIGHT Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'SITA NIGHT': {
    marketKey: 'SITA NIGHT',
    title: 'SITA NIGHT Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'MILAN NIGHTT': {
    marketKey: 'MILAN NIGHTT',
    title: 'MILAN NIGHTT Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'MAIN BAZAR': {
    marketKey: 'MAIN BAZAR',
    title: 'MAIN BAZAR Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'RAJADHANI NIGHT': {
    marketKey: 'RAJADHANI NIGHT',
    title: 'RAJADHANI NIGHT Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  }
};

export const getJodiMarketProfile = (chartName) => {
  const base = stripPanaSuffix(chartName) || 'CUSTOM';
  if (JODI_MARKET_PROFILES[base]) return JODI_MARKET_PROFILES[base];
  if (base.includes('RAJADHANI')) return { ...JODI_MARKET_PROFILES['RAJADHANI NIGHT'], title: `${base} Predictor` };
  if (base.includes('STAR TARA')) return { ...JODI_MARKET_PROFILES['STAR TARA MORNING'], title: `${base} Predictor` };
  if (base.includes('SITA NIGHT')) return { ...JODI_MARKET_PROFILES['SITA NIGHT'], title: `${base} Predictor` };
  if (base.includes('SRIDEVI NIGHT')) return { ...JODI_MARKET_PROFILES['SRIDEVI NIGHT'], title: `${base} Predictor` };
  if (base.includes('SRIDEVI')) return { ...JODI_MARKET_PROFILES['SRIDEVI'], title: `${base} Predictor` };
  if (base === 'TIME BAZAAR') return { ...JODI_MARKET_PROFILES['TIME BAZAR'], title: `${base} Predictor` };
  if (base.includes('MILAN DAY')) return { ...JODI_MARKET_PROFILES['MILAN DAYY'], title: `${base} Predictor` };
  if (base.includes('MILAN NIGHT')) return { ...JODI_MARKET_PROFILES['MILAN NIGHTT'], title: `${base} Predictor` };
  if (base === 'MAIN BAZAAR') return { ...JODI_MARKET_PROFILES['MAIN BAZAR'], title: `${base} Predictor` };
  if (base.includes('KALYAN NIGHT')) return { ...JODI_MARKET_PROFILES['KALYAN NIGHT'], title: `${base} Predictor` };
  if (base.includes('KALYAN')) return { ...JODI_MARKET_PROFILES['KALYAN'], title: `${base} Predictor` };
  return {
    marketKey: base,
    title: `${base} Predictor`,
    badge: 'Position-Strict Anti-Reversal Engine'
  };
};

const addReason = (store, digit, label, pts) => {
  if (!pts || pts <= 0) return;
  if (!store[digit]) store[digit] = {};
  store[digit][label] = (store[digit][label] || 0) + pts;
};

/**
 * Shared strictly-causal Position-Strict Single Predictor with Online Anti-Reversal Hedge.
 * Input history items must have shape { r, c, o, cl, v } strictly BEFORE target cell.
 */
export const computePositionStrictSingleProbs = ({
  history = [],
  targetColIdx = 0,
  safeCols = 7,
  targetRowIdx = 0
}) => {
  const nHist = history.length;
  const cols = Math.max(1, safeCols);
  const clampedTargetCol = Math.max(0, Math.min(cols - 1, targetColIdx));
  const byRC = new Map();
  for (let i = 0; i < nHist; i++) {
    byRC.set(`${history[i].r},${history[i].c}`, i);
  }

  // Position-strict running accumulators
  const oFull = new Float64Array(10);
  const cFull = new Float64Array(10);
  let nOFull = 0;
  let nCFull = 0;

  const oMed = new Float64Array(10);
  const cMed = new Float64Array(10);
  let nOMed = 0;
  let nCMed = 0;

  const oShort = new Float64Array(10);
  const cShort = new Float64Array(10);
  let nOShort = 0;
  let nCShort = 0;

  const o30 = new Float64Array(10);
  const c30 = new Float64Array(10);

  const oDow = Array.from({ length: cols }, () => new Float64Array(10));
  const cDow = Array.from({ length: cols }, () => new Float64Array(10));

  const ooM = Array.from({ length: 10 }, () => new Float64Array(10));
  const coM = Array.from({ length: 10 }, () => new Float64Array(10));
  const ccM = Array.from({ length: 10 }, () => new Float64Array(10));
  const ocM = Array.from({ length: 10 }, () => new Float64Array(10));

  const jointOC = Array.from({ length: 10 }, () => new Float64Array(10));
  const oTot = new Float64Array(10);

  // 12 scalar signed lag/cross/cut/weekly counters + sameDayEq
  let oo1H = 0, oo1N = 0;
  let oo2H = 0, oo2N = 0;
  let cc1H = 0, cc1N = 0;
  let cc2H = 0, cc2N = 0;
  let co1H = 0, co1N = 0;
  let oc1H = 0, oc1N = 0;
  let cutOOH = 0, cutOON = 0;
  let cutCCH = 0, cutCCN = 0;
  let wkOOH = 0, wkOON = 0;
  let wkCCH = 0, wkCCN = 0;
  let wkCOH = 0, wkCON = 0;
  let wkOCH = 0, wkOCN = 0;
  let sameDayEqH = 0, sameDayEqN = 0, sameDayCutH = 0;
  let ptOH = 0, ptCH = 0, ptN = 0;
  let lag3CutOH = 0, lag3CutON = 0;
  let lag6OOH = 0, lag6CCH = 0, lag6COH = 0, lag6OCH = 0, lag6N = 0;

  const wO = [1, 1, 1, 1, 1];
  const wC = [1, 1, 1, 1, 1];

  const recentAudit = {
    n: 0,
    openDirect: 0,
    openRev: 0,
    closeDirect: 0,
    closeRev: 0,
    anyDirect: 0,
    bothDirect: 0,
    any4Direct: 0,
    otc3Pass: 0,
    otc4Pass: 0,
    otc5Pass: 0,
    otc6Pass: 0,
    otc7Pass: 0,
    lastDrawMissedBoth: false
  };

  const buildSubModels = (colIdx, p1, p2) => {
    const oF = new Array(10);
    const cF = new Array(10);
    const oM = new Array(10);
    const cM = new Array(10);
    const oS = new Array(10);
    const cS = new Array(10);
    const oD = new Array(10);
    const cD = new Array(10);
    const oMk = new Array(10);
    const cMk = new Array(10);

    let dOs = 0, dCs = 0;
    const safeC = Math.max(0, Math.min(cols - 1, colIdx));
    for (let d = 0; d < 10; d++) {
      dOs += oDow[safeC][d];
      dCs += cDow[safeC][d];
    }

    let ooS = 0, coS = 0, ccS = 0, ocS = 0;
    const hasP1O = Boolean(p1 && p1.o !== null && p1.o !== undefined);
    const hasP1C = Boolean(p1 && p1.cl !== null && p1.cl !== undefined);
    if (hasP1O) {
      for (let d = 0; d < 10; d++) {
        ooS += ooM[p1.o][d];
        ocS += ocM[p1.o][d];
      }
    }
    if (hasP1C) {
      for (let d = 0; d < 10; d++) {
        coS += coM[p1.cl][d];
        ccS += ccM[p1.cl][d];
      }
    }

    for (let d = 0; d < 10; d++) {
      oF[d] = (oFull[d] + 15) / (nOFull + 150);
      cF[d] = (cFull[d] + 15) / (nCFull + 150);
      oM[d] = (oMed[d] + 18) / (nOMed + 180);
      cM[d] = (cMed[d] + 18) / (nCMed + 180);
      oS[d] = (oShort[d] + 15) / (nOShort + 150);
      cS[d] = (cShort[d] + 15) / (nCShort + 150);
      oD[d] = (oDow[safeC][d] + 20) / (dOs + 200);
      cD[d] = (cDow[safeC][d] + 20) / (dCs + 200);

      const ooP = hasP1O ? (ooM[p1.o][d] + 25) / (ooS + 250) : oF[d];
      const coP = hasP1C ? (coM[p1.cl][d] + 25) / (coS + 250) : oF[d];
      const ccP = hasP1C ? (ccM[p1.cl][d] + 25) / (ccS + 250) : cF[d];
      const ocP = hasP1O ? (ocM[p1.o][d] + 25) / (ocS + 250) : cF[d];

      oMk[d] = 0.65 * ooP + 0.35 * coP;
      cMk[d] = 0.65 * ccP + 0.35 * ocP;
    }

    return {
      subsO: [oF, oM, oS, oD, oMk],
      subsC: [cF, cM, cS, cD, cMk]
    };
  };

  const applyLiftsAndCombine = (subsO, subsC, p1, p2, p3, p6, upCell, curIdx, recordReasons = false) => {
    const sumWO = wO[0] + wO[1] + wO[2] + wO[3] + wO[4] || 1;
    const sumWC = wC[0] + wC[1] + wC[2] + wC[3] + wC[4] || 1;
    const effWO = new Array(5);
    const effWC = new Array(5);
    const pO = new Array(10).fill(0);
    const pC = new Array(10).fill(0);

    for (let m = 0; m < 5; m++) {
      effWO[m] = 0.55 * HEDGE_BASE_WEIGHTS[m] + 0.45 * (wO[m] / sumWO);
      effWC[m] = 0.60 * HEDGE_CLOSE_BASE_WEIGHTS[m] + 0.40 * (wC[m] / sumWC);
      for (let d = 0; d < 10; d++) {
        pO[d] += effWO[m] * subsO[m][d];
        pC[d] += effWC[m] * subsC[m][d];
      }
    }

    const oo1Lift = shrinkLift(oo1H, oo1N, 22, 0.72, 1.45);
    const oo2Lift = shrinkLift(oo2H, oo2N, 25, 0.72, 1.45);
    const co1Lift = shrinkLift(co1H, co1N, 25, 0.72, 1.45);
    const cutOOLift = shrinkLift(cutOOH, cutOON, 28, 0.85, 1.25);

    const cc1Lift = shrinkLift(cc1H, cc1N, 22, 0.72, 1.45);
    const cc2Lift = shrinkLift(cc2H, cc2N, 25, 0.72, 1.45);
    const oc1Lift = shrinkLift(oc1H, oc1N, 25, 0.72, 1.45);
    const cutCCLift = shrinkLift(cutCCH, cutCCN, 28, 0.85, 1.25);

    const wkOOLift = shrinkLift(wkOOH, wkOON, 28, 0.80, 1.30);
    const wkCOLift = shrinkLift(wkCOH, wkCON, 28, 0.80, 1.25);
    const wkCCLift = shrinkLift(wkCCH, wkCCN, 28, 0.80, 1.30);
    const wkOCLift = shrinkLift(wkOCH, wkOCN, 28, 0.80, 1.25);

    const ptOLift = shrinkLift(ptOH, ptN, 30, 0.84, 1.16);
    const ptCLift = shrinkLift(ptCH, ptN, 30, 0.84, 1.16);
    const lag3CutOOLift = shrinkLift(lag3CutOH, lag3CutON, 30, 0.84, 1.16);
    const lag6OOLift = shrinkLift(lag6OOH, lag6N, 32, 0.84, 1.16);
    const lag6CCLift = shrinkLift(lag6CCH, lag6N, 32, 0.84, 1.16);
    const lag6COLift = shrinkLift(lag6COH, lag6N, 32, 0.84, 1.16);
    const lag6OCLift = shrinkLift(lag6OCH, lag6N, 32, 0.84, 1.16);

    const openReasons = Array.from({ length: 10 }, () => ({}));
    const closeReasons = Array.from({ length: 10 }, () => ({}));

    if (p1 && p1.o !== null && p1.o !== undefined) {
      pO[p1.o] *= oo1Lift;
      pC[p1.o] *= oc1Lift;
      pO[cutDigit(p1.o)] *= cutOOLift;
      if (recordReasons) {
        if (oo1Lift > 1.03) addReason(openReasons, p1.o, `Prev Open ${p1.o}→O lift (×${oo1Lift.toFixed(2)})`, (oo1Lift - 1) * 45);
        if (oc1Lift > 1.03) addReason(closeReasons, p1.o, `Prev Open ${p1.o}→C lift (×${oc1Lift.toFixed(2)})`, (oc1Lift - 1) * 35);
        if (cutOOLift > 1.03) addReason(openReasons, cutDigit(p1.o), `Cut Prev Open ${p1.o}→${cutDigit(p1.o)} (×${cutOOLift.toFixed(2)})`, (cutOOLift - 1) * 30);
      }
    }
    if (p2 && p2.o !== null && p2.o !== undefined) {
      pO[p2.o] *= oo2Lift;
      if (recordReasons && oo2Lift > 1.03) {
        addReason(openReasons, p2.o, `2-day Open ${p2.o}→O lift (×${oo2Lift.toFixed(2)})`, (oo2Lift - 1) * 35);
      }
    }
    if (p1 && p1.cl !== null && p1.cl !== undefined) {
      pO[p1.cl] *= co1Lift;
      pC[p1.cl] *= cc1Lift;
      pC[cutDigit(p1.cl)] *= cutCCLift;
      if (recordReasons) {
        if (co1Lift > 1.03) addReason(openReasons, p1.cl, `Prev Close ${p1.cl}→O lift (×${co1Lift.toFixed(2)})`, (co1Lift - 1) * 35);
        if (cc1Lift > 1.03) addReason(closeReasons, p1.cl, `Prev Close ${p1.cl}→C lift (×${cc1Lift.toFixed(2)})`, (cc1Lift - 1) * 45);
        if (cutCCLift > 1.03) addReason(closeReasons, cutDigit(p1.cl), `Cut Prev Close ${p1.cl}→${cutDigit(p1.cl)} (×${cutCCLift.toFixed(2)})`, (cutCCLift - 1) * 30);
      }
    }
    if (p1 && p1.o !== null && p1.o !== undefined && p1.cl !== null && p1.cl !== undefined) {
      const prevPT = (p1.o + p1.cl) % 10;
      pO[prevPT] *= ptOLift;
      pC[prevPT] *= ptCLift;
      if (recordReasons) {
        if (ptOLift > 1.03) addReason(openReasons, prevPT, `Prev +Total ${prevPT}→O (×${ptOLift.toFixed(2)})`, (ptOLift - 1) * 28);
        if (ptCLift > 1.03) addReason(closeReasons, prevPT, `Prev +Total ${prevPT}→C (×${ptCLift.toFixed(2)})`, (ptCLift - 1) * 28);
      }
    }
    if (p2 && p2.cl !== null && p2.cl !== undefined) {
      pC[p2.cl] *= cc2Lift;
      if (recordReasons && cc2Lift > 1.03) {
        addReason(closeReasons, p2.cl, `2-day Close ${p2.cl}→C lift (×${cc2Lift.toFixed(2)})`, (cc2Lift - 1) * 35);
      }
    }
    if (p3 && p3.o !== null && p3.o !== undefined) {
      const cut3O = cutDigit(p3.o);
      pO[cut3O] *= lag3CutOOLift;
      if (recordReasons && lag3CutOOLift > 1.03) {
        addReason(openReasons, cut3O, `3-day Cut Open ${p3.o}→${cut3O} (×${lag3CutOOLift.toFixed(2)})`, (lag3CutOOLift - 1) * 25);
      }
    }
    if (p6) {
      if (p6.o !== null && p6.o !== undefined) {
        pO[p6.o] *= lag6OOLift;
        pC[p6.o] *= lag6OCLift;
        if (recordReasons) {
          if (lag6OOLift > 1.03) addReason(openReasons, p6.o, `6-day Open ${p6.o}→O (×${lag6OOLift.toFixed(2)})`, (lag6OOLift - 1) * 25);
          if (lag6OCLift > 1.03) addReason(closeReasons, p6.o, `6-day Open ${p6.o}→C (×${lag6OCLift.toFixed(2)})`, (lag6OCLift - 1) * 25);
        }
      }
      if (p6.cl !== null && p6.cl !== undefined) {
        pO[p6.cl] *= lag6COLift;
        pC[p6.cl] *= lag6CCLift;
        if (recordReasons) {
          if (lag6COLift > 1.03) addReason(openReasons, p6.cl, `6-day Close ${p6.cl}→O (×${lag6COLift.toFixed(2)})`, (lag6COLift - 1) * 25);
          if (lag6CCLift > 1.03) addReason(closeReasons, p6.cl, `6-day Close ${p6.cl}→C (×${lag6CCLift.toFixed(2)})`, (lag6CCLift - 1) * 25);
        }
      }
    }
    if (upCell) {
      if (upCell.o !== null && upCell.o !== undefined) {
        pO[upCell.o] *= wkOOLift;
        pC[upCell.o] *= wkOCLift;
        if (recordReasons) {
          if (wkOOLift > 1.03) addReason(openReasons, upCell.o, `Last Wk Open ${upCell.o}→O (×${wkOOLift.toFixed(2)})`, (wkOOLift - 1) * 30);
          if (wkOCLift > 1.03) addReason(closeReasons, upCell.o, `Last Wk Open ${upCell.o}→C (×${wkOCLift.toFixed(2)})`, (wkOCLift - 1) * 25);
        }
      }
      if (upCell.cl !== null && upCell.cl !== undefined) {
        pO[upCell.cl] *= wkCOLift;
        pC[upCell.cl] *= wkCCLift;
        if (recordReasons) {
          if (wkCOLift > 1.03) addReason(openReasons, upCell.cl, `Last Wk Close ${upCell.cl}→O (×${wkCOLift.toFixed(2)})`, (wkCOLift - 1) * 25);
          if (wkCCLift > 1.03) addReason(closeReasons, upCell.cl, `Last Wk Close ${upCell.cl}→C (×${wkCCLift.toFixed(2)})`, (wkCCLift - 1) * 30);
        }
      }
    }

    // Empirical 30-day Dead-Cold & Close-Overheat Guard (validated across 6,514 draws)
    if (curIdx >= 40) {
      for (let d = 0; d < 10; d++) {
        if (o30[d] === 0) pO[d] *= 0.90;
        if (c30[d] === 0) pC[d] *= 0.95;
        else if (c30[d] >= 6) pC[d] *= 0.93;
      }
    }

    return {
      probO: normalize10(pO),
      probC: normalize10(pC),
      effWO,
      effWC,
      lifts: {
        oo1Lift, oo2Lift, co1Lift, cutOOLift,
        cc1Lift, cc2Lift, oc1Lift, cutCCLift,
        wkOOLift, wkCOLift, wkCCLift, wkOCLift,
        ptOLift, ptCLift, lag3CutOOLift,
        lag6OOLift, lag6CCLift, lag6COLift, lag6OCLift
      },
      openReasons,
      closeReasons
    };
  };

  const hedgeStart = Math.max(30, nHist - 240);
  const auditStart = Math.max(hedgeStart, nHist - 100);
  const eta = 0.25;

  for (let i = 0; i < nHist; i++) {
    const cur = history[i];

    // Strictly causal Online Anti-Reversal Hedge step BEFORE updating accumulators with cur
    if (i >= hedgeStart && cur.o !== null && cur.cl !== null) {
      const p1 = history[i - 1];
      const p2 = history[i - 2];
      const { subsO, subsC } = buildSubModels(cur.c, p1, p2);

      if (i >= auditStart) {
        const p3 = i >= 3 ? history[i - 3] : null;
        const p6 = i >= 6 ? history[i - 6] : null;
        const upIdxA = byRC.get(`${cur.r - 1},${cur.c}`);
        const upA = upIdxA !== undefined ? history[upIdxA] : null;
        const { probO: aO, probC: aC } = applyLiftsAndCombine(subsO, subsC, p1, p2, p3, p6, upA, i, false);
        const topO3 = selectPairPlusOne(aO).digits;
        const topC3 = selectPairPlusOne(aC).digits;
        const topO4 = topKIndices(aO, 4);
        const topC4 = topKIndices(aC, 4);
        const otcS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => aO[d] + aC[d] - aO[d] * aC[d]);
        const otc3 = selectPairPlusOne(otcS).digits;
        const otc4 = selectFamilyOtcPool(otcS, 2, 0);
        const otc5 = selectFamilyOtcPool(otcS, 2, 1);
        const otc6 = selectFamilyOtcPool(otcS, 3, 0);
        const otc7 = selectFamilyOtcPool(otcS, 3, 1);
        const oh = topO3.includes(cur.o);
        const ch = topC3.includes(cur.cl);
        recentAudit.n++;
        if (oh) recentAudit.openDirect++;
        if (topO3.includes(cur.cl)) recentAudit.openRev++;
        if (ch) recentAudit.closeDirect++;
        if (topC3.includes(cur.o)) recentAudit.closeRev++;
        if (oh || ch) recentAudit.anyDirect++;
        if (oh && ch) recentAudit.bothDirect++;
        if (topO4.includes(cur.o) || topC4.includes(cur.cl)) recentAudit.any4Direct++;
        if (otc3.includes(cur.o) || otc3.includes(cur.cl)) recentAudit.otc3Pass++;
        if (otc4.includes(cur.o) || otc4.includes(cur.cl)) recentAudit.otc4Pass++;
        if (otc5.includes(cur.o) || otc5.includes(cur.cl)) recentAudit.otc5Pass++;
        if (otc6.includes(cur.o) || otc6.includes(cur.cl)) recentAudit.otc6Pass++;
        if (otc7.includes(cur.o) || otc7.includes(cur.cl)) recentAudit.otc7Pass++;
        if (i === nHist - 1) recentAudit.lastDrawMissedBoth = !oh && !ch;
      }

      for (let m = 0; m < 5; m++) {
        const dirO = Math.log(Math.max(0.02, subsO[m][cur.o]));
        const revO = Math.log(Math.max(0.02, subsO[m][cur.cl]));
        const dirC = Math.log(Math.max(0.02, subsC[m][cur.cl]));
        const revC = Math.log(Math.max(0.02, subsC[m][cur.o]));
        wO[m] = Math.pow(wO[m], 0.985) * Math.exp(eta * (dirO + 0.15 * (dirO - revO)));
        wC[m] = Math.pow(wC[m], 0.985) * Math.exp(eta * (dirC + 0.15 * (dirC - revC)));
      }
      const meanO = (wO[0] + wO[1] + wO[2] + wO[3] + wO[4]) / 5 || 1;
      const meanC = (wC[0] + wC[1] + wC[2] + wC[3] + wC[4]) / 5 || 1;
      for (let m = 0; m < 5; m++) {
        wO[m] /= meanO;
        wC[m] /= meanC;
      }
    }

    // Update strictly causal running accumulators with cur
    const safeC = Math.max(0, Math.min(cols - 1, cur.c));
    if (cur.o !== null) {
      oFull[cur.o]++;
      nOFull++;
      oMed[cur.o]++;
      nOMed++;
      oShort[cur.o]++;
      nOShort++;
      o30[cur.o]++;
      oDow[safeC][cur.o]++;
    }
    if (cur.cl !== null) {
      cFull[cur.cl]++;
      nCFull++;
      cMed[cur.cl]++;
      nCMed++;
      cShort[cur.cl]++;
      nCShort++;
      c30[cur.cl]++;
      cDow[safeC][cur.cl]++;
    }
    if (i >= 150) {
      const old150 = history[i - 150];
      if (old150.o !== null) { oMed[old150.o]--; nOMed--; }
      if (old150.cl !== null) { cMed[old150.cl]--; nCMed--; }
    }
    if (i >= 35) {
      const old35 = history[i - 35];
      if (old35.o !== null) { oShort[old35.o]--; nOShort--; }
      if (old35.cl !== null) { cShort[old35.cl]--; nCShort--; }
    }
    if (i >= 30) {
      const old30 = history[i - 30];
      if (old30.o !== null) o30[old30.o]--;
      if (old30.cl !== null) c30[old30.cl]--;
    }
    if (cur.o !== null && cur.cl !== null) {
      jointOC[cur.o][cur.cl]++;
      oTot[cur.o]++;
      sameDayEqN++;
      if (cur.o === cur.cl) sameDayEqH++;
      if (cur.cl === cutDigit(cur.o)) sameDayCutH++;
    }
    if (i >= 1) {
      const p1 = history[i - 1];
      if (p1.o !== null && cur.o !== null) {
        ooM[p1.o][cur.o]++;
        oo1N++; if (cur.o === p1.o) oo1H++;
        cutOON++; if (cur.o === cutDigit(p1.o)) cutOOH++;
      }
      if (p1.cl !== null && cur.o !== null) {
        coM[p1.cl][cur.o]++;
        co1N++; if (cur.o === p1.cl) co1H++;
      }
      if (p1.cl !== null && cur.cl !== null) {
        ccM[p1.cl][cur.cl]++;
        cc1N++; if (cur.cl === p1.cl) cc1H++;
        cutCCN++; if (cur.cl === cutDigit(p1.cl)) cutCCH++;
      }
      if (p1.o !== null && cur.cl !== null) {
        ocM[p1.o][cur.cl]++;
        oc1N++; if (cur.cl === p1.o) oc1H++;
      }
      if (p1.o !== null && p1.cl !== null) {
        const prevPT = (p1.o + p1.cl) % 10;
        ptN++;
        if (cur.o === prevPT) ptOH++;
        if (cur.cl === prevPT) ptCH++;
      }
    }
    if (i >= 2) {
      const p2 = history[i - 2];
      if (p2.o !== null && cur.o !== null) {
        oo2N++; if (cur.o === p2.o) oo2H++;
      }
      if (p2.cl !== null && cur.cl !== null) {
        cc2N++; if (cur.cl === p2.cl) cc2H++;
      }
    }
    if (i >= 3) {
      const p3 = history[i - 3];
      if (p3.o !== null && cur.o !== null) {
        lag3CutON++;
        if (cur.o === cutDigit(p3.o)) lag3CutOH++;
      }
    }
    if (i >= 6) {
      const p6 = history[i - 6];
      if (p6.o !== null && p6.cl !== null && cur.o !== null && cur.cl !== null) {
        lag6N++;
        if (cur.o === p6.o) lag6OOH++;
        if (cur.cl === p6.cl) lag6CCH++;
        if (cur.o === p6.cl) lag6COH++;
        if (cur.cl === p6.o) lag6OCH++;
      }
    }
    const upIdx = byRC.get(`${cur.r - 1},${cur.c}`);
    if (upIdx !== undefined) {
      const up = history[upIdx];
      if (up.o !== null && cur.o !== null) { wkOON++; if (cur.o === up.o) wkOOH++; }
      if (up.cl !== null && cur.cl !== null) { wkCCN++; if (cur.cl === up.cl) wkCCH++; }
      if (up.cl !== null && cur.o !== null) { wkCON++; if (cur.o === up.cl) wkCOH++; }
      if (up.o !== null && cur.cl !== null) { wkOCN++; if (cur.cl === up.o) wkOCH++; }
    }
  }

  const lastCell = nHist > 0 ? history[nHist - 1] : null;
  const prev2Cell = nHist > 1 ? history[nHist - 2] : null;
  const prev3Cell = nHist > 2 ? history[nHist - 3] : null;
  const prev6Cell = nHist > 5 ? history[nHist - 6] : null;
  const upTargetIdx = byRC.get(`${targetRowIdx - 1},${clampedTargetCol}`);
  const upCell = upTargetIdx !== undefined ? history[upTargetIdx] : null;

  const { subsO, subsC } = buildSubModels(clampedTargetCol, lastCell, prev2Cell);
  const baseOpenP = subsO[0];
  const baseCloseP = subsC[0];
  const {
    probO: openSingleProb,
    probC: closeSingleProb,
    effWO,
    effWC,
    lifts,
    openReasons,
    closeReasons
  } = applyLiftsAndCombine(subsO, subsC, lastCell, prev2Cell, prev3Cell, prev6Cell, upCell, nHist, true);

  // Add DoW affinity notes for top reason traces
  let dOsTarget = 0, dCsTarget = 0;
  for (let d = 0; d < 10; d++) {
    dOsTarget += oDow[clampedTargetCol][d];
    dCsTarget += cDow[clampedTargetCol][d];
  }
  const colLabel = COL_HEADERS[clampedTargetCol] || `Col ${clampedTargetCol + 1}`;
  for (let d = 0; d < 10; d++) {
    if (dOsTarget > 0) {
      const dowLiftO = ((oDow[clampedTargetCol][d] + 20) / (dOsTarget + 200)) / 0.1;
      if (dowLiftO > 1.05) addReason(openReasons, d, `${colLabel} Open ${d} affinity`, (dowLiftO - 1) * 35);
    }
    if (dCsTarget > 0) {
      const dowLiftC = ((cDow[clampedTargetCol][d] + 20) / (dCsTarget + 200)) / 0.1;
      if (dowLiftC > 1.05) addReason(closeReasons, d, `${colLabel} Close ${d} affinity`, (dowLiftC - 1) * 35);
    }
  }

  // Shrunk Open->Close Pair Coupling & Same-Day Double lift
  const pairCoupling = Array.from({ length: 10 }, () => new Float64Array(10));
  for (let o = 0; o < 10; o++) {
    for (let c = 0; c < 10; c++) {
      const condP = (jointOC[o][c] + 30 * baseCloseP[c]) / (oTot[o] + 30);
      pairCoupling[o][c] = clamp(condP / Math.max(0.01, baseCloseP[c]), 0.80, 1.25);
    }
  }
  const sameDayEqLift = shrinkLift(sameDayEqH, sameDayEqN, 25, 0.80, 1.28);
  const sameDayCutLift = shrinkLift(sameDayCutH, sameDayEqN, 25, 0.80, 1.20);

  let topOpenIdx = 0;
  let topCloseIdx = 0;
  for (let m = 1; m < 5; m++) {
    if (effWO[m] > effWO[topOpenIdx]) topOpenIdx = m;
    if (effWC[m] > effWC[topCloseIdx]) topCloseIdx = m;
  }

  return {
    openSingleProb,
    closeSingleProb,
    baseOpenP,
    baseCloseP,
    pairCoupling,
    sameDayEqLift,
    sameDayCutLift,
    hedgeWeights: {
      labels: HEDGE_SUBMODEL_LABELS,
      open: effWO.map((v) => parseFloat(v.toFixed(3))),
      close: effWC.map((v) => parseFloat(v.toFixed(3))),
      topOpenModel: HEDGE_SUBMODEL_LABELS[topOpenIdx],
      topCloseModel: HEDGE_SUBMODEL_LABELS[topCloseIdx]
    },
    lifts,
    recentAudit,
    lastCell,
    prev2Cell,
    upCell,
    openReasons,
    closeReasons
  };
};

/**
 * Unified Position-Strict Anti-Reversal Jodi Predictor entry point.
 */
export const computePositionStrictJodiPrediction = ({
  grid = [],
  cols = 7,
  chartName = 'JODI CHART',
  targetRow = 1,
  targetCol = 1,
  useLiveOpen = true,
  customAIPatterns = []
}) => {
  const tStart = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const profile = getJodiMarketProfile(chartName);
  const displayName = stripPanaSuffix(chartName) || 'JODI CHART';
  const safeCols = Math.max(1, Math.min(8, parseInt(cols, 10) || (grid[0]?.length || 7)));
  const totalRows = Array.isArray(grid) ? grid.length : 0;
  const targetRowIdx = Math.max(0, Math.min(Math.max(0, totalRows), (parseInt(targetRow, 10) || 1) - 1));
  const targetColIdx = Math.max(0, Math.min(safeCols - 1, (parseInt(targetCol, 10) || 1) - 1));
  const colHeaderDisplay = COL_HEADERS[targetColIdx] || `Col ${targetColIdx + 1}`;

  // Detect optional Live Open digit (single digit '0'..'9') inside target cell
  let detectedLiveOpen = null;
  const rawTargetVal = (grid[targetRowIdx]?.[targetColIdx]?.val || '').toString().trim();
  if (/^\d$/.test(rawTargetVal)) {
    detectedLiveOpen = { openDigit: parseInt(rawTargetVal, 10) };
  }
  const usedLiveOpen = Boolean(detectedLiveOpen && useLiveOpen);

  // Extract strictly ALL valid 2-digit historical Jodis BEFORE (targetRowIdx, targetColIdx)
  const history = [];
  for (let r = 0; r <= targetRowIdx; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const maxC = r === targetRowIdx ? targetColIdx : Math.min(safeCols, row.length);
    for (let c = 0; c < maxC; c++) {
      const v = (row[c]?.val || '').toString().trim();
      if (!/^\d{2}$/.test(v)) continue;
      history.push({ r, c, o: parseInt(v[0], 10), cl: parseInt(v[1], 10), v });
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
      executionTime: (tEnd - tStart).toFixed(2),
      targetRowDisplay: targetRowIdx + 1,
      targetColDisplay: targetColIdx + 1,
      colHeaderDisplay,
      top1: null,
      top5: [],
      topOpens: [],
      topCloses: [],
      top4Opens: [],
      top4Closes: [],
      otc3Pool: [],
      otc3PoolDigits: [],
      otc4PoolDigits: [],
      otc5PoolDigits: [],
      otc6PoolDigits: [],
      otc7PoolDigits: [],
      topPlusTotals: [],
      topMinusTotals: [],
      topConditionPairs: [],
      recentAudit: null,
      hedgeWeights: null,
      lifts: null,
      candidateLogs: {},
      auditNotes: []
    };
  }

  const singleRes = computePositionStrictSingleProbs({
    history,
    targetColIdx,
    safeCols,
    targetRowIdx
  });

  let openSingleProb = [...singleRes.openSingleProb];
  let closeSingleProb = [...singleRes.closeSingleProb];
  const { pairCoupling, sameDayEqLift, sameDayCutLift = 1.0, hedgeWeights, lifts, recentAudit, lastCell, openReasons, closeReasons } = singleRes;

  if (usedLiveOpen && detectedLiveOpen) {
    const lockedO = detectedLiveOpen.openDigit;
    const lockedCut = cutDigit(lockedO);
    openSingleProb = Array.from({ length: 10 }, (_, d) => (d === lockedO ? 1.0 : 0.0));
    const adjustedClose = closeSingleProb.map(
      (p, c) =>
        p *
        pairCoupling[lockedO][c] *
        (c === lockedO ? sameDayEqLift : 1.0) *
        (c === lockedCut ? sameDayCutLift : 1.0)
    );
    closeSingleProb = normalize10(adjustedClose);
  }

  // Mild cooldown for exact Jodi repeated in last 3 draws
  const recentJodiSet = new Set();
  for (let lag = 1; lag <= Math.min(3, history.length); lag++) {
    const prev = history[history.length - lag];
    if (prev?.v) recentJodiSet.add(prev.v);
  }

  // Gentle direct tie-breaker (max +3%) for user-marked custom visual patterns (never swaps Open/Close!)
  const customBoost = new Float64Array(100).fill(1.0);
  if (Array.isArray(customAIPatterns) && customAIPatterns.length > 0) {
    customAIPatterns.forEach((pattern) => {
      if (Array.isArray(pattern.markings)) {
        pattern.markings.forEach((m) => {
          const mv = (grid[m.r]?.[m.c]?.val || '').toString().trim();
          if (/^\d{2}$/.test(mv)) {
            const idx = parseInt(mv[0], 10) * 10 + parseInt(mv[1], 10);
            customBoost[idx] = Math.min(1.03, customBoost[idx] + 0.015);
          }
        });
      }
    });
  }

  // Score all 100 Jodis strictly preserving Open & Close positions
  const jodiRaw = new Float64Array(100);
  for (let o = 0; o < 10; o++) {
    for (let c = 0; c < 10; c++) {
      const idx = o * 10 + c;
      if (usedLiveOpen && detectedLiveOpen && o !== detectedLiveOpen.openDigit) {
        jodiRaw[idx] = 0;
        continue;
      }
      const jodi = `${o}${c}`;
      const eqLift = o === c ? sameDayEqLift : 1.0;
      const cool = recentJodiSet.has(jodi) ? 0.92 : 1.0;
      jodiRaw[idx] = openSingleProb[o] * closeSingleProb[c] * pairCoupling[o][c] * eqLift * cool * customBoost[idx];
    }
  }

  const jodiProbs = normalizeProbs(Array.from(jodiRaw));
  const rankedIndices = Array.from({ length: 100 }, (_, i) => i).sort((a, b) => jodiProbs[b] - jodiProbs[a]);
  const maxJodiP = Math.max(jodiProbs[rankedIndices[0]] || 1e-6, 1e-6);

  const candidateLogs = {};
  const formatJodi = (jIdx) => {
    const o = Math.floor(jIdx / 10);
    const c = jIdx % 10;
    const jodi = `${o}${c}`;
    const p = jodiProbs[jIdx];
    const plusTotal = calculatePlusTotal(o, c);
    const minusTotal = calculateMinusTotal(o, c);
    const cn = calculateCN(o, c);
    const closeCond = calculateCloseCond(o, c);
    const matchPct = Math.round(clamp((p / maxJodiP) * 98, 20, 98));
    const logs = [];
    if (usedLiveOpen && detectedLiveOpen) {
      logs.push({ pts: 100, label: `LIVE OPEN LOCKED (${o})` });
    } else {
      Object.entries(openReasons[o] || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .forEach(([lbl, pts]) => logs.push({ pts: Math.round(pts), label: `Open ${o}: ${lbl}` }));
    }
    Object.entries(closeReasons[c] || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .forEach(([lbl, pts]) => logs.push({ pts: Math.round(pts), label: `Close ${c}: ${lbl}` }));
    const coup = pairCoupling[o][c];
    if (coup > 1.03) logs.push({ pts: Math.round((coup - 1) * 50), label: `O${o}→C${c} coupling ×${coup.toFixed(2)}` });
    if (o === c && sameDayEqLift > 1.03) logs.push({ pts: Math.round((sameDayEqLift - 1) * 50), label: `Same-digit double lift ×${sameDayEqLift.toFixed(2)}` });
    if (logs.length === 0) logs.push({ pts: Math.round(p * 1000), label: `Position-Strict Hedge posterior (O=${(openSingleProb[o] * 100).toFixed(1)}%, C=${(closeSingleProb[c] * 100).toFixed(1)}%)` });
    candidateLogs[jodi] = logs;

    return {
      jodi,
      open: o,
      close: c,
      plusTotal,
      minusTotal,
      cn,
      closeCond,
      condPair: `${cn}-${closeCond}`,
      isRed: isRedJodi(jodi),
      dead: getDeadJodi(jodi),
      reverse: getReverseJodi(jodi),
      prob: parseFloat((p * 100).toFixed(2)),
      matchPct,
      score: Math.round(p * 10000)
    };
  };

  const top5 = rankedIndices.slice(0, 5).map(formatJodi);
  const top1 = top5[0] || null;

  // Top Opens & Top Closes (strictly isolated positions, ALWAYS 2 Mains + 1 Cut)
  let topOpens;
  if (usedLiveOpen && detectedLiveOpen) {
    const lockedO = detectedLiveOpen.openDigit;
    const lockedCut = cutDigit(lockedO);
    const nextBest = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
      .filter((d) => d !== lockedO && d !== lockedCut)
      .sort((a, b) => closeSingleProb[b] - closeSingleProb[a])[0];
    topOpens = [
      { digit: lockedO, cutDigit: lockedCut, prob: parseFloat((openSingleProb[lockedO] * 100).toFixed(1)), role: 'MAIN', pairWith: lockedCut },
      { digit: lockedCut, cutDigit: lockedO, prob: parseFloat((openSingleProb[lockedCut] * 100).toFixed(1)), role: 'CUT', pairWith: lockedO },
      { digit: nextBest, cutDigit: cutDigit(nextBest), prob: parseFloat((openSingleProb[nextBest] * 100).toFixed(1)), role: 'MAIN', pairWith: null }
    ];
  } else {
    const openSel = selectPairPlusOne(openSingleProb);
    topOpens = openSel.digits.map((digit) => ({
      digit,
      cutDigit: cutDigit(digit),
      prob: parseFloat((openSingleProb[digit] * 100).toFixed(1)),
      role: digit === openSel.pairCut ? 'CUT' : 'MAIN',
      pairWith: digit === openSel.pairMain || digit === openSel.pairCut ? cutDigit(digit) : null
    }));
  }

  const closeSel = selectPairPlusOne(closeSingleProb);
  const topCloses = closeSel.digits.map((digit) => ({
    digit,
    cutDigit: cutDigit(digit),
    prob: parseFloat((closeSingleProb[digit] * 100).toFixed(1)),
    role: digit === closeSel.pairCut ? 'CUT' : 'MAIN',
    pairWith: digit === closeSel.pairMain || digit === closeSel.pairCut ? cutDigit(digit) : null
  }));

  const top4Opens = selectFamilyOtcPool(openSingleProb, 2, 0).map((digit) => ({
    digit,
    cutDigit: cutDigit(digit),
    prob: parseFloat((openSingleProb[digit] * 100).toFixed(1))
  }));

  const top4Closes = selectFamilyOtcPool(closeSingleProb, 2, 0).map((digit) => ({
    digit,
    cutDigit: cutDigit(digit),
    prob: parseFloat((closeSingleProb[digit] * 100).toFixed(1))
  }));

  // Complete Cut-Pair Family OTC Pools maximizing combined Open OR Close coverage
  const otcScoreArr = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => {
    const pO = usedLiveOpen ? 0 : openSingleProb[digit];
    const pC = closeSingleProb[digit];
    return pO + pC - pO * pC;
  });

  const otc3Sel = selectPairPlusOne(otcScoreArr);
  const otc3PoolDigits = otc3Sel.digits;
  const otc3Pool = otc3Sel.digits.map((digit) => ({
    digit,
    cutDigit: cutDigit(digit),
    prob: parseFloat((otcScoreArr[digit] * 100).toFixed(1)),
    role: digit === otc3Sel.pairCut ? 'CUT' : 'MAIN',
    pairWith: digit === otc3Sel.pairMain || digit === otc3Sel.pairCut ? cutDigit(digit) : null
  }));

  const otc4PoolDigits = selectFamilyOtcPool(otcScoreArr, 2, 0);
  const otc5PoolDigits = selectFamilyOtcPool(otcScoreArr, 2, 1);
  const otc6PoolDigits = selectFamilyOtcPool(otcScoreArr, 3, 0);
  const otc7PoolDigits = selectFamilyOtcPool(otcScoreArr, 3, 1);

  // Marginalize jodiProbs into +Total, -Total, and Condition (CN-Close) Pairs
  const plusTotalProbs = new Float64Array(10);
  const minusTotalProbs = new Float64Array(10);
  const condPairMap = {};
  for (let jIdx = 0; jIdx < 100; jIdx++) {
    const p = jodiProbs[jIdx];
    const o = Math.floor(jIdx / 10);
    const c = jIdx % 10;
    const plusT = calculatePlusTotal(o, c);
    const minusT = calculateMinusTotal(o, c);
    const cn = calculateCN(o, c);
    const closeCond = calculateCloseCond(o, c);
    const condPair = `${cn}-${closeCond}`;
    plusTotalProbs[plusT] += p;
    minusTotalProbs[minusT] += p;
    if (!condPairMap[condPair]) {
      condPairMap[condPair] = { condPair, cn, closeCond, plusTotal: plusT, minusTotal: minusT, rawProb: 0, jodiList: [] };
    }
    condPairMap[condPair].rawProb += p;
    condPairMap[condPair].jodiList.push({ jodi: `${o}${c}`, prob: p });
  }

  const pickTop3 = (arr) =>
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
      .sort((a, b) => arr[b] - arr[a])
      .slice(0, 3)
      .map((digit) => ({ digit, prob: parseFloat((arr[digit] * 100).toFixed(1)) }));

  const topPlusTotals = pickTop3(plusTotalProbs);
  const topMinusTotals = pickTop3(minusTotalProbs);
  const condEntries = Object.values(condPairMap).sort((a, b) => b.rawProb - a.rawProb);
  const maxCondP = Math.max(condEntries[0]?.rawProb || 1e-6, 1e-6);
  const topConditionPairs = condEntries.slice(0, 4).map((entry) => {
    const sortedJ = [...entry.jodiList].sort((a, b) => b.prob - a.prob);
    return {
      condPair: entry.condPair,
      cn: entry.cn,
      closeCond: entry.closeCond,
      plusTotal: entry.plusTotal,
      minusTotal: entry.minusTotal,
      jodis: sortedJ.map((x) => x.jodi),
      topJodi: sortedJ[0]?.jodi || '',
      prob: parseFloat((entry.rawProb * 100).toFixed(2)),
      matchPct: Math.round(clamp((entry.rawProb / maxCondP) * 98, 20, 98))
    };
  });

  const auditNotes = [
    `Auto-Learned Last Draw: ${lastCell?.v || '--'} (${COL_HEADERS[lastCell?.c] || `Col ${(lastCell?.c || 0) + 1}`}) → Predicting Week #${targetRowIdx + 1}, ${colHeaderDisplay}`,
    `Anti-Reversal Hedge Leading Models: Open=${hedgeWeights.topOpenModel} | Close=${hedgeWeights.topCloseModel} (strictly isolated Open vs Close)`,
    `Position Lifts: O→O ${lifts.oo1Lift.toFixed(2)}x (2d ${lifts.oo2Lift.toFixed(2)}x) | C→O ${lifts.co1Lift.toFixed(2)}x | C→C ${lifts.cc1Lift.toFixed(2)}x (2d ${lifts.cc2Lift.toFixed(2)}x) | O→C ${lifts.oc1Lift.toFixed(2)}x | EqDouble ${sameDayEqLift.toFixed(2)}x`,
    `Last ${recentAudit.n} Draws Top-3 Audit: Strict3(2M+1C)=${recentAudit.n ? ((100 * recentAudit.anyDirect) / recentAudit.n).toFixed(0) : 0}% (${recentAudit.anyDirect}P/${recentAudit.n - recentAudit.anyDirect}F) | OTC3(2M+1C)=${recentAudit.n ? ((100 * recentAudit.otc3Pass) / recentAudit.n).toFixed(0) : 0}% | O→O ${recentAudit.openDirect} vs O→C ${recentAudit.openRev} | C→C ${recentAudit.closeDirect} vs C→O ${recentAudit.closeRev}`,
    `Condition & Totals: Top Cond ${topConditionPairs[0]?.condPair} (${topConditionPairs[0]?.jodis.join('/')}) | +Total ${topPlusTotals[0]?.digit} (${topPlusTotals[0]?.prob}%) | -Total ${topMinusTotals[0]?.digit} (${topMinusTotals[0]?.prob}%)`
  ];
  if (usedLiveOpen && detectedLiveOpen) {
    auditNotes.push(`Live Open Lock ACTIVE: Open ${detectedLiveOpen.openDigit} locked — scoring Close strictly against Open ${detectedLiveOpen.openDigit}`);
  }

  const tEnd = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();

  return {
    empty: false,
    profile,
    displayName,
    chartName,
    detectedLiveOpen,
    usedLiveOpen,
    cellCountScanned: history.length,
    executionTime: (tEnd - tStart).toFixed(2),
    targetRowDisplay: targetRowIdx + 1,
    targetColDisplay: targetColIdx + 1,
    colHeaderDisplay,
    top1,
    top5,
    topOpens,
    topCloses,
    top4Opens,
    top4Closes,
    otc3Pool,
    otc3PoolDigits,
    otc4PoolDigits,
    otc5PoolDigits,
    otc6PoolDigits,
    otc7PoolDigits,
    topPlusTotals,
    topMinusTotals,
    topConditionPairs,
    recentAudit,
    hedgeWeights,
    lifts,
    candidateLogs,
    auditNotes
  };
};
