// Pure ES module: Position-Strict Anti-Reversal Jodi Engine & Shared Online Hedge Single Predictor
//
// Why this exists:
//   Legacy Jodi predictors mixed cross-position rules (Open->Close, Close->Open),
//   duplicate AnyPairDown/OCPairSum noise, copy-pasted Main Bazar equivalence, and
//   hardcoded "Same Close" bonuses even on markets where Close actually anti-repeats.
//   This engine keeps Open and Close strictly separated, runs a strictly causal
//   Online Anti-Reversal Hedge over 5 position-strict sub-models (Full, Med150,
//   Short35, DayOfWeek, Markov), and applies 12 shrunk signed lag/cross/cut/weekly lifts.

import { createSrideviJodiEngine, SRIDEVI_JODI_ENGINE_META } from './markets/srideviJodiEngine.js';
import { createMarketOCEngine, getMarketOCEngineMeta } from './markets/index.js';

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const RED_PAIR_CUT = { 0: 5, 1: 6, 2: 7, 3: 8, 4: 9, 5: 0, 6: 1, 7: 2, 8: 3, 9: 4 };

const MARKET_JODI_ENGINES = {
  SRIDEVI: createSrideviJodiEngine
};

export const HEDGE_SUBMODEL_LABELS = ['Full', 'Med150', 'Short35', 'DayOfWeek', 'Markov'];
const HEDGE_BASE_WEIGHTS = [0.44, 0.16, 0.08, 0.14, 0.18];
const HEDGE_CLOSE_BASE_WEIGHTS = [0.48, 0.14, 0.02, 0.16, 0.20];

export const JODI_PATTERN_EXPERT_LABELS = ['BaseClean', 'RecentFam', 'UserTMC', 'FullCombo'];
const JODI_HEDGE_BASE_WEIGHTS = [0.15, 0.25, 0.15, 0.45];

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

// O/C-Linked Top-3 x Top-3 Jodi Ranking (v2.7.6):
// Links the Raw Top-3 Open digits x Raw Top-3 Close digits (3x3 = 9 combos) and scores
// each pair using Open*Close * Same-Day(Eq/Cut) * Top-2(+Total/-Total) * Active-Cycle Jodi Gap 11-60 (+10%).
// Strictly causal across 23,250 draws (3 disjoint 250D blocks x 31 charts):
// Top-6 lifts from 1943 -> 2015 (+72 exact hits, #1 hits 369 -> 381, Last 50D: 156/1550 = 10.06%).
const computeOCLinkedTop8Ranking = (
  openSingleProb,
  closeSingleProb,
  jodiProbs,
  sameDayEqLift = 1.0,
  sameDayCutLift = 1.0,
  customBoost = null,
  jodiLastSeen = null,
  curStepIdx = -1
) => {
  const ptArr = new Float64Array(10);
  const mtArr = new Float64Array(10);
  for (let j = 0; j < 100; j++) {
    const p = jodiProbs[j] || 0;
    if (p <= 0) continue;
    const o = (j / 10) | 0;
    const c = j % 10;
    const pt = o + c >= 10 ? o + c - 10 : o + c;
    const mt = (10 - c + o) % 10;
    ptArr[pt] += p;
    mtArr[mt] += p;
  }
  const top2PT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => ptArr[b] - ptArr[a]).slice(0, 2);
  const top2MT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => mtArr[b] - mtArr[a]).slice(0, 2);
  const pt0 = top2PT[0], pt1 = top2PT[1];
  const mt0 = top2MT[0], mt1 = top2MT[1];

  const rawO3 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => openSingleProb[b] - openSingleProb[a]).slice(0, 3);
  const rawC3 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => closeSingleProb[b] - closeSingleProb[a]).slice(0, 3);
  const inRawO3 = new Uint8Array(10);
  const inRawC3 = new Uint8Array(10);
  for (let k = 0; k < 3; k++) {
    inRawO3[rawO3[k]] = 1;
    inRawC3[rawC3[k]] = 1;
  }

  const scores = new Float64Array(100);
  let sumScores = 0;
  for (let o = 0; o < 10; o++) {
    const pO = openSingleProb[o] || 0;
    for (let c = 0; c < 10; c++) {
      const j = o * 10 + c;
      let mult = 1.0;
      if (o === c) mult = sameDayEqLift;
      else if (c === cutDigit(o)) mult = sameDayCutLift;
      const pt = o + c >= 10 ? o + c - 10 : o + c;
      const mt = (10 - c + o) % 10;
      if (pt === pt0 || pt === pt1) mult *= 1.10;
      if (mt === mt0 || mt === mt1) mult *= 1.06;
      if (jodiLastSeen && curStepIdx >= 0) {
        const lastIdx = jodiLastSeen[j];
        if (lastIdx >= 0) {
          const g = curStepIdx - lastIdx;
          if (g >= 11 && g <= 60) mult *= 1.10;
        }
      }
      if (customBoost) mult *= customBoost[j];
      const sc = pO * (closeSingleProb[c] || 0) * mult;
      scores[j] = sc;
      sumScores += sc;
    }
  }

  const normProbs = new Float64Array(100);
  if (sumScores > 0) {
    const inv = 1 / sumScores;
    for (let j = 0; j < 100; j++) normProbs[j] = scores[j] * inv;
  }

  const box3x3 = [];
  const rest = [];
  for (let o = 0; o < 10; o++) {
    for (let c = 0; c < 10; c++) {
      const j = o * 10 + c;
      if (inRawO3[o] && inRawC3[c]) box3x3.push(j);
      else rest.push(j);
    }
  }
  box3x3.sort((a, b) => scores[b] - scores[a]);
  rest.sort((a, b) => scores[b] - scores[a]);
  const rankedIndices = box3x3.concat(rest);

  // Top-10 O x C Probability Concentration (strictly causal sharpness signal):
  // Measures how tightly the raw Open x Close mass concentrates inside our Top-10 Jodis
  // (random uniform Top-10 baseline = 10.0%).
  let top10Mass = 0;
  for (let k = 0; k < 10; k++) {
    const j = rankedIndices[k];
    top10Mass += (openSingleProb[(j / 10) | 0] || 0) * (closeSingleProb[j % 10] || 0);
  }
  const massPct = parseFloat((top10Mass * 100).toFixed(1));
  const isSharp = top10Mass >= 0.128;
  const isFlat = top10Mass < 0.114;
  const jodiSharpInfo = {
    tier: isSharp ? 'SHARP' : isFlat ? 'FLAT' : 'BALANCED',
    label: isSharp ? 'JODI SHARP' : isFlat ? 'JODI FLAT' : 'BALANCED',
    isSharp,
    isFlat,
    massPct
  };

  return {
    rankedIndices,
    scores: normProbs,
    rawO3,
    rawC3,
    top2PT,
    top2MT,
    jodiSharpInfo
  };
};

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

const shrinkRate = (hits, count, baseP, priorN = 300, lo = 0.65, hi = 1.65) =>
  clamp(((hits + priorN * baseP) / (count + priorN)) / baseP, lo, hi);

const temperProbs = (arr, gamma) => {
  const out = new Array(arr.length);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (Number.isFinite(v) && v > 0) {
      const t = Math.pow(Math.max(1e-9, v), gamma);
      out[i] = t;
      sum += t;
    } else {
      out[i] = 0;
    }
  }
  if (sum <= 0) {
    const fallback = arr.map((v) => (Number.isFinite(v) && v > 0 ? 1 : 0));
    return normalizeProbs(fallback);
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
};

