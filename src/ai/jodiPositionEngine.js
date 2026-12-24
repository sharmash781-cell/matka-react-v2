// Pure ES module: Position-Strict Anti-Reversal Jodi Engine & Shared Online Hedge Single Predictor
//
// Why this exists:
//   Legacy Jodi predictors mixed cross-position rules (Open->Close, Close->Open),
//   duplicate AnyPairDown/OCPairSum noise, copy-pasted Main Bazar equivalence, and
//   hardcoded "Same Close" bonuses even on markets where Close actually anti-repeats.
//   This engine keeps Open and Close strictly separated, runs a strictly causal
//   Online Anti-Reversal Hedge over 6 smooth sub-models (Full, SlowEWMA, MedEWMA,
//   FastEWMA, DayOfWeek, Markov) combined via Log-Linear Geometric Pooling, and
//   applies 20 shrunk signed lag/cross/cut/weekly/diagonal lifts + 2 cold-drought lifts.

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const RED_PAIR_CUT = { 0: 5, 1: 6, 2: 7, 3: 8, 4: 9, 5: 0, 6: 1, 7: 2, 8: 3, 9: 4 };

export const HEDGE_SUBMODEL_LABELS = ['Full', 'SlowEWMA', 'MedEWMA', 'FastEWMA', 'DayOfWeek', 'Markov'];
const HEDGE_BASE_WEIGHTS = [0.34, 0.16, 0.12, 0.06, 0.14, 0.18];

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

const top3Indices = (probs) =>
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => probs[b] - probs[a]).slice(0, 3);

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

  const ew1O = new Float64Array(10);
  const ew1C = new Float64Array(10);
  let nE1O = 0;
  let nE1C = 0;

  const ew2O = new Float64Array(10);
  const ew2C = new Float64Array(10);
  let nE2O = 0;
  let nE2C = 0;

  const ew3O = new Float64Array(10);
  const ew3C = new Float64Array(10);
  let nE3O = 0;
  let nE3C = 0;

  const oDow = Array.from({ length: cols }, () => new Float64Array(10));
  const cDow = Array.from({ length: cols }, () => new Float64Array(10));

  const ooM = Array.from({ length: 10 }, () => new Float64Array(10));
  const coM = Array.from({ length: 10 }, () => new Float64Array(10));
  const ccM = Array.from({ length: 10 }, () => new Float64Array(10));
  const ocM = Array.from({ length: 10 }, () => new Float64Array(10));

  const jointOC = Array.from({ length: 10 }, () => new Float64Array(10));
  const oTot = new Float64Array(10);

  // 20 scalar signed lag/cross/cut/weekly/diagonal counters + 2 cold-drought + sameDayEq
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
  let oo6H = 0, oo6N = 0;
  let co6H = 0, co6N = 0;
  let cc6H = 0, cc6N = 0;
  let oc6H = 0, oc6N = 0;
  let wk2OOH = 0, wk2OON = 0;
  let wk2CCH = 0, wk2CCN = 0;
  let diagLCC_H = 0, diagLCC_N = 0;
  let diagRCC_H = 0, diagRCC_N = 0;
  const lastSeenO = new Int32Array(10).fill(-1);
  const lastSeenC = new Int32Array(10).fill(-1);
  let coldOH = 0, coldON = 0;
  let coldCH = 0, coldCN = 0;
  let sameDayEqH = 0, sameDayEqN = 0;

  const wO = [1, 1, 1, 1, 1, 1];
  const wC = [1, 1, 1, 1, 1, 1];

  const recentAudit = {
    n: 0,
    openDirect: 0,
    openRev: 0,
    closeDirect: 0,
    closeRev: 0,
    anyDirect: 0,
    bothDirect: 0,
    lastDrawMissedBoth: false
  };

  const buildSubModels = (colIdx, p1) => {
    const oF = new Array(10);
    const cF = new Array(10);
    const o1 = new Array(10);
    const c1 = new Array(10);
    const o2 = new Array(10);
    const c2 = new Array(10);
    const o3 = new Array(10);
    const c3 = new Array(10);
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
      o1[d] = (ew1O[d] + 16) / (nE1O + 160);
      c1[d] = (ew1C[d] + 16) / (nE1C + 160);
      o2[d] = (ew2O[d] + 18) / (nE2O + 180);
      c2[d] = (ew2C[d] + 18) / (nE2C + 180);
      o3[d] = (ew3O[d] + 15) / (nE3O + 150);
      c3[d] = (ew3C[d] + 15) / (nE3C + 150);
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
      subsO: [oF, o1, o2, o3, oD, oMk],
      subsC: [cF, c1, c2, c3, cD, cMk]
    };
  };

  const applyLiftsAndCombine = (subsO, subsC, p1, p2, upCell, p6, up2, dl, dr, curIdx, recordReasons = false) => {
    const sumWO = wO[0] + wO[1] + wO[2] + wO[3] + wO[4] + wO[5] || 1;
    const sumWC = wC[0] + wC[1] + wC[2] + wC[3] + wC[4] + wC[5] || 1;
    const effWO = new Array(6);
    const effWC = new Array(6);
    for (let m = 0; m < 6; m++) {
      effWO[m] = 0.55 * HEDGE_BASE_WEIGHTS[m] + 0.45 * (wO[m] / sumWO);
      effWC[m] = 0.55 * HEDGE_BASE_WEIGHTS[m] + 0.45 * (wC[m] / sumWC);
    }

    const pO = new Array(10);
    const pC = new Array(10);
    for (let d = 0; d < 10; d++) {
      let logO = 0;
      let logC = 0;
      for (let m = 0; m < 6; m++) {
        logO += effWO[m] * Math.log(Math.max(1e-6, subsO[m][d]));
        logC += effWC[m] * Math.log(Math.max(1e-6, subsC[m][d]));
      }
      pO[d] = Math.exp(logO);
      pC[d] = Math.exp(logC);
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

    const oo6Lift = shrinkLift(oo6H, oo6N, 75, 0.86, 1.16);
    const co6Lift = shrinkLift(co6H, co6N, 75, 0.86, 1.16);
    const cc6Lift = shrinkLift(cc6H, cc6N, 75, 0.86, 1.16);
    const oc6Lift = shrinkLift(oc6H, oc6N, 75, 0.86, 1.16);
    const wk2OOLift = shrinkLift(wk2OOH, wk2OON, 75, 0.86, 1.18);
    const wk2CCLift = shrinkLift(wk2CCH, wk2CCN, 75, 0.86, 1.18);
    const diagLCCLift = shrinkLift(diagLCC_H, diagLCC_N, 75, 0.86, 1.16);
    const diagRCCLift = shrinkLift(diagRCC_H, diagRCC_N, 75, 0.86, 1.16);
    const coldOLift = shrinkLift(coldOH, coldON, 100, 0.86, 1.15);
    const coldCLift = shrinkLift(coldCH, coldCN, 100, 0.86, 1.15);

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
    if (p2 && p2.cl !== null && p2.cl !== undefined) {
      pC[p2.cl] *= cc2Lift;
      if (recordReasons && cc2Lift > 1.03) {
        addReason(closeReasons, p2.cl, `2-day Close ${p2.cl}→C lift (×${cc2Lift.toFixed(2)})`, (cc2Lift - 1) * 35);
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
    if (p6) {
      if (p6.o !== null && p6.o !== undefined) {
        pO[p6.o] *= oo6Lift;
        pC[p6.o] *= oc6Lift;
        if (recordReasons) {
          if (oo6Lift > 1.03) addReason(openReasons, p6.o, `Lag-6 Open ${p6.o}→O (×${oo6Lift.toFixed(2)})`, (oo6Lift - 1) * 25);
          if (oc6Lift > 1.03) addReason(closeReasons, p6.o, `Lag-6 Open ${p6.o}→C (×${oc6Lift.toFixed(2)})`, (oc6Lift - 1) * 25);
        }
      }
      if (p6.cl !== null && p6.cl !== undefined) {
        pO[p6.cl] *= co6Lift;
        pC[p6.cl] *= cc6Lift;
        if (recordReasons) {
          if (co6Lift > 1.03) addReason(openReasons, p6.cl, `Lag-6 Close ${p6.cl}→O (×${co6Lift.toFixed(2)})`, (co6Lift - 1) * 25);
          if (cc6Lift > 1.03) addReason(closeReasons, p6.cl, `Lag-6 Close ${p6.cl}→C (×${cc6Lift.toFixed(2)})`, (cc6Lift - 1) * 25);
        }
      }
    }
    if (up2) {
      if (up2.o !== null && up2.o !== undefined) {
        pO[up2.o] *= wk2OOLift;
        if (recordReasons && wk2OOLift > 1.03) {
          addReason(openReasons, up2.o, `2-Wk Open ${up2.o}→O (×${wk2OOLift.toFixed(2)})`, (wk2OOLift - 1) * 25);
        }
      }
      if (up2.cl !== null && up2.cl !== undefined) {
        pC[up2.cl] *= wk2CCLift;
        if (recordReasons && wk2CCLift > 1.03) {
          addReason(closeReasons, up2.cl, `2-Wk Close ${up2.cl}→C (×${wk2CCLift.toFixed(2)})`, (wk2CCLift - 1) * 25);
        }
      }
    }
    if (dl && dl.cl !== null && dl.cl !== undefined) {
      pC[dl.cl] *= diagLCCLift;
      if (recordReasons && diagLCCLift > 1.03) {
        addReason(closeReasons, dl.cl, `Diag-L Close ${dl.cl}→C (×${diagLCCLift.toFixed(2)})`, (diagLCCLift - 1) * 22);
      }
    }
    if (dr && dr.cl !== null && dr.cl !== undefined) {
      pC[dr.cl] *= diagRCCLift;
      if (recordReasons && diagRCCLift > 1.03) {
        addReason(closeReasons, dr.cl, `Diag-R Close ${dr.cl}→C (×${diagRCCLift.toFixed(2)})`, (diagRCCLift - 1) * 22);
      }
    }
    if (curIdx >= 60) {
      for (let d = 0; d < 10; d++) {
        const gO = lastSeenO[d] >= 0 ? curIdx - lastSeenO[d] : 20;
        if (gO >= 17) {
          pO[d] *= coldOLift;
          if (recordReasons && coldOLift > 1.02) {
            addReason(openReasons, d, `17d+ Cold Drought (${gO}d, ×${coldOLift.toFixed(2)})`, (coldOLift - 1) * 25);
          }
        }
        const gC = lastSeenC[d] >= 0 ? curIdx - lastSeenC[d] : 20;
        if (gC >= 17) {
          pC[d] *= coldCLift;
          if (recordReasons && coldCLift > 1.02) {
            addReason(closeReasons, d, `17d+ Cold Drought (${gC}d, ×${coldCLift.toFixed(2)})`, (coldCLift - 1) * 25);
          }
        }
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
        oo6Lift, co6Lift, cc6Lift, oc6Lift,
        wk2OOLift, wk2CCLift, diagLCCLift, diagRCCLift,
        coldOLift, coldCLift
      },
      openReasons,
      closeReasons
    };
  };

  const hedgeStart = Math.max(30, nHist - 240);
  const auditStart = Math.max(hedgeStart, nHist - 20);
  const eta = 0.25;

  for (let i = 0; i < nHist; i++) {
    const cur = history[i];
    const p1 = i >= 1 ? history[i - 1] : null;
    const p2 = i >= 2 ? history[i - 2] : null;
    const p6 = i >= 6 ? history[i - 6] : null;
    const upIdx = byRC.get(`${cur.r - 1},${cur.c}`);
    const up = upIdx !== undefined ? history[upIdx] : null;
    const up2Idx = byRC.get(`${cur.r - 2},${cur.c}`);
    const up2 = up2Idx !== undefined ? history[up2Idx] : null;
    const dlIdx = byRC.get(`${cur.r - 1},${cur.c - 1}`);
    const dl = dlIdx !== undefined ? history[dlIdx] : null;
    const drIdx = byRC.get(`${cur.r - 1},${cur.c + 1}`);
    const dr = drIdx !== undefined ? history[drIdx] : null;

    // Strictly causal Online Anti-Reversal Hedge step BEFORE updating accumulators with cur
    if (i >= hedgeStart && cur.o !== null && cur.cl !== null) {
      const { subsO, subsC } = buildSubModels(cur.c, p1);

      if (i >= auditStart) {
        const { probO: aO, probC: aC } = applyLiftsAndCombine(subsO, subsC, p1, p2, up, p6, up2, dl, dr, i, false);
        const topO3 = top3Indices(aO);
        const topC3 = top3Indices(aC);
        const oh = topO3.includes(cur.o);
        const ch = topC3.includes(cur.cl);
        recentAudit.n++;
        if (oh) recentAudit.openDirect++;
        if (topO3.includes(cur.cl)) recentAudit.openRev++;
        if (ch) recentAudit.closeDirect++;
        if (topC3.includes(cur.o)) recentAudit.closeRev++;
        if (oh || ch) recentAudit.anyDirect++;
        if (oh && ch) recentAudit.bothDirect++;
        if (i === nHist - 1) recentAudit.lastDrawMissedBoth = !oh && !ch;
      }

      let sumWO = 0;
      let sumWC = 0;
      for (let m = 0; m < 6; m++) {
        const dirO = Math.log(Math.max(0.02, subsO[m][cur.o]));
        const revO = Math.log(Math.max(0.02, subsO[m][cur.cl]));
        const dirC = Math.log(Math.max(0.02, subsC[m][cur.cl]));
        const revC = Math.log(Math.max(0.02, subsC[m][cur.o]));
        wO[m] = Math.pow(wO[m], 0.985) * Math.exp(eta * (dirO + 0.15 * (dirO - revO)));
        wC[m] = Math.pow(wC[m], 0.985) * Math.exp(eta * (dirC + 0.15 * (dirC - revC)));
        sumWO += wO[m];
        sumWC += wC[m];
      }
      const meanO = sumWO / 6 || 1;
      const meanC = sumWC / 6 || 1;
      for (let m = 0; m < 6; m++) {
        wO[m] /= meanO;
        wC[m] /= meanC;
      }
    }

    // Update long-drought cold digit counters BEFORE updating lastSeen with cur
    if (i >= 20) {
      for (let d = 0; d < 10; d++) {
        const gO = lastSeenO[d] >= 0 ? i - lastSeenO[d] : 20;
        if (gO >= 17 && cur.o !== null) {
          coldON++;
          if (cur.o === d) coldOH++;
        }
        const gC = lastSeenC[d] >= 0 ? i - lastSeenC[d] : 20;
        if (gC >= 17 && cur.cl !== null) {
          coldCN++;
          if (cur.cl === d) coldCH++;
        }
      }
    }
    if (cur.o !== null) lastSeenO[cur.o] = i;
    if (cur.cl !== null) lastSeenC[cur.cl] = i;

    // Update strictly causal running accumulators with cur
    const safeC = Math.max(0, Math.min(cols - 1, cur.c));
    if (cur.o !== null) {
      oFull[cur.o]++;
      nOFull++;
      for (let d = 0; d < 10; d++) {
        ew1O[d] *= 0.996;
        ew2O[d] *= 0.988;
        ew3O[d] *= 0.955;
      }
      nE1O = nE1O * 0.996 + 1;
      nE2O = nE2O * 0.988 + 1;
      nE3O = nE3O * 0.955 + 1;
      ew1O[cur.o] += 1;
      ew2O[cur.o] += 1;
      ew3O[cur.o] += 1;
      oDow[safeC][cur.o]++;
    }
    if (cur.cl !== null) {
      cFull[cur.cl]++;
      nCFull++;
      for (let d = 0; d < 10; d++) {
        ew1C[d] *= 0.996;
        ew2C[d] *= 0.988;
        ew3C[d] *= 0.955;
      }
      nE1C = nE1C * 0.996 + 1;
      nE2C = nE2C * 0.988 + 1;
      nE3C = nE3C * 0.955 + 1;
      ew1C[cur.cl] += 1;
      ew2C[cur.cl] += 1;
      ew3C[cur.cl] += 1;
      cDow[safeC][cur.cl]++;
    }
    if (cur.o !== null && cur.cl !== null) {
      jointOC[cur.o][cur.cl]++;
      oTot[cur.o]++;
      sameDayEqN++;
      if (cur.o === cur.cl) sameDayEqH++;
    }
    if (p1) {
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
    }
    if (p2) {
      if (p2.o !== null && cur.o !== null) {
        oo2N++; if (cur.o === p2.o) oo2H++;
      }
      if (p2.cl !== null && cur.cl !== null) {
        cc2N++; if (cur.cl === p2.cl) cc2H++;
      }
    }
    if (p6) {
      if (p6.o !== null && cur.o !== null) {
        oo6N++; if (cur.o === p6.o) oo6H++;
      }
      if (p6.cl !== null && cur.o !== null) {
        co6N++; if (cur.o === p6.cl) co6H++;
      }
      if (p6.cl !== null && cur.cl !== null) {
        cc6N++; if (cur.cl === p6.cl) cc6H++;
      }
      if (p6.o !== null && cur.cl !== null) {
        oc6N++; if (cur.cl === p6.o) oc6H++;
      }
    }
    if (up) {
      if (up.o !== null && cur.o !== null) { wkOON++; if (cur.o === up.o) wkOOH++; }
      if (up.cl !== null && cur.cl !== null) { wkCCN++; if (cur.cl === up.cl) wkCCH++; }
      if (up.cl !== null && cur.o !== null) { wkCON++; if (cur.o === up.cl) wkCOH++; }
      if (up.o !== null && cur.cl !== null) { wkOCN++; if (cur.cl === up.o) wkOCH++; }
    }
    if (up2) {
      if (up2.o !== null && cur.o !== null) { wk2OON++; if (cur.o === up2.o) wk2OOH++; }
      if (up2.cl !== null && cur.cl !== null) { wk2CCN++; if (cur.cl === up2.cl) wk2CCH++; }
    }
    if (dl && dl.cl !== null && cur.cl !== null) {
      diagLCC_N++; if (cur.cl === dl.cl) diagLCC_H++;
    }
    if (dr && dr.cl !== null && cur.cl !== null) {
      diagRCC_N++; if (cur.cl === dr.cl) diagRCC_H++;
    }
  }

  const lastCell = nHist > 0 ? history[nHist - 1] : null;
  const prev2Cell = nHist > 1 ? history[nHist - 2] : null;
  const prev6Cell = nHist > 5 ? history[nHist - 6] : null;
  const upTargetIdx = byRC.get(`${targetRowIdx - 1},${clampedTargetCol}`);
  const upCell = upTargetIdx !== undefined ? history[upTargetIdx] : null;
  const up2TargetIdx = byRC.get(`${targetRowIdx - 2},${clampedTargetCol}`);
  const up2Cell = up2TargetIdx !== undefined ? history[up2TargetIdx] : null;
  const dlTargetIdx = byRC.get(`${targetRowIdx - 1},${clampedTargetCol - 1}`);
  const dlCell = dlTargetIdx !== undefined ? history[dlTargetIdx] : null;
  const drTargetIdx = byRC.get(`${targetRowIdx - 1},${clampedTargetCol + 1}`);
  const drCell = drTargetIdx !== undefined ? history[drTargetIdx] : null;

  const { subsO, subsC } = buildSubModels(clampedTargetCol, lastCell);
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
  } = applyLiftsAndCombine(subsO, subsC, lastCell, prev2Cell, upCell, prev6Cell, up2Cell, dlCell, drCell, nHist, true);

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

  let topOpenIdx = 0;
  let topCloseIdx = 0;
  for (let m = 1; m < 6; m++) {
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
      otc4PoolDigits: [],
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
  const { pairCoupling, sameDayEqLift, hedgeWeights, lifts, recentAudit, lastCell, openReasons, closeReasons } = singleRes;

  if (usedLiveOpen && detectedLiveOpen) {
    const lockedO = detectedLiveOpen.openDigit;
    openSingleProb = Array.from({ length: 10 }, (_, d) => (d === lockedO ? 1.0 : 0.0));
    const adjustedClose = closeSingleProb.map((p, c) => p * pairCoupling[lockedO][c] * (c === lockedO ? sameDayEqLift : 1.0));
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

  // Top 3 Opens & Top 3 Closes (strictly isolated positions)
  const topOpens = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    .sort((a, b) => openSingleProb[b] - openSingleProb[a])
    .slice(0, 3)
    .map((digit) => ({
      digit,
      cutDigit: cutDigit(digit),
      prob: parseFloat((openSingleProb[digit] * 100).toFixed(1))
    }));

  const topCloses = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    .sort((a, b) => closeSingleProb[b] - closeSingleProb[a])
    .slice(0, 3)
    .map((digit) => ({
      digit,
      cutDigit: cutDigit(digit),
      prob: parseFloat((closeSingleProb[digit] * 100).toFixed(1))
    }));

  // 4-Digit OTC Pool maximizing combined Open OR Close coverage
  const otc4PoolDigits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    .map((digit) => {
      const pO = usedLiveOpen ? 0 : openSingleProb[digit];
      const pC = closeSingleProb[digit];
      return { digit, score: pO + pC - pO * pC };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((x) => x.digit);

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
    `6-Model Log-Pool Hedge: Leading Open=${hedgeWeights.topOpenModel} | Close=${hedgeWeights.topCloseModel} (strictly isolated Open vs Close)`,
    `Position Lifts: O→O ${lifts.oo1Lift.toFixed(2)}x (2d ${lifts.oo2Lift.toFixed(2)}x) | C→O ${lifts.co1Lift.toFixed(2)}x | C→C ${lifts.cc1Lift.toFixed(2)}x (2d ${lifts.cc2Lift.toFixed(2)}x) | O→C ${lifts.oc1Lift.toFixed(2)}x | EqDouble ${sameDayEqLift.toFixed(2)}x`,
    `Extended Lifts: Lag6 (${lifts.oo6Lift.toFixed(2)}/${lifts.co6Lift.toFixed(2)}/${lifts.cc6Lift.toFixed(2)}/${lifts.oc6Lift.toFixed(2)}) | Wk2 (${lifts.wk2OOLift.toFixed(2)}/${lifts.wk2CCLift.toFixed(2)}) | DiagC (${lifts.diagLCCLift.toFixed(2)}/${lifts.diagRCCLift.toFixed(2)}) | Cold17+ (O ${lifts.coldOLift.toFixed(2)}x / C ${lifts.coldCLift.toFixed(2)}x)`,
    `Last 20 Draws Position Health: Any3=${recentAudit.n ? ((100 * recentAudit.anyDirect) / recentAudit.n).toFixed(0) : 0}% | O→O ${recentAudit.openDirect} vs O→C ${recentAudit.openRev} | C→C ${recentAudit.closeDirect} vs C→O ${recentAudit.closeRev}`,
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
    otc4PoolDigits,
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