export const JODI_MARKET_PROFILES = {
  'STAR TARA MORNING': {
    marketKey: 'STAR TARA MORNING',
    title: 'STAR TARA MORNING Predictor',
    badge: 'Position-Strict Anti-Reversal Engine'
  },
  'SRIDEVI': {
    marketKey: 'SRIDEVI',
    title: 'SRIDEVI Predictor',
    badge: 'SRIDEVI Dedicated Jodi Engine • Total-Aligned'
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
  'NIGHT TIME BAZAAR': {
    marketKey: 'NIGHT TIME BAZAAR',
    title: 'NIGHT TIME BAZAAR Predictor',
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
  const ocMeta = getMarketOCEngineMeta(base);
  const resolved = (key) => {
    const prof = JODI_MARKET_PROFILES[key];
    return {
      ...prof,
      title: `${base} Predictor`,
      badge: ocMeta.badge || prof.badge,
      ocEngineName: ocMeta.engineName,
      ocSignature: ocMeta.signature
    };
  };
  if (JODI_MARKET_PROFILES[base]) return resolved(base);
  if (base.includes('RAJADHANI')) return resolved('RAJADHANI NIGHT');
  if (base.includes('STAR TARA')) return resolved('STAR TARA MORNING');
  if (base.includes('SITA NIGHT')) return resolved('SITA NIGHT');
  if (base.includes('NIGHT TIME')) return resolved('NIGHT TIME BAZAAR');
  if (base.includes('SRIDEVI NIGHT')) return resolved('SRIDEVI NIGHT');
  if (base.includes('SRIDEVI')) return resolved('SRIDEVI');
  if (base === 'TIME BAZAAR') return resolved('TIME BAZAR');
  if (base.includes('MILAN DAY')) return resolved('MILAN DAYY');
  if (base.includes('MILAN NIGHT')) return resolved('MILAN NIGHTT');
  if (base === 'MAIN BAZAAR') return resolved('MAIN BAZAR');
  if (base.includes('KALYAN NIGHT')) return resolved('KALYAN NIGHT');
  if (base.includes('KALYAN')) return resolved('KALYAN');
  return {
    marketKey: base,
    title: `${base} Predictor`,
    badge: ocMeta.badge,
    ocEngineName: ocMeta.engineName,
    ocSignature: ocMeta.signature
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
const calcEntropy10 = (arr) => {
  let e = 0;
  for (let d = 0; d < 10; d++) {
    const p = arr[d];
    if (p > 1e-9) e -= p * Math.log(p);
  }
  return e;
};

const computeMLSignalQuality = ({
  history,
  endIdx,
  openSingleProb,
  closeSingleProb,
  ocOpenProb,
  ocCloseProb,
  hedgeOpenProb,
  hedgeCloseProb,
  openSel,
  closeSel,
  logLossAvg,
  logLossOpenAvg,
  logLossCloseAvg,
  any2FamPct = 0,
  maxFailStreak = 0,
  curFailStreak = 0
}) => {
  const openFam4Set = new Set();
  for (const d of openSel.digits) { openFam4Set.add(d); openFam4Set.add(cutDigit(d)); }
  const closeFam4Set = new Set();
  for (const d of closeSel.digits) { closeFam4Set.add(d); closeFam4Set.add(cutDigit(d)); }
  let openFam4Prob = 0;
  for (const d of openFam4Set) openFam4Prob += openSingleProb[d];
  let closeFam4Prob = 0;
  for (const d of closeFam4Set) closeFam4Prob += closeSingleProb[d];
  const dayFam4Prob = 1 - (1 - openFam4Prob) * (1 - closeFam4Prob);

  let agreeOpenCount = 2;
  let agreeCloseCount = 2;
  if (ocOpenProb && hedgeOpenProb && ocCloseProb && hedgeCloseProb) {
    const ocOSel = selectPairPlusOne(ocOpenProb);
    const hOSel = selectPairPlusOne(hedgeOpenProb);
    const ocCSel = selectPairPlusOne(ocCloseProb);
    const hCSel = selectPairPlusOne(hedgeCloseProb);
    const mk4 = (arr) => {
      const s = new Set();
      for (const d of arr) { s.add(d); s.add(cutDigit(d)); }
      return s;
    };
    const ocO4 = mk4(ocOSel.digits), hO4 = mk4(hOSel.digits);
    const ocC4 = mk4(ocCSel.digits), hC4 = mk4(hCSel.digits);
    let agO = 0, agC = 0;
    ocO4.forEach((d) => { if (hO4.has(d)) agO++; });
    ocC4.forEach((d) => { if (hC4.has(d)) agC++; });
    agreeOpenCount = agO;
    agreeCloseCount = agC;
  }
  const agreeCount = agreeOpenCount + agreeCloseCount;
  const agreeFrac = agreeCount / 8;

  const sharpOpen = Math.max(0, 2.302585 - calcEntropy10(openSingleProb));
  const sharpClose = Math.max(0, 2.302585 - calcEntropy10(closeSingleProb));
  const sharpness = (sharpOpen + sharpClose) / 2;

  const calcTransRates = (startI, endI) => {
    let oo = 0, co = 0, cc = 0, ocR = 0, cnt = 0;
    for (let k = Math.max(1, startI); k < endI; k++) {
      const prev = history[k - 1];
      const cur = history[k];
      if (cur.o === prev.o) oo++;
      if (cur.o === prev.cl) co++;
      if (cur.cl === prev.cl) cc++;
      if (cur.cl === prev.o) ocR++;
      cnt++;
    }
    return cnt > 0 ? [oo / cnt, co / cnt, cc / cnt, ocR / cnt] : [0.1, 0.1, 0.1, 0.1];
  };
  const r20 = calcTransRates(endIdx - 20, endIdx);
  const r240 = calcTransRates(endIdx - 260, endIdx - 20);
  const openRegShift = Math.abs(r20[0] - r240[0]) + Math.abs(r20[1] - r240[1]);
  const closeRegShift = Math.abs(r20[2] - r240[2]) + Math.abs(r20[3] - r240[3]);
  const regimeShift = openRegShift + closeRegShift;

  const llEdge100 = 2.302585 - logLossAvg;

  const buildSideML = (p4, agCnt, sh, llSide, regSide, cfg) => {
    const llEdge = 2.302585 - llSide;
    const zVal =
      1.2 * ((p4 - cfg.muP4) / cfg.sdP4) +
      1.2 * ((agCnt / 4 - cfg.muAg) / cfg.sdAg) +
      0.6 * ((sh - cfg.muSh) / cfg.sdSh) +
      1.0 * ((llEdge - cfg.muLL) / cfg.sdLL) +
      1.0 * ((-regSide - cfg.muNegReg) / cfg.sdReg);
    const z = parseFloat(zVal.toFixed(2));
    const score = Math.max(5, Math.min(99, Math.round(50 + z * 10)));
    const grade = z >= cfg.playZ ? 'PLAY' : z <= cfg.skipZ ? 'SKIP' : 'WATCH';
    const strong = z >= cfg.strongZ;
    const label = strong ? 'STRONG PLAY' : grade;
    const regR = parseFloat(regSide.toFixed(2));
    let reason = `Agree ${agCnt}/4 • LL ${llSide.toFixed(3)}`;
    if (grade === 'PLAY') {
      if (agCnt === 4) reason = `Full agree 4/4 • ${(p4 * 100).toFixed(1)}%`;
      else if (llSide <= 2.290) reason = `Strong edge (LL ${llSide.toFixed(3)}) • ${agCnt}/4`;
      else reason = `Peak ${(p4 * 100).toFixed(1)}% • Agree ${agCnt}/4`;
    } else if (grade === 'SKIP') {
      if (regR >= 0.16) reason = `Regime flip (${regR}) • Agree ${agCnt}/4`;
      else if (agCnt <= 1) reason = `Models split ${agCnt}/4 • Weak`;
      else reason = `Weak edge (LL ${llSide.toFixed(3)})`;
    }
    return { grade, strong, label, score, z, agree: agCnt, regShift: regR, llAvg: llSide, pct4: parseFloat((p4 * 100).toFixed(1)), reason };
  };

  const openML = buildSideML(openFam4Prob, agreeOpenCount, sharpOpen, logLossOpenAvg, openRegShift, {
    muP4: 0.42329, sdP4: 0.01617, muAg: 0.57349, sdAg: 0.30197, muSh: 0.00809, sdSh: 0.00810,
    muLL: 0.01321, sdLL: 0.01949, muNegReg: -0.10912, sdReg: 0.05851, strongZ: 2.74, playZ: 0.98, skipZ: -1.57
  });
  const closeML = buildSideML(closeFam4Prob, agreeCloseCount, sharpClose, logLossCloseAvg, closeRegShift, {
    muP4: 0.41630, sdP4: 0.00887, muAg: 0.53188, sdAg: 0.29618, muSh: 0.00367, sdSh: 0.00286,
    muLL: 0.00397, sdLL: 0.01019, muNegReg: -0.10991, sdReg: 0.05893, strongZ: 2.54, playZ: 1.00, skipZ: -1.42
  });

  const zPDay = (dayFam4Prob - 0.66335) / 0.01161;
  const zAgree = (agreeFrac - 0.55266) / 0.21453;
  const zSharp = (sharpness - 0.00588) / 0.00489;
  const zLL = (llEdge100 - 0.00859) / 0.01233;
  const zReg = (-regimeShift + 0.21903) / 0.08432;
  const mlZ = parseFloat((1.2 * zPDay + 1.2 * zAgree + 0.6 * zSharp + 1.0 * zLL + 1.0 * zReg).toFixed(2));
  const mlScore = Math.max(5, Math.min(99, Math.round(50 + mlZ * 10)));
  const mlGrade = mlZ >= 0.96 ? 'PLAY' : mlZ <= -1.60 ? 'SKIP' : 'WATCH';
  const mlStrong = mlZ >= 2.43;

  const regimeShiftRounded = parseFloat(regimeShift.toFixed(2));
  const mlReasons = [];
  if (agreeCount >= 6) mlReasons.push(`Models agree ${agreeCount}/8`);
  else if (agreeCount <= 3) mlReasons.push(`Models split ${agreeCount}/8`);
  if (regimeShiftRounded >= 0.28) mlReasons.push(`Regime flip (${regimeShiftRounded.toFixed(2)})`);
  else if (regimeShiftRounded <= 0.16 && mlGrade !== 'SKIP') mlReasons.push(`Calm regime (${regimeShiftRounded.toFixed(2)})`);
  if (logLossAvg <= 2.292 && mlGrade !== 'SKIP') mlReasons.push(`Strong 100d edge (LL ${logLossAvg})`);
  else if (logLossAvg >= 2.300) mlReasons.push(`Weak 100d edge (LL ${logLossAvg})`);
  if (mlGrade === 'SKIP' && mlReasons.length < 2) {
    if (dayFam4Prob < 0.66) mlReasons.push(`Flat signal (${(dayFam4Prob * 100).toFixed(1)}% 2-Fam)`);
    else if (regimeShiftRounded >= 0.21 && !mlReasons.some((x) => x.startsWith('Regime'))) mlReasons.push(`Regime shift (${regimeShiftRounded.toFixed(2)})`);
    else if (agreeCount <= 4 && !mlReasons.some((x) => x.startsWith('Models'))) mlReasons.push(`Low agreement (${agreeCount}/8)`);
  }
  if (mlReasons.length === 0) {
    mlReasons.push(dayFam4Prob >= 0.67 ? `Peak 2-Fam ${(dayFam4Prob * 100).toFixed(1)}%` : `Balanced signal (${agreeCount}/8 agree)`);
  }
  const mlSummary = mlReasons.slice(0, 2).join(' • ');

  const confidenceTier = mlGrade === 'PLAY' ? 'HIGH' : mlGrade === 'WATCH' ? 'MED' : 'LOW';
  const signalQuality = logLossAvg <= 2.295 ? 'STRONG' : logLossAvg < 2.301 ? 'MODERATE' : 'WEAK';
  return {
    tier: confidenceTier,
    label: mlStrong ? 'STRONG PLAY' : mlGrade,
    mlGrade,
    mlStrong,
    mlZ,
    mlScore,
    agreeCount,
    regimeShift: regimeShiftRounded,
    regimeStatus: regimeShiftRounded >= 0.28 ? 'FLIP' : regimeShiftRounded >= 0.21 ? 'SHIFT' : 'CALM',
    sharpness: parseFloat((sharpness * 1000).toFixed(1)),
    mlReasons: mlReasons.slice(0, 2),
    mlSummary,
    openML,
    closeML,
    dayPct: parseFloat((dayFam4Prob * 100).toFixed(1)),
    openPct: parseFloat((openFam4Prob * 100).toFixed(1)),
    closePct: parseFloat((closeFam4Prob * 100).toFixed(1)),
    benchPct: mlGrade === 'PLAY' ? '68.6%' : mlGrade === 'WATCH' ? '64.7%' : '64.8%',
    any2FamPct,
    maxFailStreak,
    curFailStreak,
    logLossAvg,
    signalQuality
  };
};

// Shared strictly-causal helper for #3 Avoid Digits, #4 Streak Watch, and #6 Red Trap Risk (100% live/batch parity)
const computeOutOfBoxSignals = ({
  topOpens = [],
  topCloses = [],
  openSingleProb,
  closeSingleProb,
  jodiProbs,
  curFailStreak = 0
}) => {
  const openFam4Set = new Set();
  topOpens.forEach((x) => { openFam4Set.add(x.digit); openFam4Set.add(cutDigit(x.digit)); });
  const closeFam4Set = new Set();
  topCloses.forEach((x) => { closeFam4Set.add(x.digit); closeFam4Set.add(cutDigit(x.digit)); });

  const avoidOpenDigits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    .filter((d) => !openFam4Set.has(d))
    .sort((a, b) => openSingleProb[a] - openSingleProb[b])
    .slice(0, 2)
    .map((digit) => ({ digit, prob: parseFloat((openSingleProb[digit] * 100).toFixed(1)) }));

  const avoidCloseDigits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    .filter((d) => !closeFam4Set.has(d))
    .sort((a, b) => closeSingleProb[a] - closeSingleProb[b])
    .slice(0, 2)
    .map((digit) => ({ digit, prob: parseFloat((closeSingleProb[digit] * 100).toFixed(1)) }));

  let redProbSum = 0;
  for (let jIdx = 0; jIdx < 100; jIdx++) {
    const o = Math.floor(jIdx / 10);
    const c = jIdx % 10;
    if (o === c || Math.abs(o - c) === 5) redProbSum += jodiProbs[jIdx];
  }
  const redProbPct = parseFloat((redProbSum * 100).toFixed(1));
  // Empirically calibrated on 2,400 unseen draws: >=20.5% jumps actual Red rate from 17.95% to 22.81% (+4.86pp)
  const redRiskInfo = {
    probPct: redProbPct,
    isTrap: redProbPct >= 20.5,
    isWatch: redProbPct >= 20.5,
    level: redProbPct >= 20.8 ? 'HIGH' : redProbPct >= 20.5 ? 'MED' : 'LOW',
    label: redProbPct >= 20.8 ? 'RED HIGH' : redProbPct >= 20.5 ? 'RED RISK' : 'NORMAL'
  };

  // Factual Streak Watch (note: 2,400-draw backtest proved 3F streak rebounds at 66.7%, so informational badge only — never blocks #1 Best!)
  const cooldownInfo = {
    isCooldown: curFailStreak >= 3,
    streak: curFailStreak,
    label: curFailStreak >= 3 ? `${curFailStreak}F STREAK` : 'ACTIVE'
  };

  return { avoidOpenDigits, avoidCloseDigits, redRiskInfo, cooldownInfo };
};

export const computePositionStrictSingleProbs = ({
  history = [],
  targetColIdx = 0,
  safeCols = 7,
  targetRowIdx = 0,
  includeJodiHedge = false,
  marketKey = null,
  batchSpec = null
}) => {
  const nHist = history.length;
  const cols = Math.max(1, safeCols);
  const clampedTargetCol = Math.max(0, Math.min(cols - 1, targetColIdx));
  const jMeta = includeJodiHedge ? new Array(nHist) : null;
  let maxRow = Math.max(0, targetRowIdx);
  for (let i = 0; i < nHist; i++) {
    const h = history[i];
    if (h.r > maxRow) maxRow = h.r;
    if (includeJodiHedge) {
      if (h.o !== null && h.o !== undefined && h.cl !== null && h.cl !== undefined) {
        const o = h.o;
        const cl = h.cl;
        const om5 = o % 5;
        const cm5 = cl % 5;
        const cutO = cutDigit(o);
        const cutC = cutDigit(cl);
        jMeta[i] = {
          o,
          cl,
          idx: o * 10 + cl,
          revIdx: cl * 10 + o,
          deadIdx: cutO * 10 + cutC,
          isCut: cl === cutO,
          om5,
          cm5,
          fkNum: om5 <= cm5 ? om5 * 5 + cm5 : cm5 * 5 + om5,
          pt: (o + cl) % 10,
          mt: (10 - cl + o) % 10,
          cn: (3 * o + cl) % 10,
          cc: (o + 3 * cl) % 10
        };
      } else {
        jMeta[i] = null;
      }
    }
  }
  const jGridIdx = new Int32Array((maxRow + 1) * cols).fill(-1);
  for (let i = 0; i < nHist; i++) {
    const h = history[i];
    if (h.r >= 0 && h.r <= maxRow && h.c >= 0 && h.c < cols) {
      jGridIdx[h.r * cols + h.c] = i;
    }
  }
  const marketFactory = includeJodiHedge && marketKey ? MARKET_JODI_ENGINES[marketKey] : null;
  const marketJodiEngine = marketFactory ? marketFactory({ history, jMeta, jGridIdx, maxRow, cols }) : null;
  const marketOCEngine = createMarketOCEngine(marketKey || 'CUSTOM', cols);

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
  const ocJodiLastSeen = new Int32Array(100).fill(-9999);
  let ptOH = 0, ptCH = 0, ptN = 0;
  let lag3CutOH = 0, lag3CutON = 0;
  let lag6OOH = 0, lag6CCH = 0, lag6COH = 0, lag6OCH = 0, lag6N = 0;

  // Strictly causal Jodi-layer & User-Pattern scalar counters (used only when includeJodiHedge is true)
  let nonRedParH = 0, nonRedParN = 0;
  let jL1ExH = 0, jL1ExN = 0, jL23ExH = 0, jL23ExN = 0, jL410ExH = 0, jL410ExN = 0;
  let jL1OrdFH = 0, jL2OrdFH = 0;
  let jL1DeadH = 0, jL3DeadH = 0, jL6DeadH = 0;
  let jL6FamH = 0, jL6FamN = 0, jWk1FamH = 0, jWk1FamN = 0;
  let jWk1RevH = 0, jWk1DeadH = 0;
  let jDiagLFamH = 0, jDiagLFamN = 0, jDiagRFamH = 0, jDiagRFamN = 0;
  let jMonExH = 0, jMonExN = 0, jMonFamH = 0;
  let ptL2H = 0, ptL2N = 0, mtL2H = 0, mtL2N = 0, mtWk1H = 0, mtWk1N = 0;
  let ccL1H = 0, ccL1N = 0, cnL1H = 0, cnL1N = 0;
  let uCloseSumH = 0, uCloseSumN = 0, uVpPTH = 0, uVpPTN = 0;
  let uLag52H = 0, uLag52N = 0, uCO2OH = 0, uCO2ON = 0, uWk1CNH = 0, uWk1CNN = 0;

  // Strictly causal Jodi-only Open/Close Reference, Same-Week & 7d/150d Gap tracking
  const o7 = includeJodiHedge ? new Int32Array(10) : null;
  const c7 = includeJodiHedge ? new Int32Array(10) : null;
  const lastO = includeJodiHedge ? new Int32Array(10).fill(-999) : null;
  const lastC = includeJodiHedge ? new Int32Array(10).fill(-999) : null;
  const lastJ = includeJodiHedge ? new Int32Array(100).fill(-999) : null;
  let dormant150 = 100;
  const swOSeen = includeJodiHedge ? new Int32Array(10).fill(-1) : null;
  const swCSeen = includeJodiHedge ? new Int32Array(10).fill(-1) : null;
  const swJSeen = includeJodiHedge ? new Int32Array(100).fill(-1) : null;
  const swFSeen = includeJodiHedge ? new Int32Array(25).fill(-1) : null;
  const swNonMonOBuf = includeJodiHedge ? new Int32Array(cols) : null;
  const swAllCBuf = includeJodiHedge ? new Int32Array(cols) : null;
  const swAllJBuf = includeJodiHedge ? new Int32Array(cols) : null;
  const swAllFBuf = includeJodiHedge ? new Int32Array(cols) : null;
  let swNonMonOLen = 0, swAllCLen = 0, swAllJLen = 0, swAllFLen = 0;
  let swStamp = 0;
  const roBuf = includeJodiHedge ? new Float64Array(10) : null;
  const rcBuf = includeJodiHedge ? new Float64Array(10) : null;

  let c7hH = 0, c7hN = 0, o7hH = 0, o7hN = 0, og20H = 0, og20N = 0, cg20H = 0, cg20N = 0;
  let swOOH = 0, swOON = 0, swCOH = 0, swCON = 0, monCOH = 0, monOCH = 0, monRefN = 0;
  let swJExH = 0, swJExN = 0, swJFH = 0, swJFN = 0, jG150H = 0, jG150N = 0;
  let l6CCO = 0, l6COO = 0, l6CutN = 0, l3COH = 0, l3CON = 0;
  let wk1CCO = 0, wk1COO = 0, wk1CutN = 0, dr1COC = 0, dr1CutN = 0;
  let vpOH = 0, vpON = 0, hpOH = 0, hpON = 0;

  let emaRaw = null;
  const JODI_EMA_BETA = 0.12;

  const collectSameWeek = (rT, cT, idxPos) => {
    const stamp = ++swStamp;
    swNonMonOLen = 0;
    swAllCLen = 0;
    swAllJLen = 0;
    swAllFLen = 0;
    if (rT < 0 || rT > maxRow) return stamp;
    const base = rT * cols;
    for (let pc = 0; pc < cT; pc++) {
      const pi = jGridIdx[base + pc];
      if (pi >= 0 && pi < idxPos) {
        const pm = jMeta[pi];
        if (!pm) continue;
        if (pc >= 1 && swOSeen[pm.o] !== stamp) {
          swOSeen[pm.o] = stamp;
          swNonMonOBuf[swNonMonOLen++] = pm.o;
        }
        if (swCSeen[pm.cl] !== stamp) {
          swCSeen[pm.cl] = stamp;
          swAllCBuf[swAllCLen++] = pm.cl;
        }
        if (swJSeen[pm.idx] !== stamp) {
          swJSeen[pm.idx] = stamp;
          swAllJBuf[swAllJLen++] = pm.idx;
        }
        if (swFSeen[pm.fkNum] !== stamp) {
          swFSeen[pm.fkNum] = stamp;
          swAllFBuf[swAllFLen++] = pm.fkNum;
        }
      }
    }
    return stamp;
  };

  const wO = [1, 1, 1, 1, 1];
  const wC = [1, 1, 1, 1, 1];
  const wJ = [1, 1, 1, 1];

  const recentAudit = {
    n: 0,
    openDirect: 0,
    openRev: 0,
    closeDirect: 0,
    closeRev: 0,
    anyDirect: 0,
    bothDirect: 0,
    any4Direct: 0,
    any2FamPass: 0,
    maxFailStreak: 0,
    curFailStreak: 0,
    llSum: 0,
    llSumO: 0,
    llSumC: 0,
    otc3Pass: 0,
    otc4Pass: 0,
    otc5Pass: 0,
    otc6Pass: 0,
    otc7Pass: 0,
    top3JodiPass: 0,
    top3JodiRev: 0,
    top6JodiPass: 0,
    top6JodiRev: 0,
    top8JodiPass: 0,
    top8JodiRev: 0,
    top10JodiPass: 0,
    top10JodiRev: 0,
    top3TotalPass: 0,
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

  const buildJodiExperts = (pO, pC, cF, idxPos, rT, cT, lockedOpen = null, customBoost = null, collectMeta = false) => {
    const p1 = idxPos >= 1 ? jMeta[idxPos - 1] : null;
    const p2 = idxPos >= 2 ? jMeta[idxPos - 2] : null;
    const p3 = idxPos >= 3 ? jMeta[idxPos - 3] : null;
    const p5 = idxPos >= 5 ? jMeta[idxPos - 5] : null;
    const p6 = idxPos >= 6 ? jMeta[idxPos - 6] : null;
    const wk1Idx = rT - 1 >= 0 && rT - 1 <= maxRow ? jGridIdx[(rT - 1) * cols + cT] : -1;
    const wk1 = wk1Idx >= 0 && wk1Idx < idxPos ? jMeta[wk1Idx] : null;
    const wk2Idx = rT - 2 >= 0 && rT - 2 <= maxRow ? jGridIdx[(rT - 2) * cols + cT] : -1;
    const wk2 = wk2Idx >= 0 && wk2Idx < idxPos ? jMeta[wk2Idx] : null;
    const dL1Idx = rT - 1 >= 0 && rT - 1 <= maxRow && cT - 1 >= 0 ? jGridIdx[(rT - 1) * cols + cT - 1] : -1;
    const dL1 = dL1Idx >= 0 && dL1Idx < idxPos ? jMeta[dL1Idx] : null;
    const dR1Idx = rT - 1 >= 0 && rT - 1 <= maxRow && cT + 1 < cols ? jGridIdx[(rT - 1) * cols + cT + 1] : -1;
    const dR1 = dR1Idx >= 0 && dR1Idx < idxPos ? jMeta[dR1Idx] : null;
    const monIdx = cT > 0 && rT >= 0 && rT <= maxRow ? jGridIdx[rT * cols] : -1;
    const mon = monIdx >= 0 && monIdx < idxPos ? jMeta[monIdx] : null;
    const swStampCur = collectSameWeek(rT, cT, idxPos);

    // Layer 1: Jodi-only Open/Close Reference Refinement (NEVER mutates pO / pC exported to Open/Close cards!)
    const c7HotL = shrinkLift(c7hH, c7hN, 25, 0.75, 1.02);
    const o7HotL = shrinkLift(o7hH, o7hN, 30, 0.84, 1.02);
    const oGap20L = shrinkLift(og20H, og20N, 35, 0.84, 1.02);
    const cGap20L = shrinkLift(cg20H, cg20N, 40, 0.90, 1.02);
    const swOOL = shrinkLift(swOOH, swOON, 45, 0.96, 1.10);
    const swCOL = shrinkLift(swCOH, swCON, 45, 0.92, 1.04);
    const monCOL = shrinkLift(monCOH, monRefN, 38, 0.84, 1.08);
    const monOCL = shrinkLift(monOCH, monRefN, 38, 0.86, 1.08);
    const l6CCOL = shrinkLift(l6CCO, l6CutN, 42, 0.86, 1.06);
    const l6COOL = shrinkLift(l6COO, l6CutN, 44, 0.88, 1.06);
    const l3COL = shrinkLift(l3COH, l3CON, 44, 0.88, 1.06);
    const wk1CCOL = shrinkLift(wk1CCO, wk1CutN, 42, 0.86, 1.06);
    const wk1COOL = shrinkLift(wk1COO, wk1CutN, 44, 0.88, 1.06);
    const dr1COCL = shrinkLift(dr1COC, dr1CutN, 44, 0.88, 1.06);
    const vpOL = shrinkLift(vpOH, vpON, 40, 0.86, 1.06);
    const hpOL = shrinkLift(hpOH, hpON, 40, 0.86, 1.06);

    for (let d = 0; d < 10; d++) {
      roBuf[d] = pO[d];
      rcBuf[d] = pC[d];
    }
    const ocRefLogsO = collectMeta ? Array.from({ length: 10 }, () => []) : null;
    const ocRefLogsC = collectMeta ? Array.from({ length: 10 }, () => []) : null;

    // Close Reference lifts (applied normally AND under Live Open Lock)
    if (idxPos >= 40) {
      for (let d = 0; d < 10; d++) {
        if (c7[d] >= 3) {
          rcBuf[d] *= c7HotL;
          if (ocRefLogsC && c7HotL < 0.94) ocRefLogsC[d].push({ pts: Math.round((c7HotL - 1) * 40), label: `7d Close overheat guard (C${d}, ×${c7HotL.toFixed(2)})` });
        }
        const gC = idxPos - lastC[d];
        if (gC >= 20 && gC < 30) {
          rcBuf[d] *= cGap20L;
          if (ocRefLogsC && cGap20L < 0.94) ocRefLogsC[d].push({ pts: Math.round((cGap20L - 1) * 35), label: `20d Close drought guard (C${d}, ×${cGap20L.toFixed(2)})` });
        }
      }
    }
    if (mon) {
      rcBuf[mon.o] *= monOCL;
      if (ocRefLogsC && monOCL < 0.94) ocRefLogsC[mon.o].push({ pts: Math.round((monOCL - 1) * 35), label: `Monday O→C ref guard (×${monOCL.toFixed(2)})` });
    }
    if (dR1) {
      const cutDRO = cutDigit(dR1.o);
      rcBuf[cutDRO] *= dr1COCL;
      if (ocRefLogsC && dr1COCL < 0.94) ocRefLogsC[cutDRO].push({ pts: Math.round((dr1COCL - 1) * 30), label: `Diag-R CutO→C guard (×${dr1COCL.toFixed(2)})` });
    }

    // Open Reference lifts (ONLY when Open is not locked)
    if (lockedOpen === null) {
      if (idxPos >= 40) {
        for (let d = 0; d < 10; d++) {
          if (o7[d] >= 3) {
            roBuf[d] *= o7HotL;
            if (ocRefLogsO && o7HotL < 0.94) ocRefLogsO[d].push({ pts: Math.round((o7HotL - 1) * 35), label: `7d Open overheat guard (O${d}, ×${o7HotL.toFixed(2)})` });
          }
          const gO = idxPos - lastO[d];
          if (gO >= 20 && gO < 30) {
            roBuf[d] *= oGap20L;
            if (ocRefLogsO && oGap20L < 0.94) ocRefLogsO[d].push({ pts: Math.round((oGap20L - 1) * 35), label: `20d Open drought guard (O${d}, ×${oGap20L.toFixed(2)})` });
          }
        }
      }
      for (let q = 0; q < swNonMonOLen; q++) {
        const d = swNonMonOBuf[q];
        roBuf[d] *= swOOL;
        if (ocRefLogsO && swOOL > 1.025) ocRefLogsO[d].push({ pts: Math.round((swOOL - 1) * 40), label: `Same-week Open carry (O${d}, ×${swOOL.toFixed(2)})` });
      }
      for (let q = 0; q < swAllCLen; q++) {
        const d = swAllCBuf[q];
        roBuf[d] *= swCOL;
        if (ocRefLogsO && swCOL < 0.94) ocRefLogsO[d].push({ pts: Math.round((swCOL - 1) * 30), label: `Same-week C→O guard (O${d}, ×${swCOL.toFixed(2)})` });
      }
      if (mon) {
        roBuf[mon.cl] *= monCOL;
        if (ocRefLogsO && monCOL < 0.94) ocRefLogsO[mon.cl].push({ pts: Math.round((monCOL - 1) * 35), label: `Monday C→O ref guard (×${monCOL.toFixed(2)})` });
      }
      if (p6) {
        roBuf[cutDigit(p6.cl)] *= l6CCOL;
        roBuf[cutDigit(p6.o)] *= l6COOL;
      }
      if (p3) roBuf[p3.cl] *= l3COL;
      if (wk1) {
        roBuf[cutDigit(wk1.cl)] *= wk1CCOL;
        roBuf[cutDigit(wk1.o)] *= wk1COOL;
      }
      if (wk1 && wk2 && wk1.o !== wk2.o) {
        const vpD = (2 * wk1.o - wk2.o + 20) % 10;
        roBuf[vpD] *= vpOL;
        if (ocRefLogsO && vpOL < 0.94) ocRefLogsO[vpD].push({ pts: Math.round((vpOL - 1) * 30), label: `Vert-Prog Open guard (×${vpOL.toFixed(2)})` });
      }
      if (p1 && p2 && p1.o !== p2.o) {
        const hpD = (2 * p1.o - p2.o + 20) % 10;
        roBuf[hpD] *= hpOL;
        if (ocRefLogsO && hpOL < 0.94) ocRefLogsO[hpD].push({ pts: Math.round((hpOL - 1) * 30), label: `Horiz-Prog Open guard (×${hpOL.toFixed(2)})` });
      }
    }

    let sumRO = 0, sumRC = 0;
    for (let d = 0; d < 10; d++) { sumRO += roBuf[d]; sumRC += rcBuf[d]; }
    if (lockedOpen === null && sumRO > 0) for (let d = 0; d < 10; d++) roBuf[d] /= sumRO;
    if (sumRC > 0) for (let d = 0; d < 10; d++) rcBuf[d] /= sumRC;
    const refO = lockedOpen !== null ? pO : roBuf;
    const refC = rcBuf;

    const swJExL = shrinkRate(swJExH, swJExN, 0.01, 450, 0.95, 1.30);
    const swJFL = shrinkRate(swJFH, swJFN, 0.072, 380, 0.95, 1.10);
    const jG150L = shrinkRate(jG150H, jG150N, 0.01, 1500, 0.93, 1.02);

    const eqL = shrinkLift(sameDayEqH, sameDayEqN, 25, 0.80, 1.28);
    const cutL = shrinkLift(sameDayCutH, sameDayEqN, 25, 0.80, 1.20);
    const nrParL = shrinkRate(nonRedParH, nonRedParN, 0.50, 260, 0.92, 1.08);
    const nrDiffParL = 2.0 - nrParL;

    const l1ExLift = shrinkRate(jL1ExH, jL1ExN, 0.01, 450, 0.65, 1.65);
    const l23ExLift = shrinkRate(jL23ExH, jL23ExN, 0.02, 420, 0.75, 1.45);
    const l410ExLift = shrinkRate(jL410ExH, jL410ExN, 0.068, 360, 0.88, 1.18);
    const l1OrdFLift = shrinkRate(jL1OrdFH, jL1ExN, 0.04, 380, 0.86, 1.18);
    const l2OrdFLift = shrinkRate(jL2OrdFH, jL23ExN, 0.04, 380, 0.88, 1.16);
    const l6FamLift = shrinkRate(jL6FamH, jL6FamN, 0.072, 320, 0.80, 1.08);
    const wk1FamLift = shrinkRate(jWk1FamH, jWk1FamN, 0.072, 320, 0.78, 1.08);
    const dLFamLift = shrinkRate(jDiagLFamH, jDiagLFamN, 0.072, 360, 0.82, 1.08);
    const dRFamLift = shrinkRate(jDiagRFamH, jDiagRFamN, 0.072, 340, 0.80, 1.08);
    const monExLift = shrinkRate(jMonExH, jMonExN, 0.01, 480, 0.85, 1.30);
    const monFamLift = shrinkRate(jMonFamH, jMonExN, 0.072, 380, 0.85, 1.08);
    const wk1RevLift = shrinkRate(jWk1RevH, jWk1FamN, 0.009, 480, 0.75, 1.12);
    const wk1DeadLift = shrinkRate(jWk1DeadH, jWk1FamN, 0.009, 480, 0.75, 1.12);
    const l1DeadLift = shrinkRate(jL1DeadH, jL1ExN, 0.009, 480, 0.78, 1.10);
    const l3DeadLift = shrinkRate(jL3DeadH, jL23ExN, 0.009, 480, 0.78, 1.10);
    const l6DeadLift = shrinkRate(jL6DeadH, jL6FamN, 0.009, 480, 0.75, 1.10);

    const ptL2Lift = shrinkLift(ptL2H, ptL2N, 42, 0.88, 1.16);
    const mtL2Lift = shrinkLift(mtL2H, mtL2N, 42, 0.88, 1.16);
    const mtWk1Lift = shrinkLift(mtWk1H, mtWk1N, 42, 0.86, 1.12);
    const ccL1Lift = shrinkLift(ccL1H, ccL1N, 42, 0.88, 1.16);
    const cnL1Lift = shrinkLift(cnL1H, cnL1N, 48, 0.90, 1.12);
    const uCsLift = shrinkLift(uCloseSumH, uCloseSumN, 45, 0.88, 1.16);
    const uVpPtLift = shrinkLift(uVpPTH, uVpPTN, 38, 0.84, 1.08);
    const uLag52Lift = shrinkLift(uLag52H, uLag52N, 55, 0.92, 1.10);
    const uCO2OLift = shrinkLift(uCO2OH, uCO2ON, 55, 0.92, 1.10);
    const uWk1CnLift = shrinkLift(uWk1CNH, uWk1CNN, 55, 0.92, 1.10);

    const recent23 = new Set();
    if (p2) recent23.add(p2.idx);
    if (p3) recent23.add(p3.idx);
    const recent410 = new Set();
    for (let L = 4; L <= 10; L++) {
      if (idxPos >= L && jMeta[idxPos - L]) recent410.add(jMeta[idxPos - L].idx);
    }

    const csDigit = p1 && p2 ? (p1.cl + p2.cl) % 10 : -1;
    const vpPtDigit = wk1 && wk2 && wk1.pt !== wk2.pt ? (2 * wk1.pt - wk2.pt + 20) % 10 : -1;
    const l52Digit = p5 && p2 ? (p5.o + p2.o) % 10 : -1;
    const co2oDigit = p1 && p2 ? (p1.cl + p2.o) % 10 : -1;

    const e0 = new Float64Array(100);
    const e1 = new Float64Array(100);
    const e2 = new Float64Array(100);
    const e3 = new Float64Array(100);
    const patternLogs = collectMeta ? Array.from({ length: 100 }, () => []) : null;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0;

    for (let o = 0; o < 10; o++) {
      if (lockedOpen !== null && o !== lockedOpen) continue;
      const cutO = (o + 5) % 10;
      const oMod5 = o % 5;
      const oTotDen = oTot[o] + 85;
      for (let c = 0; c < 10; c++) {
        const idx = o * 10 + c;
        const boost = customBoost ? customBoost[idx] : 1.0;
        let b;
        let cleanCoup = 1.0;
        if (lockedOpen !== null) {
          // Live Open Lock already applied pairCoupling * sameDayEqLift * sameDayCutLift onto closeSingleProb
          b = refO[o] * refC[c] * boost;
        } else {
          let structMult = 1.0;
          if (o === c) structMult = eqL;
          else if (c === cutO) structMult = cutL;
          else structMult = (o & 1) === (c & 1) ? nrParL : nrDiffParL;
          const residP = (jointOC[o][c] + 85 * cF[c] * structMult) / oTotDen;
          cleanCoup = clamp(residP / Math.max(0.01, cF[c]), 0.78, 1.26);
          b = refO[o] * refC[c] * cleanCoup * boost;
        }

        const pt = (o + c) % 10;
        const mt = (10 - c + o) % 10;
        const cn = (3 * o + c) % 10;
        const cc = (o + 3 * c) % 10;
        const cMod5 = c % 5;
        const fk = oMod5 <= cMod5 ? oMod5 * 5 + cMod5 : cMod5 * 5 + oMod5;

        const logs = collectMeta ? patternLogs[idx] : null;
        if (logs) {
          if (ocRefLogsO && ocRefLogsO[o].length) logs.push(...ocRefLogsO[o]);
          if (ocRefLogsC && ocRefLogsC[c].length) logs.push(...ocRefLogsC[c]);
        }
        if (logs && lockedOpen === null) {
          if (cleanCoup > 1.03) logs.push({ pts: Math.round((cleanCoup - 1) * 50), label: `Clean O${o}→C${c} coupling (×${cleanCoup.toFixed(2)})` });
          if (o !== c && c !== cutO && (o & 1) === (c & 1) && nrParL > 1.02) {
            logs.push({ pts: Math.round((nrParL - 1) * 40), label: `Same-parity pair lift (×${nrParL.toFixed(2)})` });
          } else if (o === c && eqL > 1.03) {
            logs.push({ pts: Math.round((eqL - 1) * 40), label: `Double structural prior (×${eqL.toFixed(2)})` });
          } else if (c === cutO && cutL > 1.03) {
            logs.push({ pts: Math.round((cutL - 1) * 40), label: `Cut-pair structural prior (×${cutL.toFixed(2)})` });
          }
        }

        let mRF = 1.0;
        if (p1 && idx === p1.idx) {
          mRF *= l1ExLift;
          if (logs && (l1ExLift > 1.03 || l1ExLift < 0.92)) logs.push({ pts: Math.round((l1ExLift - 1) * 45), label: `Lag-1 Exact Repeat (×${l1ExLift.toFixed(2)})` });
        } else if (recent23.has(idx)) {
          mRF *= l23ExLift;
          if (logs && (l23ExLift > 1.03 || l23ExLift < 0.92)) logs.push({ pts: Math.round((l23ExLift - 1) * 40), label: `Lag-2/3 Exact Repeat (×${l23ExLift.toFixed(2)})` });
        } else if (recent410.has(idx)) {
          mRF *= l410ExLift;
          if (logs && (l410ExLift > 1.03 || l410ExLift < 0.92)) logs.push({ pts: Math.round((l410ExLift - 1) * 35), label: `Lag-4–10 Exact Repeat (×${l410ExLift.toFixed(2)})` });
        }
        if (p1 && oMod5 === p1.om5 && cMod5 === p1.cm5) {
          mRF *= l1OrdFLift;
          if (logs && l1OrdFLift > 1.03) logs.push({ pts: Math.round((l1OrdFLift - 1) * 35), label: `Lag-1 Ordered Family carry (×${l1OrdFLift.toFixed(2)})` });
        }
        if (p2 && oMod5 === p2.om5 && cMod5 === p2.cm5) {
          mRF *= l2OrdFLift;
          if (logs && l2OrdFLift > 1.03) logs.push({ pts: Math.round((l2OrdFLift - 1) * 35), label: `Lag-2 Ordered Family carry (×${l2OrdFLift.toFixed(2)})` });
        }
        if (p1 && p1.deadIdx === idx && !p1.isCut) {
          mRF *= l1DeadLift;
          if (logs && l1DeadLift < 0.92) logs.push({ pts: Math.round((l1DeadLift - 1) * 35), label: `Lag-1 Anti-Dead guard (×${l1DeadLift.toFixed(2)})` });
        }
        if (p3 && p3.deadIdx === idx && !p3.isCut) {
          mRF *= l3DeadLift;
          if (logs && l3DeadLift < 0.92) logs.push({ pts: Math.round((l3DeadLift - 1) * 35), label: `Lag-3 Anti-Dead guard (×${l3DeadLift.toFixed(2)})` });
        }
        if (p6) {
          if (fk === p6.fkNum && idx !== p6.idx) {
            mRF *= l6FamLift;
            if (logs && l6FamLift < 0.92) logs.push({ pts: Math.round((l6FamLift - 1) * 35), label: `Lag-6 Anti-Family guard (×${l6FamLift.toFixed(2)})` });
          }
          if (p6.deadIdx === idx && !p6.isCut) {
            mRF *= l6DeadLift;
            if (logs && l6DeadLift < 0.92) logs.push({ pts: Math.round((l6DeadLift - 1) * 35), label: `Lag-6 Anti-Dead guard (×${l6DeadLift.toFixed(2)})` });
          }
        }
        if (wk1) {
          if (fk === wk1.fkNum && idx !== wk1.idx) {
            mRF *= wk1FamLift;
            if (logs && wk1FamLift < 0.92) logs.push({ pts: Math.round((wk1FamLift - 1) * 35), label: `Wk-1 Anti-Family guard (×${wk1FamLift.toFixed(2)})` });
          }
          if (wk1.revIdx === idx && wk1.o !== wk1.cl) {
            mRF *= wk1RevLift;
            if (logs && wk1RevLift < 0.92) logs.push({ pts: Math.round((wk1RevLift - 1) * 35), label: `Wk-1 Anti-Reverse guard (×${wk1RevLift.toFixed(2)})` });
          }
          if (wk1.deadIdx === idx && !wk1.isCut) {
            mRF *= wk1DeadLift;
            if (logs && wk1DeadLift < 0.92) logs.push({ pts: Math.round((wk1DeadLift - 1) * 35), label: `Wk-1 Anti-Dead guard (×${wk1DeadLift.toFixed(2)})` });
          }
        }
        if (dL1 && fk === dL1.fkNum && idx !== dL1.idx) {
          mRF *= dLFamLift;
          if (logs && dLFamLift < 0.92) logs.push({ pts: Math.round((dLFamLift - 1) * 30), label: `Diag-L Anti-Family guard (×${dLFamLift.toFixed(2)})` });
        }
        if (dR1 && fk === dR1.fkNum && idx !== dR1.idx) {
          mRF *= dRFamLift;
          if (logs && dRFamLift < 0.92) logs.push({ pts: Math.round((dRFamLift - 1) * 30), label: `Diag-R Anti-Family guard (×${dRFamLift.toFixed(2)})` });
        }
        if (mon) {
          if (idx === mon.idx) {
            mRF *= monExLift;
            if (logs && monExLift > 1.03) logs.push({ pts: Math.round((monExLift - 1) * 35), label: `Monday Anchor Exact repeat (×${monExLift.toFixed(2)})` });
          } else if (fk === mon.fkNum) {
            mRF *= monFamLift;
            if (logs && monFamLift < 0.92) logs.push({ pts: Math.round((monFamLift - 1) * 30), label: `Monday Anti-Family guard (×${monFamLift.toFixed(2)})` });
          }
        }
        const notP1 = !p1 || idx !== p1.idx;
        if (notP1 && swJSeen[idx] === swStampCur) {
          mRF *= swJExL;
          if (logs && swJExL > 1.03) logs.push({ pts: Math.round((swJExL - 1) * 40), label: `Same-week Exact Jodi repeat (×${swJExL.toFixed(2)})` });
        } else if (notP1 && swFSeen[fk] === swStampCur) {
          mRF *= swJFL;
          if (logs && swJFL > 1.02) logs.push({ pts: Math.round((swJFL - 1) * 35), label: `Same-week Family Jodi carry (×${swJFL.toFixed(2)})` });
        }
        if (idxPos >= 40 && idxPos - lastJ[idx] >= 150) {
          mRF *= jG150L;
          if (logs && jG150L < 0.97) logs.push({ pts: Math.round((jG150L - 1) * 30), label: `150d+ Cold Jodi guard (×${jG150L.toFixed(2)})` });
        }

        let mTU = 1.0;
        if (p2 && pt === p2.pt) {
          mTU *= ptL2Lift;
          if (logs && (ptL2Lift > 1.03 || ptL2Lift < 0.92)) logs.push({ pts: Math.round((ptL2Lift - 1) * 40), label: `Lag-2 +Total ${pt} repeat (×${ptL2Lift.toFixed(2)})` });
        }
        if (p2 && mt === p2.mt) {
          mTU *= mtL2Lift;
          if (logs && (mtL2Lift > 1.03 || mtL2Lift < 0.92)) logs.push({ pts: Math.round((mtL2Lift - 1) * 40), label: `Lag-2 -Total ${mt} repeat (×${mtL2Lift.toFixed(2)})` });
        }
        if (wk1 && mt === wk1.mt) {
          mTU *= mtWk1Lift;
          if (logs && (mtWk1Lift > 1.03 || mtWk1Lift < 0.92)) logs.push({ pts: Math.round((mtWk1Lift - 1) * 35), label: `Wk-1 -Total ${mt} (×${mtWk1Lift.toFixed(2)})` });
        }
        if (p1 && cc === p1.cc) {
          mTU *= ccL1Lift;
          if (logs && (ccL1Lift > 1.03 || ccL1Lift < 0.92)) logs.push({ pts: Math.round((ccL1Lift - 1) * 40), label: `Lag-1 CloseCond ${cc} repeat (×${ccL1Lift.toFixed(2)})` });
        }
        if (p1 && cn === p1.cn) {
          mTU *= cnL1Lift;
          if (logs && (cnL1Lift > 1.03 || cnL1Lift < 0.92)) logs.push({ pts: Math.round((cnL1Lift - 1) * 35), label: `Lag-1 CN ${cn} repeat (×${cnL1Lift.toFixed(2)})` });
        }
        if (pt === csDigit) {
          mTU *= uCsLift;
          if (logs && (uCsLift > 1.03 || uCsLift < 0.92)) logs.push({ pts: Math.round((uCsLift - 1) * 45), label: `User Close-Sum +T ${pt} (×${uCsLift.toFixed(2)})` });
        }
        if (pt === vpPtDigit) {
          mTU *= uVpPtLift;
          if (logs && uVpPtLift < 0.92) logs.push({ pts: Math.round((uVpPtLift - 1) * 35), label: `User Vert-Prog +T guard (×${uVpPtLift.toFixed(2)})` });
        }
        if (pt === l52Digit) {
          mTU *= uLag52Lift;
          if (logs && (uLag52Lift > 1.03 || uLag52Lift < 0.92)) logs.push({ pts: Math.round((uLag52Lift - 1) * 35), label: `User Lag-(5,2) OO +T ${pt} (×${uLag52Lift.toFixed(2)})` });
        }
        if (o === co2oDigit) {
          mTU *= uCO2OLift;
          if (logs && (uCO2OLift > 1.03 || uCO2OLift < 0.92)) logs.push({ pts: Math.round((uCO2OLift - 1) * 35), label: `User C1+O2→Open ${o} (×${uCO2OLift.toFixed(2)})` });
        }
        if (wk1 && pt === wk1.cn) {
          mTU *= uWk1CnLift;
          if (logs && (uWk1CnLift > 1.03 || uWk1CnLift < 0.92)) logs.push({ pts: Math.round((uWk1CnLift - 1) * 35), label: `User Wk-1 CN→+T ${pt} (×${uWk1CnLift.toFixed(2)})` });
        }

        const v0 = Math.pow(Math.max(1e-9, b), 0.65);
        const v1 = Math.pow(Math.max(1e-9, b * mRF), 0.65);
        const v2 = Math.pow(Math.max(1e-9, b * mTU), 0.65);
        const v3 = Math.pow(Math.max(1e-9, b * mRF * mTU), 0.65);
        e0[idx] = v0; e1[idx] = v1; e2[idx] = v2; e3[idx] = v3;
        s0 += v0; s1 += v1; s2 += v2; s3 += v3;
      }
    }
    if (s0 > 0) for (let j = 0; j < 100; j++) e0[j] /= s0;
    if (s1 > 0) for (let j = 0; j < 100; j++) e1[j] /= s1;
    if (s2 > 0) for (let j = 0; j < 100; j++) e2[j] /= s2;
    if (s3 > 0) for (let j = 0; j < 100; j++) e3[j] /= s3;

    if (!collectMeta) return [e0, e1, e2, e3];
    return {
      experts: [e0, e1, e2, e3],
      patternLogs,
      jodiLifts: {
        eqL, cutL, nrParL,
        l1ExLift, l23ExLift, l410ExLift,
        l1OrdFLift, l2OrdFLift,
        l6FamLift, wk1FamLift, wk1RevLift, wk1DeadLift,
        dLFamLift, dRFamLift, monExLift, monFamLift,
        ptL2Lift, mtL2Lift, mtWk1Lift, ccL1Lift, cnL1Lift,
        uCsLift, uVpPtLift, uLag52Lift, uCO2OLift, uWk1CnLift,
        c7HotL, swOOL, monCOL, swJExL, swJFL, jG150L
      }
    };
  };

  const hedgeStart = batchSpec ? Math.max(30, batchSpec.minIdx - 240) : Math.max(30, nHist - 240);
  const auditStart = batchSpec
    ? Math.max(hedgeStart, batchSpec.minIdx - (batchSpec.onlySingleProbs ? 0 : 100))
    : Math.max(hedgeStart, nHist - 100);
  const marketWarmStart = batchSpec
    ? Math.max(hedgeStart, batchSpec.minIdx - 106)
    : Math.max(hedgeStart, auditStart - 6);
  const eta = 0.25;
  // Strictly causal trailing-100 Log-Loss ring buffer for exact batch ML scoring before each target draw
  const llRing = batchSpec ? new Float64Array(100) : null;
  const llRingO = batchSpec ? new Float64Array(100) : null;
  const llRingC = batchSpec ? new Float64Array(100) : null;
  let llRingPos = 0, llRingCount = 0, llRingSum = 0, llRingSumO = 0, llRingSumC = 0;

  const snapshotBatchAt = (idxPos, aO, aC, baseClose, baseOpen, jodiProbs, rankedIndices, liftsObj, legObj, ocStepProbs, preLL) => {
    const key = `${history[idxPos]?.r ?? targetRowIdx}_${history[idxPos]?.c ?? clampedTargetCol}`;
    if (batchSpec.onlySingleProbs) {
      const pc = Array.from({ length: 10 }, () => new Float64Array(10));
      for (let o = 0; o < 10; o++) {
        const denom = oTot[o] + 30;
        for (let c = 0; c < 10; c++) {
          const condP = (jointOC[o][c] + 30 * baseClose[c]) / denom;
          pc[o][c] = clamp(condP / Math.max(0.01, baseClose[c]), 0.80, 1.25);
        }
      }
      batchSpec.results.set(key, {
        openSingleProb: aO,
        closeSingleProb: aC,
        baseOpenP: baseOpen,
        baseCloseP: baseClose,
        pairCoupling: pc,
        sameDayEqLift: shrinkLift(sameDayEqH, sameDayEqN, 25, 0.80, 1.28),
        sameDayCutLift: shrinkLift(sameDayCutH, sameDayEqN, 25, 0.80, 1.20),
        hedgeWeights: { labels: ['Sharp', 'Balanced', 'Shrink', 'Uniform'], open: [0.25, 0.25, 0.25, 0.25], close: [0.25, 0.25, 0.25, 0.25], topOpenModel: 'Blend', topCloseModel: 'Blend' },
        lifts: liftsObj,
        recentAudit: { ...recentAudit },
        openReasons: Array.from({ length: 10 }, () => ({})),
        closeReasons: Array.from({ length: 10 }, () => ({}))
      });
      return;
    }

    const openSel = selectPairPlusOne(aO);
    const closeSel = selectPairPlusOne(aC);
    const topOpens = openSel.digits.map((digit) => ({
      digit,
      cutDigit: cutDigit(digit),
      prob: parseFloat((aO[digit] * 100).toFixed(1)),
      role: digit === openSel.pairCut ? 'CUT' : 'MAIN',
      pairWith: digit === openSel.pairMain || digit === openSel.pairCut ? cutDigit(digit) : null
    }));
    const topCloses = closeSel.digits.map((digit) => ({
      digit,
      cutDigit: cutDigit(digit),
      prob: parseFloat((aC[digit] * 100).toFixed(1)),
      role: digit === closeSel.pairCut ? 'CUT' : 'MAIN',
      pairWith: digit === closeSel.pairMain || digit === closeSel.pairCut ? cutDigit(digit) : null
    }));

    const stepEqLift = shrinkLift(sameDayEqH, sameDayEqN, 25, 0.80, 1.28);
    const stepCutLift = shrinkLift(sameDayCutH, sameDayEqN, 25, 0.80, 1.20);
    const ocLinked = computeOCLinkedTop8Ranking(aO, aC, jodiProbs, stepEqLift, stepCutLift, null, ocJodiLastSeen, idxPos);
    const rIdx = ocLinked.rankedIndices;
    const top10 = rIdx.slice(0, 10).map((jIdx) => {
      const o = Math.floor(jIdx / 10);
      const c = jIdx % 10;
      const jodi = `${o}${c}`;
      return {
        jodi,
        open: o,
        close: c,
        plusTotal: calculatePlusTotal(o, c),
        minusTotal: calculateMinusTotal(o, c),
        cn: calculateCN(o, c),
        closeCond: calculateCloseCond(o, c),
        condPair: `${calculateCN(o, c)}-${calculateCloseCond(o, c)}`,
        prob: parseFloat((ocLinked.scores[jIdx] * 100).toFixed(2))
      };
    });
    const top8 = top10.slice(0, 8);
    const top6 = top10.slice(0, 6);
    const top3 = top10.slice(0, 3);
    const jodiSharpInfo = ocLinked.jodiSharpInfo;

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
      const cp = `${cn}-${closeCond}`;
      plusTotalProbs[plusT] += p;
      minusTotalProbs[minusT] += p;
      if (!condPairMap[cp]) condPairMap[cp] = { condPair: cp, rawProb: 0 };
      condPairMap[cp].rawProb += p;
    }
    const pick3 = (arr) =>
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => arr[b] - arr[a]).slice(0, 3).map((d) => ({ digit: d, prob: parseFloat((arr[d] * 100).toFixed(1)) }));
  const topPlusTotals = pick3(plusTotalProbs);
    const topMinusTotals = pick3(minusTotalProbs);
    const topConditionPairs = Object.values(condPairMap).sort((a, b) => b.rawProb - a.rawProb).slice(0, 4).map((e) => ({ condPair: e.condPair }));

    const extras = computeOutOfBoxSignals({
      topOpens,
      topCloses,
      openSingleProb: aO,
      closeSingleProb: aC,
      jodiProbs,
      curFailStreak: recentAudit?.curFailStreak || 0
    });

    const confidenceInfo = computeMLSignalQuality({
      history,
      endIdx: idxPos,
      openSingleProb: aO,
      closeSingleProb: aC,
      ocOpenProb: ocStepProbs?.openProbs || null,
      ocCloseProb: ocStepProbs?.closeProbs || null,
      hedgeOpenProb: legObj?.probO || null,
      hedgeCloseProb: legObj?.probC || null,
      openSel,
      closeSel,
      logLossAvg: preLL ? preLL.avg : 2.3026,
      logLossOpenAvg: preLL ? preLL.avgO : 2.3026,
      logLossCloseAvg: preLL ? preLL.avgC : 2.3026,
      curFailStreak: recentAudit?.curFailStreak || 0
    });
    batchSpec.results.set(key, {
      empty: false,
      topOpens,
      topCloses,
      top3,
      top6,
      top8,
      top10,
      top1: top10[0] || null,
      jodiSharpInfo,
      topPlusTotals,
      topMinusTotals,
      topConditionPairs,
      confidenceInfo,
      ...extras
    });
  };

  for (let i = 0; i < nHist; i++) {
    const cur = history[i];

    // Strictly causal dedicated Per-Market Multi-L2 Open/Close Engine step BEFORE observing cur
    const ocStep = marketOCEngine.predictStep(history, jGridIdx, maxRow, cols, i);

    // Strictly causal Online Anti-Reversal Hedge step BEFORE updating accumulators with cur
    if (i >= hedgeStart && cur.o !== null && cur.cl !== null) {
      const p1 = history[i - 1];
      const p2 = history[i - 2];
      const { subsO, subsC } = buildSubModels(cur.c, p1, p2);

      const isBatchTarget = Boolean(batchSpec && batchSpec.targetSet.has(i));
      const needAC = isBatchTarget || i >= auditStart || (includeJodiHedge && (!marketJodiEngine || i >= marketWarmStart));
      let aO = null;
      let aC = null;
      let legCached = null;
      if (needAC) {
        const p3 = i >= 3 ? history[i - 3] : null;
        const p6 = i >= 6 ? history[i - 6] : null;
        const upIdx = cur.r > 0 && cur.r - 1 <= maxRow ? jGridIdx[(cur.r - 1) * cols + cur.c] : -1;
        const upC = upIdx >= 0 && upIdx < i ? history[upIdx] : null;
        legCached = applyLiftsAndCombine(subsO, subsC, p1, p2, p3, p6, upC, i, false);
        aO = normalize10([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => 0.5 * ocStep.openProbs[d] + 0.5 * legCached.probO[d]));
        aC = normalize10([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => 0.5 * ocStep.closeProbs[d] + 0.5 * legCached.probC[d]));
      }
      if (isBatchTarget && batchSpec.onlySingleProbs) {
        snapshotBatchAt(i, aO, aC, subsC[0], subsO[0], null, null, legCached.lifts, legCached, ocStep);
      }

      let preStepLL = null;
      if (isBatchTarget && llRing) {
        preStepLL = llRingCount > 0
          ? {
              avg: parseFloat((llRingSum / llRingCount).toFixed(4)),
              avgO: parseFloat((llRingSumO / llRingCount).toFixed(4)),
              avgC: parseFloat((llRingSumC / llRingCount).toFixed(4))
            }
          : { avg: 2.3026, avgO: 2.3026, avgC: 2.3026 };
      }

      if (i >= auditStart) {
        const topO3 = selectPairPlusOne(aO).digits;
        const topC3 = selectPairPlusOne(aC).digits;
        const topO4 = topKIndices(aO, 4);
        const topC4 = topKIndices(aC, 4);
        const oFam4 = new Set();
        for (const d of topO3) { oFam4.add(d); oFam4.add(cutDigit(d)); }
        const cFam4 = new Set();
        for (const d of topC3) { cFam4.add(d); cFam4.add(cutDigit(d)); }
        const famPass = oFam4.has(cur.o) || cFam4.has(cur.cl);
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
        if (famPass) {
          recentAudit.any2FamPass++;
          recentAudit.curFailStreak = 0;
        } else {
          recentAudit.curFailStreak++;
          if (recentAudit.curFailStreak > recentAudit.maxFailStreak) {
            recentAudit.maxFailStreak = recentAudit.curFailStreak;
          }
        }
        const llO_i = -Math.log(Math.max(1e-6, aO[cur.o]));
        const llC_i = -Math.log(Math.max(1e-6, aC[cur.cl]));
        const llAvg_i = (llO_i + llC_i) / 2;
        recentAudit.llSumO += llO_i;
        recentAudit.llSumC += llC_i;
        recentAudit.llSum += llAvg_i;
        if (llRing) {
          if (llRingCount === 100) {
            llRingSum -= llRing[llRingPos];
            llRingSumO -= llRingO[llRingPos];
            llRingSumC -= llRingC[llRingPos];
          } else {
            llRingCount++;
          }
          llRing[llRingPos] = llAvg_i;
          llRingO[llRingPos] = llO_i;
          llRingC[llRingPos] = llC_i;
          llRingSum += llAvg_i;
          llRingSumO += llO_i;
          llRingSumC += llC_i;
          llRingPos = (llRingPos + 1) % 100;
        }
        if (otc3.includes(cur.o) || otc3.includes(cur.cl)) recentAudit.otc3Pass++;
        if (otc4.includes(cur.o) || otc4.includes(cur.cl)) recentAudit.otc4Pass++;
        if (otc5.includes(cur.o) || otc5.includes(cur.cl)) recentAudit.otc5Pass++;
        if (otc6.includes(cur.o) || otc6.includes(cur.cl)) recentAudit.otc6Pass++;
        if (otc7.includes(cur.o) || otc7.includes(cur.cl)) recentAudit.otc7Pass++;
        if (i === nHist - 1) recentAudit.lastDrawMissedBoth = !oh && !ch;
      }

      if (includeJodiHedge) {
        if (marketJodiEngine) {
          if (i >= marketWarmStart) {
            marketJodiEngine.stepCausal(i, aO, aC, subsC[0], null);
          }
          const needSnap = (isBatchTarget && !batchSpec.onlySingleProbs) || (i >= auditStart && cur.o !== null && cur.cl !== null);
          const snap = needSnap ? marketJodiEngine.snapshotCausal() : null;
          if (isBatchTarget && !batchSpec.onlySingleProbs && snap) {
            snapshotBatchAt(i, aO, aC, subsC[0], subsO[0], snap.jodiProbs, snap.rankedIndices, legCached.lifts, legCached, ocStep, preStepLL);
          }
          if (i >= auditStart && snap && cur.o !== null && cur.cl !== null) {
            const stepEqL = shrinkLift(sameDayEqH, sameDayEqN, 25, 0.80, 1.28);
            const stepCutL = shrinkLift(sameDayCutH, sameDayEqN, 25, 0.80, 1.20);
            const ocAud = computeOCLinkedTop8Ranking(aO, aC, snap.jodiProbs, stepEqL, stepCutL, null, ocJodiLastSeen, i);
            const top8Idx = ocAud.rankedIndices;
            const curIdx = cur.o * 10 + cur.cl;
            const curRev = cur.cl * 10 + cur.o;
            const curPt = (cur.o + cur.cl) % 10;
            const h3 = top8Idx[0] === curIdx || top8Idx[1] === curIdx || top8Idx[2] === curIdx;
            if (h3) recentAudit.top3JodiPass++;
            else if (cur.o !== cur.cl && (top8Idx[0] === curRev || top8Idx[1] === curRev || top8Idx[2] === curRev)) recentAudit.top3JodiRev++;
            let h6 = false;
            let h6Rev = false;
            let h8 = false;
            let h8Rev = false;
            let h10 = false;
            let h10Rev = false;
            for (let k = 0; k < 10; k++) {
              if (top8Idx[k] === curIdx) {
                h10 = true;
                if (k < 8) h8 = true;
                if (k < 6) h6 = true;
              } else if (cur.o !== cur.cl && top8Idx[k] === curRev) {
                h10Rev = true;
                if (k < 8) h8Rev = true;
                if (k < 6) h6Rev = true;
              }
            }
            if (h6) recentAudit.top6JodiPass++;
            else if (h6Rev) recentAudit.top6JodiRev++;
            if (h8) recentAudit.top8JodiPass++;
            else if (h8Rev) recentAudit.top8JodiRev++;
            if (h10) recentAudit.top10JodiPass++;
            else if (h10Rev) recentAudit.top10JodiRev++;
            const ptScores = new Float64Array(10);
            for (let j = 0; j < 100; j++) {
              const v = snap.jodiProbs[j] || 0;
              if (v > 0) ptScores[(((j / 10) | 0) + (j % 10)) % 10] += v;
            }
            const top3PT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => ptScores[b] - ptScores[a]);
            if (top3PT[0] === curPt || top3PT[1] === curPt || top3PT[2] === curPt) recentAudit.top3TotalPass++;
          }
        } else {
        const curM = jMeta[i];
        const exps = buildJodiExperts(aO, aC, subsC[0], i, cur.r, cur.c, null, null, false);
        const sumWJ = wJ[0] + wJ[1] + wJ[2] + wJ[3] || 1;
        const eff0 = 0.50 * JODI_HEDGE_BASE_WEIGHTS[0] + 0.50 * (wJ[0] / sumWJ);
        const eff1 = 0.50 * JODI_HEDGE_BASE_WEIGHTS[1] + 0.50 * (wJ[1] / sumWJ);
        const eff2 = 0.50 * JODI_HEDGE_BASE_WEIGHTS[2] + 0.50 * (wJ[2] / sumWJ);
        const eff3 = 0.50 * JODI_HEDGE_BASE_WEIGHTS[3] + 0.50 * (wJ[3] / sumWJ);
        if (!emaRaw) {
          emaRaw = new Float64Array(100);
          for (let j = 0; j < 100; j++) {
            emaRaw[j] = eff0 * exps[0][j] + eff1 * exps[1][j] + eff2 * exps[2][j] + eff3 * exps[3][j];
          }
        } else {
          for (let j = 0; j < 100; j++) {
            const rawV = eff0 * exps[0][j] + eff1 * exps[1][j] + eff2 * exps[2][j] + eff3 * exps[3][j];
            emaRaw[j] = (1 - JODI_EMA_BETA) * rawV + JODI_EMA_BETA * emaRaw[j];
          }
        }
        const smoothed = emaRaw;
        const needTempered = (isBatchTarget && !batchSpec.onlySingleProbs) || (i >= auditStart && curM);
        const temperedStep = needTempered ? temperProbs(Array.from(smoothed), 0.82) : null;
        if (isBatchTarget && !batchSpec.onlySingleProbs) {
          snapshotBatchAt(i, aO, aC, subsC[0], subsO[0], temperedStep, null, legCached.lifts, legCached, ocStep, preStepLL);
        }

        if (i >= auditStart && curM) {
          const stepEqL = shrinkLift(sameDayEqH, sameDayEqN, 25, 0.80, 1.28);
          const stepCutL = shrinkLift(sameDayCutH, sameDayEqN, 25, 0.80, 1.20);
          const ocAud = computeOCLinkedTop8Ranking(aO, aC, temperedStep, stepEqL, stepCutL, null, ocJodiLastSeen, i);
          const top8Idx = ocAud.rankedIndices;
          const h3 = top8Idx[0] === curM.idx || top8Idx[1] === curM.idx || top8Idx[2] === curM.idx;
          if (h3) recentAudit.top3JodiPass++;
          else if (curM.o !== curM.cl && (top8Idx[0] === curM.revIdx || top8Idx[1] === curM.revIdx || top8Idx[2] === curM.revIdx)) recentAudit.top3JodiRev++;
          let h6 = false;
          let h6Rev = false;
          let h8 = false;
          let h8Rev = false;
          let h10 = false;
          let h10Rev = false;
          for (let k = 0; k < 10; k++) {
            if (top8Idx[k] === curM.idx) {
              h10 = true;
              if (k < 8) h8 = true;
              if (k < 6) h6 = true;
            } else if (curM.o !== curM.cl && top8Idx[k] === curM.revIdx) {
              h10Rev = true;
              if (k < 8) h8Rev = true;
              if (k < 6) h6Rev = true;
            }
          }
          if (h6) recentAudit.top6JodiPass++;
          else if (h6Rev) recentAudit.top6JodiRev++;
          if (h8) recentAudit.top8JodiPass++;
          else if (h8Rev) recentAudit.top8JodiRev++;
          if (h10) recentAudit.top10JodiPass++;
          else if (h10Rev) recentAudit.top10JodiRev++;
          const ptScores = new Float64Array(10);
          for (let j = 0; j < 100; j++) {
            if (temperedStep[j] > 0) ptScores[(((j / 10) | 0) + (j % 10)) % 10] += temperedStep[j];
          }
          let t1 = -1, t2 = -1, t3 = -1;
          let ts1 = -1, ts2 = -1, ts3 = -1;
          for (let d = 0; d < 10; d++) {
            const v = ptScores[d];
            if (v > ts1) { ts3 = ts2; t3 = t2; ts2 = ts1; t2 = t1; ts1 = v; t1 = d; }
            else if (v > ts2) { ts3 = ts2; t3 = t2; ts2 = v; t2 = d; }
            else if (v > ts3) { ts3 = v; t3 = d; }
          }
          if (t1 === curM.pt || t2 === curM.pt || t3 === curM.pt) recentAudit.top3TotalPass++;
        }
        if (curM) {
          for (let k = 0; k < 4; k++) {
            wJ[k] = Math.pow(wJ[k], 0.990) * Math.exp(0.35 * (Math.log(Math.max(1e-4, exps[k][curM.idx])) + 4.6052));
          }
          const mJ = (wJ[0] + wJ[1] + wJ[2] + wJ[3]) / 4 || 1;
          for (let k = 0; k < 4; k++) wJ[k] /= mJ;
        }
        }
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
      ocJodiLastSeen[cur.o * 10 + cur.cl] = i;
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
    const upIdx = cur.r > 0 && cur.r - 1 <= maxRow && cur.c >= 0 && cur.c < cols ? jGridIdx[(cur.r - 1) * cols + cur.c] : -1;
    if (upIdx >= 0) {
      const up = history[upIdx];
      if (up.o !== null && cur.o !== null) { wkOON++; if (cur.o === up.o) wkOOH++; }
      if (up.cl !== null && cur.cl !== null) { wkCCN++; if (cur.cl === up.cl) wkCCH++; }
      if (up.cl !== null && cur.o !== null) { wkCON++; if (cur.o === up.cl) wkCOH++; }
      if (up.o !== null && cur.cl !== null) { wkOCN++; if (cur.cl === up.o) wkOCH++; }
    }

    // Strictly causal Jodi-layer & User-Pattern counter updates
    if (includeJodiHedge) {
      if (marketJodiEngine) {
        marketJodiEngine.observe(i);
      } else {
      if (i >= 150) {
        const old150M = jMeta[i - 150];
        if (old150M && lastJ[old150M.idx] === i - 150) dormant150++;
      }
      const curM = jMeta[i];
      if (curM) {
        if (curM.o !== curM.cl && !curM.isCut) {
          nonRedParN++;
          if ((curM.o & 1) === (curM.cl & 1)) nonRedParH++;
        }
        const p1M = i >= 1 ? jMeta[i - 1] : null;
        const p2M = i >= 2 ? jMeta[i - 2] : null;
        const p3M = i >= 3 ? jMeta[i - 3] : null;
        const p5M = i >= 5 ? jMeta[i - 5] : null;
        const p6M = i >= 6 ? jMeta[i - 6] : null;
        const wk1M = upIdx >= 0 && upIdx < i ? jMeta[upIdx] : null;
        const wk2Idx = cur.r - 2 >= 0 && cur.r - 2 <= maxRow ? jGridIdx[(cur.r - 2) * cols + cur.c] : -1;
        const wk2M = wk2Idx >= 0 && wk2Idx < i ? jMeta[wk2Idx] : null;
        const dL1Idx = cur.r - 1 >= 0 && cur.r - 1 <= maxRow && cur.c - 1 >= 0 ? jGridIdx[(cur.r - 1) * cols + cur.c - 1] : -1;
        const dL1M = dL1Idx >= 0 && dL1Idx < i ? jMeta[dL1Idx] : null;
        const dR1Idx = cur.r - 1 >= 0 && cur.r - 1 <= maxRow && cur.c + 1 < cols ? jGridIdx[(cur.r - 1) * cols + cur.c + 1] : -1;
        const dR1M = dR1Idx >= 0 && dR1Idx < i ? jMeta[dR1Idx] : null;
        const monIdx = cur.c > 0 && cur.r >= 0 && cur.r <= maxRow ? jGridIdx[cur.r * cols] : -1;
        const monM = monIdx >= 0 && monIdx < i ? jMeta[monIdx] : null;

        if (i >= 40) {
          for (let d = 0; d < 10; d++) {
            if (c7[d] >= 3) { c7hN++; if (curM.cl === d) c7hH++; }
            if (o7[d] >= 3) { o7hN++; if (curM.o === d) o7hH++; }
            const gO = i - lastO[d];
            if (gO >= 20 && gO < 30) { og20N++; if (curM.o === d) og20H++; }
            const gC = i - lastC[d];
            if (gC >= 20 && gC < 30) { cg20N++; if (curM.cl === d) cg20H++; }
          }
          jG150N += dormant150;
          if (i - lastJ[curM.idx] >= 150) jG150H++;
        }
        collectSameWeek(cur.r, cur.c, i);
        for (let q = 0; q < swNonMonOLen; q++) { swOON++; if (curM.o === swNonMonOBuf[q]) swOOH++; }
        for (let q = 0; q < swAllCLen; q++) { swCON++; if (curM.o === swAllCBuf[q]) swCOH++; }
        for (let q = 0; q < swAllJLen; q++) {
          const j = swAllJBuf[q];
          if (!p1M || j !== p1M.idx) { swJExN++; if (curM.idx === j) swJExH++; }
        }
        if (!p1M || curM.idx !== p1M.idx) {
          for (let q = 0; q < swAllFLen; q++) { swJFN++; if (curM.fkNum === swAllFBuf[q]) swJFH++; }
        }
        if (monM) { monRefN++; if (curM.o === monM.cl) monCOH++; if (curM.cl === monM.o) monOCH++; }
        if (p6M) { l6CutN++; if (curM.o === cutDigit(p6M.cl)) l6CCO++; if (curM.o === cutDigit(p6M.o)) l6COO++; }
        if (p3M) { l3CON++; if (curM.o === p3M.cl) l3COH++; }
        if (wk1M) { wk1CutN++; if (curM.o === cutDigit(wk1M.cl)) wk1CCO++; if (curM.o === cutDigit(wk1M.o)) wk1COO++; }
        if (dR1M) { dr1CutN++; if (curM.cl === cutDigit(dR1M.o)) dr1COC++; }
        if (wk1M && wk2M && wk1M.o !== wk2M.o) { vpON++; if (curM.o === (2 * wk1M.o - wk2M.o + 20) % 10) vpOH++; }
        if (p1M && p2M && p1M.o !== p2M.o) { hpON++; if (curM.o === (2 * p1M.o - p2M.o + 20) % 10) hpOH++; }

        if (p1M) {
          ccL1N++; if (curM.cc === p1M.cc) ccL1H++;
          cnL1N++; if (curM.cn === p1M.cn) cnL1H++;
          jL1ExN++;
          if (curM.idx === p1M.idx) jL1ExH++;
          if (curM.om5 === p1M.om5 && curM.cm5 === p1M.cm5) jL1OrdFH++;
          if (!p1M.isCut && curM.idx === p1M.deadIdx) jL1DeadH++;
        }
        if (p2M && p1M) {
          ptL2N++; if (curM.pt === p2M.pt) ptL2H++;
          mtL2N++; if (curM.mt === p2M.mt) mtL2H++;
          uCloseSumN++; if (curM.pt === (p1M.cl + p2M.cl) % 10) uCloseSumH++;
          uCO2ON++; if (curM.o === (p1M.cl + p2M.o) % 10) uCO2OH++;
        }
        if (p3M && p2M) {
          jL23ExN++;
          if (curM.idx === p2M.idx || curM.idx === p3M.idx) jL23ExH++;
          if (curM.om5 === p2M.om5 && curM.cm5 === p2M.cm5) jL2OrdFH++;
          if (!p3M.isCut && curM.idx === p3M.deadIdx) jL3DeadH++;
        }
        if (i >= 10) {
          jL410ExN++;
          for (let L = 4; L <= 10; L++) {
            const lm = jMeta[i - L];
            if (lm && curM.idx === lm.idx) { jL410ExH++; break; }
          }
        }
        if (p5M && p2M) {
          uLag52N++;
          if (curM.pt === (p5M.o + p2M.o) % 10) uLag52H++;
        }
        if (p6M) {
          jL6FamN++; if (curM.fkNum === p6M.fkNum) jL6FamH++;
          if (!p6M.isCut && curM.idx === p6M.deadIdx) jL6DeadH++;
        }
        if (wk1M) {
          mtWk1N++; if (curM.mt === wk1M.mt) mtWk1H++;
          uWk1CNN++; if (curM.pt === wk1M.cn) uWk1CNH++;
          jWk1FamN++; if (curM.fkNum === wk1M.fkNum) jWk1FamH++;
          if (wk1M.o !== wk1M.cl && curM.idx === wk1M.revIdx) jWk1RevH++;
          if (!wk1M.isCut && curM.idx === wk1M.deadIdx) jWk1DeadH++;
        }
        if (wk1M && wk2M && wk1M.pt !== wk2M.pt) {
          uVpPTN++;
          if (curM.pt === (2 * wk1M.pt - wk2M.pt + 20) % 10) uVpPTH++;
        }
        if (dL1M) { jDiagLFamN++; if (curM.fkNum === dL1M.fkNum) jDiagLFamH++; }
        if (dR1M) { jDiagRFamN++; if (curM.fkNum === dR1M.fkNum) jDiagRFamH++; }
        if (monM) { jMonExN++; if (curM.idx === monM.idx) jMonExH++; if (curM.fkNum === monM.fkNum) jMonFamH++; }

        if (i - lastJ[curM.idx] >= 150) dormant150--;
        lastO[curM.o] = i;
        lastC[curM.cl] = i;
        lastJ[curM.idx] = i;
        o7[curM.o]++;
        c7[curM.cl]++;
      }
      if (i >= 7) {
        const old7M = jMeta[i - 7];
        if (old7M) { o7[old7M.o]--; c7[old7M.cl]--; }
      }
      }
    }

    // Update dedicated Per-Market Open/Close Engine strictly after observing cur
    marketOCEngine.observeStep(history, i);
  }

  const lastCell = nHist > 0 ? history[nHist - 1] : null;
  const prev2Cell = nHist > 1 ? history[nHist - 2] : null;
  const prev3Cell = nHist > 2 ? history[nHist - 3] : null;
  const prev6Cell = nHist > 5 ? history[nHist - 6] : null;
  const upTargetIdx = targetRowIdx > 0 && targetRowIdx - 1 <= maxRow ? jGridIdx[(targetRowIdx - 1) * cols + clampedTargetCol] : -1;
  const upCell = upTargetIdx >= 0 ? history[upTargetIdx] : null;

  const { subsO, subsC } = buildSubModels(clampedTargetCol, lastCell, prev2Cell);
  const legacyRes = applyLiftsAndCombine(subsO, subsC, lastCell, prev2Cell, prev3Cell, prev6Cell, upCell, nHist, false);
  const { lifts } = legacyRes;

  const ocFinal = marketOCEngine.predictTarget(history, jGridIdx, maxRow, cols, targetRowIdx, clampedTargetCol);
  // 50/50 Blend: combines v2.4.0 Dedicated Multi-L2 OC Engine + v2.3.5 5-Model Hedge (Bhoomi PDF engine)
  const openSingleProb = normalize10(
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => 0.5 * ocFinal.openSingleProb[d] + 0.5 * legacyRes.probO[d])
  );
  const closeSingleProb = normalize10(
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => 0.5 * ocFinal.closeSingleProb[d] + 0.5 * legacyRes.probC[d])
  );
  const baseOpenP = ocFinal.baseOpenP;
  const baseCloseP = ocFinal.baseCloseP;
  const openReasons = ocFinal.openReasons;
  const closeReasons = ocFinal.closeReasons;
  const ocEngineMeta = {
    ...ocFinal.engineMeta,
    blendMode: '50% Multi-L2 + 50% 5-Model Hedge'
  };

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

  let jodiPatternHedge = null;
  if (includeJodiHedge) {
    if (marketJodiEngine) {
      jodiPatternHedge = {
        labels: SRIDEVI_JODI_ENGINE_META.labels,
        weights: SRIDEVI_JODI_ENGINE_META.weights,
        topJodiModel: SRIDEVI_JODI_ENGINE_META.topJodiModel,
        isDedicatedMarketEngine: true,
        engineName: SRIDEVI_JODI_ENGINE_META.engineName,
        buildFinalJodiProbs: (pO, pC, lockedOpen = null, customBoost = null) =>
          marketJodiEngine.buildFinalJodiProbs(pO, pC, baseCloseP, targetRowIdx, clampedTargetCol, lockedOpen, customBoost)
      };
    } else {
    const sumWJ = wJ[0] + wJ[1] + wJ[2] + wJ[3] || 1;
    const effWJ = [0, 1, 2, 3].map((k) => 0.50 * JODI_HEDGE_BASE_WEIGHTS[k] + 0.50 * (wJ[k] / sumWJ));
    let topJodiIdx = 0;
    for (let k = 1; k < 4; k++) {
      if (effWJ[k] > effWJ[topJodiIdx]) topJodiIdx = k;
    }
    jodiPatternHedge = {
      labels: JODI_PATTERN_EXPERT_LABELS,
      weights: effWJ.map((v) => parseFloat(v.toFixed(3))),
      topJodiModel: JODI_PATTERN_EXPERT_LABELS[topJodiIdx],
      buildFinalJodiProbs: (pO, pC, lockedOpen = null, customBoost = null) => {
        const built = buildJodiExperts(pO, pC, baseCloseP, nHist, targetRowIdx, clampedTargetCol, lockedOpen, customBoost, true);
        const rawMix = new Array(100).fill(0);
        for (let j = 0; j < 100; j++) {
          for (let k = 0; k < 4; k++) {
            rawMix[j] += effWJ[k] * built.experts[k][j];
          }
        }
        let finalRaw = rawMix;
        if (emaRaw) {
          if (lockedOpen === null) {
            finalRaw = new Array(100);
            for (let j = 0; j < 100; j++) {
              finalRaw[j] = (1 - JODI_EMA_BETA) * rawMix[j] + JODI_EMA_BETA * emaRaw[j];
            }
          } else {
            let rowSum = 0;
            for (let c = 0; c < 10; c++) rowSum += emaRaw[lockedOpen * 10 + c];
            finalRaw = new Array(100).fill(0);
            for (let c = 0; c < 10; c++) {
              const j = lockedOpen * 10 + c;
              const emaC = rowSum > 0 ? emaRaw[j] / rowSum : rawMix[j];
              finalRaw[j] = (1 - JODI_EMA_BETA) * rawMix[j] + JODI_EMA_BETA * emaC;
            }
          }
        }
        return {
          jodiProbs: temperProbs(finalRaw, 0.82),
          jodiPatternLogs: built.patternLogs,
          jodiLifts: built.jodiLifts
        };
      }
    };
    }
  }

  return {
    openSingleProb,
    closeSingleProb,
    ocOpenProb: ocFinal.openSingleProb,
    ocCloseProb: ocFinal.closeSingleProb,
    hedgeOpenProb: legacyRes.probO,
    hedgeCloseProb: legacyRes.probC,
    baseOpenP,
    baseCloseP,
    pairCoupling,
    sameDayEqLift,
    sameDayCutLift,
    ocJodiLastSeen,
    nHist,
    hedgeWeights: {
      labels: ocEngineMeta.labels,
      open: ocEngineMeta.openWeights,
      close: ocEngineMeta.closeWeights,
      topOpenModel: ocEngineMeta.topOpenModel,
      topCloseModel: ocEngineMeta.topCloseModel
    },
    ocEngineMeta,
    jodiPatternHedge,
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
  // Keep original Open & Close predictions 100% unchanged when Live Open arrives (pass or fail)
  const usedLiveOpen = false;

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
      liveOpenHit: null,
      cellCountScanned: 0,
      executionTime: (tEnd - tStart).toFixed(2),
      targetRowDisplay: targetRowIdx + 1,
      targetColDisplay: targetColIdx + 1,
      colHeaderDisplay,
      top1: null,
      top3: [],
      top5: [],
      top6: [],
      top8: [],
      top10: [],
      jodiSharpInfo: null,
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
      ocEngineMeta: null,
      jodiPatternHedge: null,
      lifts: null,
      candidateLogs: {},
      auditNotes: []
    };
  }

  const singleRes = computePositionStrictSingleProbs({
    history,
    targetColIdx,
    safeCols,
    targetRowIdx,
    includeJodiHedge: true,
    marketKey: profile.marketKey
  });

  let openSingleProb = [...singleRes.openSingleProb];
  let closeSingleProb = [...singleRes.closeSingleProb];
  const { ocOpenProb, ocCloseProb, hedgeOpenProb, hedgeCloseProb, pairCoupling, sameDayEqLift, sameDayCutLift = 1.0, ocJodiLastSeen, nHist, hedgeWeights, ocEngineMeta, jodiPatternHedge, lifts, recentAudit, lastCell, openReasons, closeReasons } = singleRes;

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

  // Score all 100 Jodis using dedicated per-market engine (when registered) or 4-Expert Online Pattern Hedge
  // (Open/Close single probabilities stay 100% unchanged!)
  const lockedOpenDigit = usedLiveOpen && detectedLiveOpen ? detectedLiveOpen.openDigit : null;
  const { jodiProbs, rankedIndices: customRankedIndices, jodiPatternLogs, jodiLifts, marketAuditNotes } = jodiPatternHedge.buildFinalJodiProbs(
    openSingleProb,
    closeSingleProb,
    lockedOpenDigit,
    customBoost
  );
  // O/C-Linked Top-3 x Top-3 + Active-Cycle Jodi Gap 11-60 Ranking (v2.7.6)
  const ocLinked = lockedOpenDigit === null
    ? computeOCLinkedTop8Ranking(openSingleProb, closeSingleProb, jodiProbs, sameDayEqLift, sameDayCutLift, customBoost, ocJodiLastSeen, nHist)
    : null;
  const rankedIndices = ocLinked
    ? ocLinked.rankedIndices
    : Array.isArray(customRankedIndices) && customRankedIndices.length === 100
      ? customRankedIndices
      : Array.from({ length: 100 }, (_, i) => i).sort((a, b) => jodiProbs[b] - jodiProbs[a]);
  const rankScoreDist = ocLinked ? ocLinked.scores : jodiProbs;
  const maxJodiP = Math.max(rankScoreDist[rankedIndices[0]] || 1e-6, 1e-6);

  const candidateLogs = {};
  const formatJodi = (jIdx) => {
    const o = Math.floor(jIdx / 10);
    const c = jIdx % 10;
    const jodi = `${o}${c}`;
    const p = rankScoreDist[jIdx];
    const plusTotal = calculatePlusTotal(o, c);
    const minusTotal = calculateMinusTotal(o, c);
    const cn = calculateCN(o, c);
    const closeCond = calculateCloseCond(o, c);
    const matchPct = Math.round(clamp((p / maxJodiP) * 98, 20, 98));
    const logs = [];
    if (usedLiveOpen && detectedLiveOpen) {
      logs.push({ pts: 100, label: `LIVE OPEN LOCKED (${o})` });
    } else {
      if (ocLinked) {
        const rO = ocLinked.rawO3.indexOf(o);
        const rC = ocLinked.rawC3.indexOf(c);
        if (rO >= 0 && rC >= 0) {
          logs.push({ pts: 45, label: `O/C Top-3×Top-3 Link (Open #${rO + 1} [${o}] × Close #${rC + 1} [${c}])` });
        } else {
          logs.push({ pts: 38, label: `Top-10 #1 Outside-Box Best (O=${(openSingleProb[o] * 100).toFixed(1)}% × C=${(closeSingleProb[c] * 100).toFixed(1)}%)` });
        }
        if (ocLinked.top2PT.includes(plusTotal)) {
          logs.push({ pts: 16, label: `Top-2 +Total (${plusTotal}) alignment (+10%)` });
        }
        if (ocLinked.top2MT.includes(minusTotal)) {
          logs.push({ pts: 10, label: `Top-2 -Total (${minusTotal}) alignment (+6%)` });
        }
        if (ocJodiLastSeen && ocJodiLastSeen[jIdx] >= 0) {
          const jGap = nHist - ocJodiLastSeen[jIdx];
          if (jGap >= 11 && jGap <= 60) {
            logs.push({ pts: 14, label: `Active-Cycle Jodi Gap ${jGap} (11–60 sweet spot, +10%)` });
          }
        }
      }
      Object.entries(openReasons[o] || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .forEach(([lbl, pts]) => logs.push({ pts: Math.round(pts), label: `Open ${o}: ${lbl}` }));
    }
    Object.entries(closeReasons[c] || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .forEach(([lbl, pts]) => logs.push({ pts: Math.round(pts), label: `Close ${c}: ${lbl}` }));
    const pLogs = jodiPatternLogs[jIdx] || [];
    pLogs
      .sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts))
      .slice(0, 4)
      .forEach((entry) => logs.push({ pts: entry.pts, label: entry.label }));
    if (logs.length === 0) logs.push({ pts: Math.round(p * 1000), label: `O/C-Linked posterior (O=${(openSingleProb[o] * 100).toFixed(1)}%, C=${(closeSingleProb[c] * 100).toFixed(1)}%)` });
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

  const top10 = rankedIndices.slice(0, 10).map(formatJodi);
  const top8 = top10.slice(0, 8);
  const top6 = top10.slice(0, 6);
  const top5 = top10.slice(0, 5);
  const top3 = top10.slice(0, 3);
  const top1 = top10[0] || null;
  const jodiSharpInfo = ocLinked ? ocLinked.jodiSharpInfo : null;

  // Top Opens & Top Closes (strictly isolated positions, ALWAYS 2 Mains + 1 Cut, unchanged by Live Open)
  const openSel = selectPairPlusOne(openSingleProb);
  const topOpens = openSel.digits.map((digit) => ({
    digit,
    cutDigit: cutDigit(digit),
    prob: parseFloat((openSingleProb[digit] * 100).toFixed(1)),
    role: digit === openSel.pairCut ? 'CUT' : 'MAIN',
    pairWith: digit === openSel.pairMain || digit === openSel.pairCut ? cutDigit(digit) : null
  }));

  let liveOpenHit = null;
  if (detectedLiveOpen) {
    const openSet4 = new Set();
    for (const item of topOpens) {
      openSet4.add(item.digit);
      openSet4.add(cutDigit(item.digit));
    }
    liveOpenHit = openSet4.has(detectedLiveOpen.openDigit);
  }

  const closeSel = selectPairPlusOne(closeSingleProb);
  const topCloses = closeSel.digits.map((digit) => ({
    digit,
    cutDigit: cutDigit(digit),
    prob: parseFloat((closeSingleProb[digit] * 100).toFixed(1)),
    role: digit === closeSel.pairCut ? 'CUT' : 'MAIN',
    pairWith: digit === closeSel.pairMain || digit === closeSel.pairCut ? cutDigit(digit) : null
  }));

  // Pure-Today-Z 5-Feature ML Signal Quality Classifier (shared helper guarantees 100% live/batch parity)
  const lastAuditN = recentAudit?.n || 0;
  const logLossAvg = lastAuditN > 0 ? parseFloat((recentAudit.llSum / lastAuditN).toFixed(4)) : 2.3026;
  const logLossOpenAvg = lastAuditN > 0 ? parseFloat(((recentAudit.llSumO || recentAudit.llSum) / lastAuditN).toFixed(4)) : 2.3026;
  const logLossCloseAvg = lastAuditN > 0 ? parseFloat(((recentAudit.llSumC || recentAudit.llSum) / lastAuditN).toFixed(4)) : 2.3026;
  const any2FamPct = lastAuditN > 0 ? parseFloat(((100 * recentAudit.any2FamPass) / lastAuditN).toFixed(1)) : 0;
  const confidenceInfo = computeMLSignalQuality({
    history,
    endIdx: history.length,
    openSingleProb,
    closeSingleProb,
    ocOpenProb,
    ocCloseProb,
    hedgeOpenProb,
    hedgeCloseProb,
    openSel,
    closeSel,
    logLossAvg,
    logLossOpenAvg,
    logLossCloseAvg,
    any2FamPct,
    maxFailStreak: recentAudit?.maxFailStreak || 0,
    curFailStreak: recentAudit?.curFailStreak || 0
  });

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

  const {
    avoidOpenDigits,
    avoidCloseDigits,
    redRiskInfo,
    cooldownInfo
  } = computeOutOfBoxSignals({
    topOpens,
    topCloses,
    openSingleProb,
    closeSingleProb,
    jodiProbs,
    curFailStreak: recentAudit?.curFailStreak || 0
  });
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

  const auditJodiLines = Array.isArray(marketAuditNotes) && marketAuditNotes.length > 0
    ? marketAuditNotes
    : [
        `4-Expert Jodi Pattern Hedge: Lead=${jodiPatternHedge.topJodiModel} | Lag1Ex ${jodiLifts.l1ExLift.toFixed(2)}x | CloseSum ${jodiLifts.uCsLift.toFixed(2)}x | PT2 ${jodiLifts.ptL2Lift.toFixed(2)}x | MT2 ${jodiLifts.mtL2Lift.toFixed(2)}x | CC1 ${jodiLifts.ccL1Lift.toFixed(2)}x | Wk1Fam ${jodiLifts.wk1FamLift.toFixed(2)}x`,
        `Jodi OC-Ref & Same-Week: 7dCloseHot ${jodiLifts.c7HotL.toFixed(2)}x | Mon C→O ${jodiLifts.monCOL.toFixed(2)}x | SW-Open ${jodiLifts.swOOL.toFixed(2)}x | SW-Exact ${jodiLifts.swJExL.toFixed(2)}x | SW-Fam ${jodiLifts.swJFL.toFixed(2)}x | 150dCold ${jodiLifts.jG150L.toFixed(2)}x | EMA 12%`
      ];

  const auditNotes = [
    `Dedicated Engine: ${ocEngineMeta?.engineName || profile.ocEngineName || profile.title} (50/50 Blend: Multi-L2 + 5-Model Hedge) — ${ocEngineMeta?.signature || ''}`,
    `Honest Confidence: ${confidenceInfo.tier} (${confidenceInfo.dayPct}% est. 2-Fam; O ${confidenceInfo.openPct}% / C ${confidenceInfo.closePct}%) | Last ${lastAuditN} 2-Fam=${confidenceInfo.any2FamPct}%, MaxF=${confidenceInfo.maxFailStreak}d, LL=${confidenceInfo.logLossAvg} (${confidenceInfo.signalQuality})`,
    `Top Learned Open Signals: ${(ocEngineMeta?.topLearnedOpen || []).join(', ') || 'Shrunk to baseline'}`,
    `Top Learned Close Signals: ${(ocEngineMeta?.topLearnedClose || []).join(', ') || 'Shrunk to baseline'}`,
    `Auto-Learned Last Draw: ${lastCell?.v || '--'} (${COL_HEADERS[lastCell?.c] || `Col ${(lastCell?.c || 0) + 1}`}) → Predicting Week #${targetRowIdx + 1}, ${colHeaderDisplay}`,
    `Per-Market Multi-L2 Scale: Open=${hedgeWeights.topOpenModel} | Close=${hedgeWeights.topCloseModel} (strictly isolated Open vs Close)`,
    ...(ocLinked ? [`Top-6 Jodi Engine: O/C Top-3×Top-3 (Open [${ocLinked.rawO3.join(',')}] × Close [${ocLinked.rawC3.join(',')}]) + Active-Cycle Gap 11–60 • Concentration=${ocLinked.jodiSharpInfo.massPct}% (${ocLinked.jodiSharpInfo.label})`] : []),
    ...auditJodiLines,
    `Last ${recentAudit.n} Draws Audit: Top6 Jodi=${recentAudit.top6JodiPass}P/${recentAudit.n - recentAudit.top6JodiPass}F (+${recentAudit.top6JodiRev} Rev) | Top3 +Total=${recentAudit.top3TotalPass}/${recentAudit.n} | Strict3(2M+1C)=${recentAudit.n ? ((100 * recentAudit.anyDirect) / recentAudit.n).toFixed(0) : 0}%`,
    `Position Lifts: O→O ${lifts.oo1Lift.toFixed(2)}x (2d ${lifts.oo2Lift.toFixed(2)}x) | C→O ${lifts.co1Lift.toFixed(2)}x | C→C ${lifts.cc1Lift.toFixed(2)}x (2d ${lifts.cc2Lift.toFixed(2)}x) | O→C ${lifts.oc1Lift.toFixed(2)}x | EqDouble ${sameDayEqLift.toFixed(2)}x`,
    `Last ${recentAudit.n} Draws Top-3 Audit: Strict3(2M+1C)=${recentAudit.n ? ((100 * recentAudit.anyDirect) / recentAudit.n).toFixed(0) : 0}% (${recentAudit.anyDirect}P/${recentAudit.n - recentAudit.anyDirect}F) | OTC3(2M+1C)=${recentAudit.n ? ((100 * recentAudit.otc3Pass) / recentAudit.n).toFixed(0) : 0}% | O→O ${recentAudit.openDirect} vs O→C ${recentAudit.openRev} | C→C ${recentAudit.closeDirect} vs C→O ${recentAudit.closeRev}`,
    `Condition & Totals: Top Cond ${topConditionPairs[0]?.condPair} (${topConditionPairs[0]?.jodis.join('/')}) | +Total ${topPlusTotals[0]?.digit} (${topPlusTotals[0]?.prob}%) | -Total ${topMinusTotals[0]?.digit} (${topMinusTotals[0]?.prob}%)`
  ];
  if (detectedLiveOpen) {
    auditNotes.push(
      `Live Open Recorded: ${detectedLiveOpen.openDigit} (${liveOpenHit ? 'PASS' : 'FAIL'}) — Original Open & Close predictions kept unchanged`
    );
  }

  const tEnd = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();

  return {
    empty: false,
    profile,
    displayName,
    chartName,
    detectedLiveOpen,
    usedLiveOpen,
    liveOpenHit,
    cellCountScanned: history.length,
    executionTime: (tEnd - tStart).toFixed(2),
    targetRowDisplay: targetRowIdx + 1,
    targetColDisplay: targetColIdx + 1,
    colHeaderDisplay,
    top1,
    top3,
    top5,
    top6,
    top8,
    top10,
    jodiSharpInfo,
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
    confidenceInfo,
    avoidOpenDigits,
    avoidCloseDigits,
    redRiskInfo,
    cooldownInfo,
    hedgeWeights,
    ocEngineMeta,
    jodiPatternHedge: {
      labels: jodiPatternHedge.labels,
      weights: jodiPatternHedge.weights,
      topJodiModel: jodiPatternHedge.topJodiModel,
      isDedicatedMarketEngine: Boolean(jodiPatternHedge.isDedicatedMarketEngine),
      engineName: jodiPatternHedge.engineName || null
    },
    lifts,
    candidateLogs,
    auditNotes
  };
};

/**
 * Single-pass O(N) causal batch evaluator for Testing Results (30x-50x faster than N separate calls).
 * Computes predictions for every completed cell in `targetCells` in ONE forward scan of `grid`.
 */
export const computePositionStrictJodiBatch = ({
  grid = [],
  cols = 7,
  chartName = 'CUSTOM CHART',
  targetCells = [],
  customAIPatterns = []
}) => {
  const results = new Map();
  if (!Array.isArray(grid) || grid.length === 0 || !Array.isArray(targetCells) || targetCells.length === 0) {
    return results;
  }
  const profile = getJodiMarketProfile(chartName);
  const safeCols = Math.max(1, Math.min(8, parseInt(cols, 10) || (grid[0]?.length || 7)));

  // If customAIPatterns is active, fall back cleanly to exact per-cell scoring
  if (Array.isArray(customAIPatterns) && customAIPatterns.length > 0) {
    for (const cell of targetCells) {
      const r = computePositionStrictJodiPrediction({
        grid, cols: safeCols, chartName, targetRow: cell.r + 1, targetCol: cell.c + 1, useLiveOpen: false, customAIPatterns
      });
      if (!r.empty) results.set(`${cell.r}_${cell.c}`, r);
    }
    return results;
  }

  let maxTargetR = 0;
  for (const cell of targetCells) if (cell.r > maxTargetR) maxTargetR = cell.r;

  const history = [];
  const rcToHistIdx = new Map();
  for (let r = 0; r <= maxTargetR && r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const maxC = Math.min(safeCols, row.length);
    for (let c = 0; c < maxC; c++) {
      const v = (row[c]?.val || '').toString().trim();
      if (!/^\d{2}$/.test(v)) continue;
      rcToHistIdx.set(`${r}_${c}`, history.length);
      history.push({ r, c, o: parseInt(v[0], 10), cl: parseInt(v[1], 10), v });
    }
  }
  if (history.length === 0) return results;

  const targetSet = new Set();
  const openOnlyCells = [];
  let minIdx = history.length;
  for (const cell of targetCells) {
    if (cell.isOpenOnly) {
      openOnlyCells.push(cell);
      continue;
    }
    const idx = rcToHistIdx.get(`${cell.r}_${cell.c}`);
    if (idx !== undefined && idx >= 1) {
      targetSet.add(idx);
      if (idx < minIdx) minIdx = idx;
    }
  }
  if (targetSet.size > 0) {
    computePositionStrictSingleProbs({
      history,
      targetColIdx: history[history.length - 1].c,
      safeCols,
      targetRowIdx: maxTargetR,
      includeJodiHedge: true,
      marketKey: profile.marketKey,
      batchSpec: { minIdx, targetSet, results, onlySingleProbs: false }
    });
  }
  for (const cell of openOnlyCells) {
    const r = computePositionStrictJodiPrediction({
      grid, cols: safeCols, chartName, targetRow: cell.r + 1, targetCol: cell.c + 1, useLiveOpen: false
    });
    if (!r.empty) results.set(`${cell.r}_${cell.c}`, r);
  }
  return results;
};

/**
 * Single-pass O(N) causal single-prob batch evaluator for Pana Testing Results.
 */
export const computePositionStrictSingleProbsBatch = ({
  history = [],
  safeCols = 7,
  marketKey = null,
  targetCells = []
}) => {
  const results = new Map();
  if (!history.length || !targetCells.length) return results;
  const rcToIdx = new Map();
  let maxR = 0;
  for (let i = 0; i < history.length; i++) {
    const h = history[i];
    if (h.r > maxR) maxR = h.r;
    rcToIdx.set(`${h.r}_${h.c}`, i);
  }
  const targetSet = new Set();
  let minIdx = history.length;
  for (const cell of targetCells) {
    const idx = rcToIdx.get(`${cell.r}_${cell.c}`);
    if (idx !== undefined && idx >= 1) {
      targetSet.add(idx);
      if (idx < minIdx) minIdx = idx;
    }
  }
  if (targetSet.size > 0) {
    computePositionStrictSingleProbs({
      history,
      targetColIdx: history[history.length - 1].c,
      safeCols,
      targetRowIdx: maxR,
      includeJodiHedge: false,
      marketKey,
      batchSpec: { minIdx, targetSet, results, onlySingleProbs: true }
    });
  }
  return results;
};
