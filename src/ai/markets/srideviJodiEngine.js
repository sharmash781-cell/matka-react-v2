// Pure ES module: Dedicated SRIDEVI Jodi & +Total Pattern Engine
//
// Strictly causal, zero-lookahead, zero per-draw Set/Map allocation engine built
// specifically for SRIDEVI's validated internal structure:
//   1. OC-Ref Base (7d overheat, 20-29d drought, same-week carry/guard, Mon C<->O)
//   2. User AI Digit Rules (Close-Sum C1+C2->O/cutC, Triangle Cross, Vert/Horiz Seq, ±1)
//   3. SRIDEVI Cross-Lag & Diagonal Position Guards (L4/L5/L6/L9/L10/L11/L12/Wk1/DiagL1/DiagR1)
//   4. Dedicated SRIDEVI +Total Matrix (Lag-2 +Total Markov + DoW) & User +Total Rules
//      (Lag-2 +T, Close-Sum C1+C2, Tot-Sum T1+T2, Lag-(5,2) O+C, Mon Close Double,
//       Mon Open, MonO+p1O, DiagR1 CutC, LeftVert 2-Total Cut, Same-Week +T, Wk1 Red)
//   5. SRIDEVI Exact-Jodi Echoes (L1/L2/L3-5/Wk1/L8-11/Wk2-3/Wk4)
//   6. SRIDEVI Anti-Variant & Structural Coupling (non-red parity, L6/L7/Wk1/Wk3/Wk4/Wk5/Diag/Mon)
//   7. Post-Temper IPF Total-Jodi Alignment (0.85) + 6% causal EMA + Top-2 Total-Aligned ranking
//
// Note: NEVER mutates Open/Close Top-3 or OTC3 probabilities exported by jodiPositionEngine.js.

export const SRIDEVI_JODI_ENGINE_META = {
  engineName: 'SRIDEVI Dedicated Jodi Engine',
  labels: ['OC-Ref', 'SR-Totals', 'ExactEcho', 'AntiVar-IPF'],
  weights: [0.22, 0.28, 0.22, 0.28],
  topJodiModel: 'Total-Aligned IPF'
};

const SRIDEVI_EMA_BETA = 0.06;
const SRIDEVI_POST_IPF = 0.85;
const SRIDEVI_PT_GAMMA = 0.80;
const SRIDEVI_TEMP = 0.64;

const cutDigit = (d) => (d + 5) % 10;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const shrinkLift = (h, n, prior, lo, hi) => clamp((h + prior) / (n * 0.1 + prior), lo, hi);
const shrinkRate = (h, n, baseP, priorN, lo, hi) => clamp(((h + priorN * baseP) / (n + priorN)) / baseP, lo, hi);

const normalize10Into = (buf) => {
  let s = 0;
  for (let d = 0; d < 10; d++) {
    const v = buf[d];
    if (v > 0 && Number.isFinite(v)) s += v;
    else buf[d] = 0;
  }
  if (s > 0) {
    const inv = 1 / s;
    for (let d = 0; d < 10; d++) buf[d] *= inv;
  } else {
    buf.fill(0.1);
  }
};

const buildTotalAlignedRanking = (probs, top2A, top2B) => {
  const inT2 = [];
  const rest = [];
  for (let j = 0; j < 100; j++) {
    const pt = ((j / 10) | 0) + (j % 10);
    const pMod = pt >= 10 ? pt - 10 : pt;
    if (pMod === top2A || pMod === top2B) inT2.push(j);
    else rest.push(j);
  }
  inT2.sort((a, b) => probs[b] - probs[a]);
  rest.sort((a, b) => probs[b] - probs[a]);
  return inT2.concat(rest);
};

const getTop2Digits = (arr) => {
  let t1 = 0, t2 = 1;
  let v1 = -1, v2 = -1;
  for (let d = 0; d < 10; d++) {
    const v = arr[d];
    if (v > v1) {
      v2 = v1; t2 = t1;
      v1 = v; t1 = d;
    } else if (v > v2) {
      v2 = v; t2 = d;
    }
  }
  return [t1, t2];
};

const getTop3Digits = (arr) => {
  let t1 = 0, t2 = 1, t3 = 2;
  let v1 = -1, v2 = -1, v3 = -1;
  for (let d = 0; d < 10; d++) {
    const v = arr[d];
    if (v > v1) {
      v3 = v2; t3 = t2;
      v2 = v1; t2 = t1;
      v1 = v; t1 = d;
    } else if (v > v2) {
      v3 = v2; t3 = t2;
      v2 = v; t2 = d;
    } else if (v > v3) {
      v3 = v; t3 = d;
    }
  }
  return [t1, t2, t3];
};

/**
 * Factory creating a stateful, strictly causal SRIDEVI Jodi Engine bound to a single
 * prediction pass's history, jMeta, and flat jGridIdx lookup table.
 */
export const createSrideviJodiEngine = ({ history, jMeta, jGridIdx, maxRow, cols }) => {
  const safeCols = Math.max(1, cols);

  // Flat typed state matrices
  const jointOC = Array.from({ length: 10 }, () => new Float64Array(10));
  const oTot = new Float64Array(10);
  const ptM2 = Array.from({ length: 10 }, () => new Float64Array(10));
  const ptDow = Array.from({ length: safeCols }, () => new Float64Array(10));
  const o7 = new Int32Array(10);
  const c7 = new Int32Array(10);
  const lastO = new Int32Array(10).fill(-999);
  const lastC = new Int32Array(10).fill(-999);

  // Reusable same-week stamp buffers (zero per-draw allocations)
  const swOSeen = new Int32Array(10).fill(-1);
  const swCSeen = new Int32Array(10).fill(-1);
  const swPTSeen = new Int32Array(10).fill(-1);
  const swNonMonOBuf = new Int32Array(safeCols);
  const swAllCBuf = new Int32Array(safeCols);
  const swAllPTBuf = new Int32Array(safeCols);
  let swNonMonOLen = 0;
  let swAllCLen = 0;
  let swAllPTLen = 0;
  let swStamp = 0;

  // Reusable scoring scratch buffers
  const roBuf = new Float64Array(10);
  const rcBuf = new Float64Array(10);
  const ptBuf = new Float64Array(10);
  const baseJBuf = new Float64Array(100);
  const rawBuf = new Float64Array(100);
  const finalBuf = new Float64Array(100);
  const rPTBuf = new Float64Array(10);
  const fPTBuf = new Float64Array(10);
  const ptPowBuf = new Float64Array(10);
  let emaRaw = null;

  // Group 1: OC-Ref Base (ocBase)
  let c7hH = 0, c7hN = 0;
  let o7hH = 0, o7hN = 0;
  let og20H = 0, og20N = 0;
  let cg20H = 0, cg20N = 0;
  let swOOH = 0, swOON = 0;
  let swCOH = 0, swCON = 0;
  let monCOH = 0, monCON = 0;
  let monOCH = 0, monOCN = 0;

  // Group 2: User AI Digit Rules (ocUser)
  let hpOH = 0, hpON = 0;
  let hpCH = 0, hpCN = 0;
  let oC1C2H = 0, oC1C2N = 0;
  let cCutC1C2H = 0, cCutC1C2N = 0;
  let oL1p1H = 0, oL1p1N = 0;
  let cWk1p1H = 0, cWk1p1N = 0;
  let oTriH = 0, oTriN = 0;
  let vpOH = 0, vpON = 0;
  let vpCH = 0, vpCN = 0;

  // Group 3: SRIDEVI Cross-Lag & Diagonal Position Guards (ocLags)
  let ocL4H = 0, ocL4N = 0;
  let coL5H = 0, coL5N = 0;
  let cOOL6H = 0, cOOL6N = 0;
  let cCCL6H = 0, cCCL6N = 0;
  let cCOL6H = 0, cCOL6N = 0;
  let cOOL9H = 0, cOOL9N = 0;
  let ccL9H = 0, ccL9N = 0;
  let ccL10H = 0, ccL10N = 0;
  let ocL11H = 0, ocL11N = 0;
  let cOOL12H = 0, cOOL12N = 0;
  let cCOL12H = 0, cCOL12N = 0;
  let cOOWk1H = 0, cOOWk1N = 0;
  let cCOWk1H = 0, cCOWk1N = 0;
  let cOCWk1H = 0, cOCWk1N = 0;
  let cDL1oH = 0, cDL1oN = 0;
  let oCDR1oH = 0, oCDR1oN = 0;
  let cDR1oH = 0, cDR1oN = 0;
  let cCDR1oH = 0, cCDR1oN = 0;
  let cCDR1cH = 0, cCDR1cN = 0;

  // Group 5: Dedicated SRIDEVI +Total Rules (ptRules)
  let ptL2H = 0, ptL2N = 0;
  let ptCL2H = 0, ptCL2N = 0;
  let ptL1p1H = 0, ptL1p1N = 0;
  let ptL1m1H = 0, ptL1m1N = 0;
  let ptCL2oH = 0, ptCL2oN = 0;
  let ptTS12H = 0, ptTS12N = 0;
  let ptCS12H = 0, ptCS12N = 0;
  let ptL52OCH = 0, ptL52OCN = 0;
  let ptMCDH = 0, ptMCDN = 0;
  let ptMOH = 0, ptMON = 0;
  let ptMOp1OH = 0, ptMOp1ON = 0;
  let ptCDR1cH = 0, ptCDR1cN = 0;
  let ptCLVH = 0, ptCLVN = 0;
  let ptSWH = 0, ptSWN = 0;
  let ptRWk1H = 0, ptRWk1N = 0;

  // Group 6: Exact-Jodi Echoes (exLags)
  let jL1H = 0, jL1N = 0;
  let jL2H = 0, jL2N = 0;
  let jL35H = 0, jL35N = 0;
  let jW1H = 0, jW1N = 0;
  let jL811H = 0, jL811N = 0;
  let jW23H = 0, jW23N = 0;
  let jW4H = 0, jW4N = 0;

  // Group 7: Anti-Variant & Structural Coupling (antiV)
  let eqH = 0, eqN = 0;
  let cutH = 0, cutN = 0;
  let nrPH = 0, nrPN = 0;
  let l1OFH = 0, l1OFN = 0;
  let l2OFH = 0, l2OFN = 0;
  let l6FH = 0, l6FN = 0;
  let l6CCH = 0, l6CCN = 0;
  let l7FH = 0, l7FN = 0;
  let l7RH = 0, l7RN = 0;
  let w1FH = 0, w1FN = 0;
  let w1RH = 0, w1RN = 0;
  let w1DH = 0, w1DN = 0;
  let w1COH = 0, w1CON = 0;
  let w3FH = 0, w3FN = 0;
  let w4FH = 0, w4FN = 0;
  let w4RH = 0, w4RN = 0;
  let w5FH = 0, w5FN = 0;
  let dLFH = 0, dLFN = 0;
  let dRFH = 0, dRFN = 0;
  let mFH = 0, mFN = 0;
  let mtL2H = 0, mtL2N = 0;
  let ccL1H = 0, ccL1N = 0;

  const getMetaAt = (r, c, maxIdx) => {
    if (r < 0 || r > maxRow || c < 0 || c >= safeCols) return null;
    const gi = jGridIdx[r * safeCols + c];
    return gi >= 0 && gi < maxIdx ? jMeta[gi] : null;
  };

  const collectSameWeek = (rT, cT, maxIdx) => {
    const stamp = ++swStamp;
    swNonMonOLen = 0;
    swAllCLen = 0;
    swAllPTLen = 0;
    if (rT < 0 || rT > maxRow) return stamp;
    const base = rT * safeCols;
    const limit = cT < safeCols ? cT : safeCols;
    for (let pc = 0; pc < limit; pc++) {
      const pi = jGridIdx[base + pc];
      if (pi >= 0 && pi < maxIdx) {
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
        if (swPTSeen[pm.pt] !== stamp) {
          swPTSeen[pm.pt] = stamp;
          swAllPTBuf[swAllPTLen++] = pm.pt;
        }
      }
    }
    return stamp;
  };

  const computeCoreDist = (pO, pC, cF, idxPos, rT, cT, lockedOpen, customBoost, collectLogs) => {
    const safeC = cT < 0 ? 0 : cT >= safeCols ? safeCols - 1 : cT;
    const p1 = idxPos >= 1 ? jMeta[idxPos - 1] : null;
    const p2 = idxPos >= 2 ? jMeta[idxPos - 2] : null;
    const p3 = idxPos >= 3 ? jMeta[idxPos - 3] : null;
    const p4 = idxPos >= 4 ? jMeta[idxPos - 4] : null;
    const p5 = idxPos >= 5 ? jMeta[idxPos - 5] : null;
    const p6 = idxPos >= 6 ? jMeta[idxPos - 6] : null;
    const p7 = idxPos >= 7 ? jMeta[idxPos - 7] : null;
    const p8 = idxPos >= 8 ? jMeta[idxPos - 8] : null;
    const p9 = idxPos >= 9 ? jMeta[idxPos - 9] : null;
    const p10 = idxPos >= 10 ? jMeta[idxPos - 10] : null;
    const p11 = idxPos >= 11 ? jMeta[idxPos - 11] : null;
    const p12 = idxPos >= 12 ? jMeta[idxPos - 12] : null;

    const wk1 = getMetaAt(rT - 1, safeC, idxPos);
    const wk2 = getMetaAt(rT - 2, safeC, idxPos);
    const wk3 = getMetaAt(rT - 3, safeC, idxPos);
    const wk4 = getMetaAt(rT - 4, safeC, idxPos);
    const wk5 = getMetaAt(rT - 5, safeC, idxPos);
    const dL1 = getMetaAt(rT - 1, safeC - 1, idxPos);
    const dR1 = getMetaAt(rT - 1, safeC + 1, idxPos);
    const left1 = safeC > 0 ? getMetaAt(rT, safeC - 1, idxPos) : null;
    const mon = safeC > 0 ? getMetaAt(rT, 0, idxPos) : null;
    collectSameWeek(rT, safeC, idxPos);

    // Lifts for Group 1: OC-Ref Base
    const c7hL = shrinkLift(c7hH, c7hN, 25, 0.75, 1.02);
    const o7hL = shrinkLift(o7hH, o7hN, 30, 0.84, 1.02);
    const og20L = shrinkLift(og20H, og20N, 35, 0.84, 1.02);
    const cg20L = shrinkLift(cg20H, cg20N, 40, 0.90, 1.02);
    const swOOL = shrinkLift(swOOH, swOON, 45, 0.96, 1.10);
    const swCOL = shrinkLift(swCOH, swCON, 45, 0.92, 1.04);
    const monCOL = shrinkLift(monCOH, monCON, 38, 0.84, 1.08);
    const monOCL = shrinkLift(monOCH, monOCN, 38, 0.86, 1.08);

    // Lifts for Group 2: User AI Digit Rules
    const hpOL = shrinkLift(hpOH, hpON, 38, 0.84, 1.05);
    const hpCL = shrinkLift(hpCH, hpCN, 32, 0.80, 1.04);
    const oC1C2L = shrinkLift(oC1C2H, oC1C2N, 35, 0.96, 1.16);
    const cCutC1C2L = shrinkLift(cCutC1C2H, cCutC1C2N, 30, 0.96, 1.20);
    const oL1p1L = shrinkLift(oL1p1H, oL1p1N, 34, 0.84, 1.04);
    const cWk1p1L = shrinkLift(cWk1p1H, cWk1p1N, 34, 0.84, 1.04);
    const oTriL = shrinkLift(oTriH, oTriN, 35, 0.96, 1.16);
    const vpOL = shrinkLift(vpOH, vpON, 30, 0.78, 1.04);
    const vpCL = shrinkLift(vpCH, vpCN, 30, 0.78, 1.04);

    // Lifts for Group 3: SRIDEVI Cross-Lag & Diagonal Guards
    const ocL4L = shrinkLift(ocL4H, ocL4N, 25, 0.74, 1.02);
    const coL5L = shrinkLift(coL5H, coL5N, 32, 0.82, 1.04);
    const cOOL6L = shrinkLift(cOOL6H, cOOL6N, 28, 0.78, 1.02);
    const cCCL6L = shrinkLift(cCCL6H, cCCL6N, 30, 0.80, 1.02);
    const cCOL6L = shrinkLift(cCOL6H, cCOL6N, 36, 0.84, 1.04);
    const cOOL9L = shrinkLift(cOOL9H, cOOL9N, 32, 0.82, 1.02);
    const ccL9L = shrinkLift(ccL9H, ccL9N, 35, 0.96, 1.16);
    const ccL10L = shrinkLift(ccL10H, ccL10N, 35, 0.96, 1.16);
    const ocL11L = shrinkLift(ocL11H, ocL11N, 28, 0.98, 1.22);
    const cOOL12L = shrinkLift(cOOL12H, cOOL12N, 32, 0.80, 1.02);
    const cCOL12L = shrinkLift(cCOL12H, cCOL12N, 30, 0.98, 1.20);
    const cOOWk1L = shrinkLift(cOOWk1H, cOOWk1N, 32, 0.82, 1.04);
    const cCOWk1L = shrinkLift(cCOWk1H, cCOWk1N, 36, 0.84, 1.04);
    const cOCWk1L = shrinkLift(cOCWk1H, cOCWk1N, 32, 0.82, 1.04);
    const cDL1oL = shrinkLift(cDL1oH, cDL1oN, 30, 0.78, 1.04);
    const oCDR1oL = shrinkLift(oCDR1oH, oCDR1oN, 32, 0.82, 1.04);
    const cDR1oL = shrinkLift(cDR1oH, cDR1oN, 32, 0.82, 1.04);
    const cCDR1oL = shrinkLift(cCDR1oH, cCDR1oN, 32, 0.82, 1.04);
    const cCDR1cL = shrinkLift(cCDR1cH, cCDR1cN, 32, 0.80, 1.04);

    // Apply OC-Ref onto scratch buffers (never mutates pO / pC!)
    for (let d = 0; d < 10; d++) {
      roBuf[d] = pO[d];
      rcBuf[d] = pC[d];
    }

    // Close-side OC-Ref (applied normally AND under Live Open Lock)
    if (idxPos >= 40) {
      for (let d = 0; d < 10; d++) {
        if (c7[d] >= 3) rcBuf[d] *= c7hL;
        const gC = idxPos - lastC[d];
        if (gC >= 20 && gC < 30) rcBuf[d] *= cg20L;
      }
    }
    if (mon) rcBuf[mon.o] *= monOCL;
    if (p1 && p2) {
      if (p1.cl !== p2.cl) rcBuf[(2 * p1.cl - p2.cl + 20) % 10] *= hpCL;
      rcBuf[cutDigit((p1.cl + p2.cl) % 10)] *= cCutC1C2L;
    }
    if (p4) rcBuf[p4.o] *= ocL4L;
    if (p6) rcBuf[cutDigit(p6.cl)] *= cCCL6L;
    if (p9) rcBuf[p9.cl] *= ccL9L;
    if (p10) rcBuf[p10.cl] *= ccL10L;
    if (p11) rcBuf[p11.o] *= ocL11L;
    if (wk1) {
      rcBuf[cutDigit(wk1.o)] *= cOCWk1L;
      rcBuf[(wk1.cl + 1) % 10] *= cWk1p1L;
    }
    if (wk1 && wk2 && wk1.cl !== wk2.cl) rcBuf[(2 * wk1.cl - wk2.cl + 20) % 10] *= vpCL;
    if (dL1) rcBuf[dL1.o] *= cDL1oL;
    if (dR1) {
      rcBuf[dR1.o] *= cDR1oL;
      rcBuf[cutDigit(dR1.o)] *= cCDR1oL;
      rcBuf[cutDigit(dR1.cl)] *= cCDR1cL;
    }
    normalize10Into(rcBuf);

    // Open-side OC-Ref (ONLY when Open is NOT locked)
    if (lockedOpen === null) {
      if (idxPos >= 40) {
        for (let d = 0; d < 10; d++) {
          if (o7[d] >= 3) roBuf[d] *= o7hL;
          const gO = idxPos - lastO[d];
          if (gO >= 20 && gO < 30) roBuf[d] *= og20L;
        }
      }
      for (let q = 0; q < swNonMonOLen; q++) roBuf[swNonMonOBuf[q]] *= swOOL;
      for (let q = 0; q < swAllCLen; q++) roBuf[swAllCBuf[q]] *= swCOL;
      if (mon) roBuf[mon.cl] *= monCOL;
      if (p1 && p2) {
        if (p1.o !== p2.o) roBuf[(2 * p1.o - p2.o + 20) % 10] *= hpOL;
        roBuf[(p1.cl + p2.cl) % 10] *= oC1C2L;
      }
      if (p1) roBuf[(p1.o + 1) % 10] *= oL1p1L;
      if (p5) roBuf[p5.cl] *= coL5L;
      if (p6) {
        roBuf[cutDigit(p6.o)] *= cOOL6L;
        roBuf[cutDigit(p6.cl)] *= cCOL6L;
      }
      if (p9) roBuf[cutDigit(p9.o)] *= cOOL9L;
      if (p12) {
        roBuf[cutDigit(p12.o)] *= cOOL12L;
        roBuf[cutDigit(p12.cl)] *= cCOL12L;
      }
      if (wk1) {
        roBuf[cutDigit(wk1.o)] *= cOOWk1L;
        roBuf[cutDigit(wk1.cl)] *= cCOWk1L;
        if (p1) roBuf[(p1.cl + wk1.o) % 10] *= oTriL;
      }
      if (wk1 && wk2 && wk1.o !== wk2.o) roBuf[(2 * wk1.o - wk2.o + 20) % 10] *= vpOL;
      if (dR1) roBuf[cutDigit(dR1.o)] *= oCDR1oL;
      normalize10Into(roBuf);
    }

    const refO = lockedOpen !== null ? pO : roBuf;
    const refC = rcBuf;

    // Group 4 & 5: Dedicated SRIDEVI +Total Matrix & Rules
    const ptL2L = shrinkLift(ptL2H, ptL2N, 22, 0.95, 1.30);
    const ptCL2L = shrinkLift(ptCL2H, ptCL2N, 35, 0.84, 1.04);
    const ptL1p1L = shrinkLift(ptL1p1H, ptL1p1N, 28, 0.78, 1.02);
    const ptL1m1L = shrinkLift(ptL1m1H, ptL1m1N, 32, 0.82, 1.02);
    const ptCL2oL = shrinkLift(ptCL2oH, ptCL2oN, 30, 0.80, 1.02);
    const ptTS12L = shrinkLift(ptTS12H, ptTS12N, 30, 0.96, 1.22);
    const ptCS12L = shrinkLift(ptCS12H, ptCS12N, 36, 0.96, 1.16);
    const ptL52OCL = shrinkLift(ptL52OCH, ptL52OCN, 30, 0.96, 1.20);
    const ptMCDL = shrinkLift(ptMCDH, ptMCDN, 28, 0.96, 1.22);
    const ptMOL = shrinkLift(ptMOH, ptMON, 34, 0.96, 1.18);
    const ptMOp1OL = shrinkLift(ptMOp1OH, ptMOp1ON, 34, 0.96, 1.18);
    const ptCDR1cL = shrinkLift(ptCDR1cH, ptCDR1cN, 36, 0.96, 1.16);
    const ptCLVL = shrinkLift(ptCLVH, ptCLVN, 38, 0.96, 1.15);
    const ptSWL = shrinkLift(ptSWH, ptSWN, 50, 0.98, 1.10);
    const ptRWk1L = shrinkLift(ptRWk1H, ptRWk1N, 25, 0.78, 1.04);

    let sM2 = 0, sDw = 0;
    if (p2) {
      const mRow = ptM2[p2.pt];
      for (let d = 0; d < 10; d++) sM2 += mRow[d];
    }
    const dwRow = ptDow[safeC];
    for (let d = 0; d < 10; d++) sDw += dwRow[d];
    for (let d = 0; d < 10; d++) {
      const m2P = p2 ? (ptM2[p2.pt][d] + 30) / (sM2 + 300) : 0.1;
      const dwP = (dwRow[d] + 40) / (sDw + 400);
      ptBuf[d] = 0.045 + 0.40 * m2P + 0.15 * dwP;
    }
    if (p2) {
      ptBuf[p2.pt] *= ptL2L;
      ptBuf[cutDigit(p2.pt)] *= ptCL2L;
      ptBuf[cutDigit(p2.o)] *= ptCL2oL;
    }
    if (p1) {
      ptBuf[(p1.pt + 1) % 10] *= ptL1p1L;
      ptBuf[(p1.pt + 9) % 10] *= ptL1m1L;
    }
    if (p1 && p2) {
      ptBuf[(p1.pt + p2.pt) % 10] *= ptTS12L;
      ptBuf[(p1.cl + p2.cl) % 10] *= ptCS12L;
    }
    if (p5 && p2) ptBuf[(p5.o + p2.cl) % 10] *= ptL52OCL;
    if (mon) {
      ptBuf[(mon.cl * 2) % 10] *= ptMCDL;
      ptBuf[mon.o] *= ptMOL;
      if (p1) ptBuf[(mon.o + p1.o) % 10] *= ptMOp1OL;
    }
    if (dR1) ptBuf[cutDigit(dR1.cl)] *= ptCDR1cL;
    if (left1 && dL1) ptBuf[cutDigit((dL1.pt + left1.pt) % 10)] *= ptCLVL;
    for (let q = 0; q < swAllPTLen; q++) ptBuf[swAllPTBuf[q]] *= ptSWL;
    if (wk1 && wk1.isRed) ptBuf[wk1.pt] *= ptRWk1L;
    normalize10Into(ptBuf);

    // Group 6 & 7 lifts
    const eqL = shrinkLift(eqH, eqN, 25, 0.80, 1.28);
    const cutL = shrinkLift(cutH, cutN, 25, 0.80, 1.20);
    const nrPL = shrinkRate(nrPH, nrPN, 0.50, 260, 0.92, 1.08);
    const nrDPL = 2.0 - nrPL;

    const l1ExL = shrinkRate(jL1H, jL1N, 0.01, 220, 0.85, 1.55);
    const l1ExPow = Math.pow(l1ExL, 0.75);
    const l2ExL = shrinkRate(jL2H, jL2N, 0.01, 200, 0.85, 1.75);
    const l35ExL = shrinkRate(jL35H, jL35N, 0.03, 220, 0.90, 1.40);
    const wk1ExL = shrinkRate(jW1H, jW1N, 0.01, 200, 0.90, 1.65);
    const l811ExL = shrinkRate(jL811H, jL811N, 0.04, 220, 0.92, 1.45);
    const wk23ExL = shrinkRate(jW23H, jW23N, 0.02, 260, 0.92, 1.35);
    const wk4ExL = shrinkRate(jW4H, jW4N, 0.01, 260, 0.55, 1.02);

    const l1OFL = shrinkRate(l1OFH, l1OFN, 0.04, 260, 0.92, 1.22);
    const l2OFL = shrinkRate(l2OFH, l2OFN, 0.04, 260, 0.92, 1.20);
    const l6FL = shrinkRate(l6FH, l6FN, 0.072, 220, 0.72, 1.02);
    const l6CCL = shrinkRate(l6CCH, l6CCN, 0.01, 280, 0.60, 1.02);
    const l7FL = shrinkRate(l7FH, l7FN, 0.072, 220, 0.72, 1.02);
    const l7RL = shrinkRate(l7RH, l7RN, 0.009, 260, 0.50, 1.02);
    const w1FL = shrinkRate(w1FH, w1FN, 0.072, 220, 0.72, 1.02);
    const w1RL = shrinkRate(w1RH, w1RN, 0.009, 260, 0.50, 1.02);
    const w1DL = shrinkRate(w1DH, w1DN, 0.009, 280, 0.55, 1.02);
    const w1COL = shrinkRate(w1COH, w1CON, 0.01, 280, 0.60, 1.02);
    const w3FL = shrinkRate(w3FH, w3FN, 0.072, 260, 0.78, 1.02);
    const w4FL = shrinkRate(w4FH, w4FN, 0.072, 220, 0.72, 1.02);
    const w4RL = shrinkRate(w4RH, w4RN, 0.009, 260, 0.50, 1.02);
    const w5FL = shrinkRate(w5FH, w5FN, 0.072, 240, 0.75, 1.02);
    const dLFL = shrinkRate(dLFH, dLFN, 0.072, 260, 0.76, 1.02);
    const dRFL = shrinkRate(dRFH, dRFN, 0.072, 240, 0.74, 1.02);
    const mFL = shrinkRate(mFH, mFN, 0.072, 260, 0.78, 1.02);
    const mtL2L = shrinkLift(mtL2H, mtL2N, 38, 0.92, 1.16);
    const ccL1L = shrinkLift(ccL1H, ccL1N, 38, 0.92, 1.16);

    const patternLogs = collectLogs ? Array.from({ length: 100 }, () => []) : null;
    const p1J = p1 ? p1.idx : -1;
    const p2J = p2 ? p2.idx : -1;
    const p3J = p3 ? p3.idx : -1;
    const p4J = p4 ? p4.idx : -1;
    const p5J = p5 ? p5.idx : -1;
    const p6J = p6 ? p6.idx : -1;
    const p6CutC = p6 ? p6.o * 10 + cutDigit(p6.cl) : -1;
    const p7J = p7 ? p7.idx : -1;
    const p8J = p8 ? p8.idx : -1;
    const p9J = p9 ? p9.idx : -1;
    const p10J = p10 ? p10.idx : -1;
    const p11J = p11 ? p11.idx : -1;
    const w1J = wk1 ? wk1.idx : -1;
    const w1CutO = wk1 ? cutDigit(wk1.o) * 10 + wk1.cl : -1;
    const w2J = wk2 ? wk2.idx : -1;
    const w3J = wk3 ? wk3.idx : -1;
    const w4J = wk4 ? wk4.idx : -1;
    const w5J = wk5 ? wk5.idx : -1;

    const ptLogTS = p1 && p2 ? (p1.pt + p2.pt) % 10 : -1;
    const ptLogCS = p1 && p2 ? (p1.cl + p2.cl) % 10 : -1;
    const ptLogL52 = p5 && p2 ? (p5.o + p2.cl) % 10 : -1;
    const ptLogMCD = mon ? (mon.cl * 2) % 10 : -1;
    const ptLogMOp1O = mon && p1 ? (mon.o + p1.o) % 10 : -1;
    const ptLogCDR1c = dR1 ? cutDigit(dR1.cl) : -1;
    const ptLogCLV = left1 && dL1 ? cutDigit((dL1.pt + left1.pt) % 10) : -1;
    const oTriDigit = wk1 && p1 ? (p1.cl + wk1.o) % 10 : -1;
    const oC1C2Digit = p1 && p2 ? (p1.cl + p2.cl) % 10 : -1;

    baseJBuf.fill(0);
    let sBase = 0;

    const oStart = lockedOpen !== null ? lockedOpen : 0;
    const oEnd = lockedOpen !== null ? lockedOpen + 1 : 10;

    for (let o = oStart; o < oEnd; o++) {
      const cutO = cutDigit(o);
      const oMod5 = o % 5;
      const oDen = oTot[o] + 85;
      for (let c = 0; c < 10; c++) {
        const idx = o * 10 + c;
        const boost = customBoost ? customBoost[idx] : 1.0;
        let b;
        let cleanCoup = 1.0;
        if (lockedOpen !== null) {
          b = refO[o] * refC[c] * boost;
        } else {
          const sM = o === c ? eqL : c === cutO ? cutL : (o & 1) === (c & 1) ? nrPL : nrDPL;
          const residP = (jointOC[o][c] + 85 * cF[c] * sM) / oDen;
          cleanCoup = clamp(residP / Math.max(0.01, cF[c]), 0.78, 1.26);
          b = refO[o] * refC[c] * cleanCoup * boost;
        }

        const cMod5 = c % 5;
        const fk = oMod5 <= cMod5 ? oMod5 * 5 + cMod5 : cMod5 * 5 + oMod5;
        const pt = o + c >= 10 ? o + c - 10 : o + c;
        const mt = (10 - c + o) % 10;
        const cc = (o + 3 * c) % 10;
        const logs = collectLogs ? patternLogs[idx] : null;

        let m = 1.0;
        // Exact-Jodi Echoes
        if (idx === p1J) {
          m *= l1ExPow;
          if (logs && Math.abs(l1ExPow - 1) > 0.03) logs.push({ pts: Math.round((l1ExPow - 1) * 55), label: `SRIDEVI Lag-1 Exact Echo (×${l1ExPow.toFixed(2)})` });
        } else if (idx === p2J) {
          m *= l2ExL;
          if (logs && Math.abs(l2ExL - 1) > 0.03) logs.push({ pts: Math.round((l2ExL - 1) * 55), label: `SRIDEVI Lag-2 Exact Echo (×${l2ExL.toFixed(2)})` });
        } else if (idx === p3J || idx === p4J || idx === p5J) {
          m *= l35ExL;
          if (logs && Math.abs(l35ExL - 1) > 0.03) logs.push({ pts: Math.round((l35ExL - 1) * 45), label: `SRIDEVI Lag-3–5 Exact Echo (×${l35ExL.toFixed(2)})` });
        }
        if (idx === w1J) {
          m *= wk1ExL;
          if (logs && Math.abs(wk1ExL - 1) > 0.03) logs.push({ pts: Math.round((wk1ExL - 1) * 50), label: `SRIDEVI Wk-1 Exact Echo (×${wk1ExL.toFixed(2)})` });
        } else if (idx === p8J || idx === p9J || idx === p10J || idx === p11J) {
          m *= l811ExL;
          if (logs && Math.abs(l811ExL - 1) > 0.03) logs.push({ pts: Math.round((l811ExL - 1) * 42), label: `SRIDEVI Lag-8–11 Exact Echo (×${l811ExL.toFixed(2)})` });
        }
        if (idx === w2J || idx === w3J) {
          m *= wk23ExL;
          if (logs && Math.abs(wk23ExL - 1) > 0.03) logs.push({ pts: Math.round((wk23ExL - 1) * 40), label: `SRIDEVI Wk-2/3 Exact Echo (×${wk23ExL.toFixed(2)})` });
        }
        if (idx === w4J) {
          m *= wk4ExL;
          if (logs && wk4ExL < 0.94) logs.push({ pts: Math.round((wk4ExL - 1) * 40), label: `SRIDEVI Wk-4 Anti-Repeat (×${wk4ExL.toFixed(2)})` });
        }

        // Anti-Variant & Ordered Family
        if (p1 && oMod5 === p1.om5 && cMod5 === p1.cm5) {
          m *= l1OFL;
          if (logs && l1OFL > 1.03) logs.push({ pts: Math.round((l1OFL - 1) * 35), label: `Lag-1 Ordered Family carry (×${l1OFL.toFixed(2)})` });
        }
        if (p2 && oMod5 === p2.om5 && cMod5 === p2.cm5) {
          m *= l2OFL;
          if (logs && l2OFL > 1.03) logs.push({ pts: Math.round((l2OFL - 1) * 35), label: `Lag-2 Ordered Family carry (×${l2OFL.toFixed(2)})` });
        }
        if (p6) {
          if (fk === p6.fkNum && idx !== p6J) {
            m *= l6FL;
            if (logs && l6FL < 0.93) logs.push({ pts: Math.round((l6FL - 1) * 35), label: `Lag-6 Anti-Family guard (×${l6FL.toFixed(2)})` });
          }
          if (idx === p6CutC) {
            m *= l6CCL;
            if (logs && l6CCL < 0.93) logs.push({ pts: Math.round((l6CCL - 1) * 32), label: `Lag-6 Anti-CutClose guard (×${l6CCL.toFixed(2)})` });
          }
        }
        if (p7) {
          if (fk === p7.fkNum && idx !== p7J) {
            m *= l7FL;
            if (logs && l7FL < 0.93) logs.push({ pts: Math.round((l7FL - 1) * 35), label: `Lag-7 Anti-Family guard (×${l7FL.toFixed(2)})` });
          }
          if (p7.o !== p7.cl && idx === p7.revIdx) {
            m *= l7RL;
            if (logs && l7RL < 0.92) logs.push({ pts: Math.round((l7RL - 1) * 35), label: `Lag-7 Anti-Reverse guard (×${l7RL.toFixed(2)})` });
          }
        }
        if (wk1) {
          if (fk === wk1.fkNum && idx !== w1J) {
            m *= w1FL;
            if (logs && w1FL < 0.93) logs.push({ pts: Math.round((w1FL - 1) * 35), label: `Wk-1 Anti-Family guard (×${w1FL.toFixed(2)})` });
          }
          if (wk1.o !== wk1.cl && idx === wk1.revIdx) {
            m *= w1RL;
            if (logs && w1RL < 0.92) logs.push({ pts: Math.round((w1RL - 1) * 35), label: `Wk-1 Anti-Reverse guard (×${w1RL.toFixed(2)})` });
          }
          if (!wk1.isCut && idx === wk1.deadIdx) {
            m *= w1DL;
            if (logs && w1DL < 0.92) logs.push({ pts: Math.round((w1DL - 1) * 35), label: `Wk-1 Anti-Dead guard (×${w1DL.toFixed(2)})` });
          }
          if (idx === w1CutO) {
            m *= w1COL;
            if (logs && w1COL < 0.92) logs.push({ pts: Math.round((w1COL - 1) * 32), label: `Wk-1 Anti-CutOpen guard (×${w1COL.toFixed(2)})` });
          }
        }
        if (wk3 && fk === wk3.fkNum && idx !== w3J) {
          m *= w3FL;
          if (logs && w3FL < 0.93) logs.push({ pts: Math.round((w3FL - 1) * 30), label: `Wk-3 Anti-Family guard (×${w3FL.toFixed(2)})` });
        }
        if (wk4) {
          if (fk === wk4.fkNum && idx !== w4J) {
            m *= w4FL;
            if (logs && w4FL < 0.93) logs.push({ pts: Math.round((w4FL - 1) * 35), label: `Wk-4 Anti-Family guard (×${w4FL.toFixed(2)})` });
          }
          if (wk4.o !== wk4.cl && idx === wk4.revIdx) {
            m *= w4RL;
            if (logs && w4RL < 0.92) logs.push({ pts: Math.round((w4RL - 1) * 35), label: `Wk-4 Anti-Reverse guard (×${w4RL.toFixed(2)})` });
          }
        }
        if (wk5 && fk === wk5.fkNum && idx !== w5J) {
          m *= w5FL;
          if (logs && w5FL < 0.93) logs.push({ pts: Math.round((w5FL - 1) * 30), label: `Wk-5 Anti-Family guard (×${w5FL.toFixed(2)})` });
        }
        if (dL1 && fk === dL1.fkNum && idx !== dL1.idx) {
          m *= dLFL;
          if (logs && dLFL < 0.93) logs.push({ pts: Math.round((dLFL - 1) * 30), label: `Diag-L Anti-Family guard (×${dLFL.toFixed(2)})` });
        }
        if (dR1 && fk === dR1.fkNum && idx !== dR1.idx) {
          m *= dRFL;
          if (logs && dRFL < 0.93) logs.push({ pts: Math.round((dRFL - 1) * 30), label: `Diag-R Anti-Family guard (×${dRFL.toFixed(2)})` });
        }
        if (mon && fk === mon.fkNum && idx !== mon.idx) {
          m *= mFL;
          if (logs && mFL < 0.93) logs.push({ pts: Math.round((mFL - 1) * 30), label: `Monday Anti-Family guard (×${mFL.toFixed(2)})` });
        }
        if (p2 && mt === p2.mt) {
          m *= mtL2L;
          if (logs && Math.abs(mtL2L - 1) > 0.03) logs.push({ pts: Math.round((mtL2L - 1) * 38), label: `Lag-2 -Total ${mt} repeat (×${mtL2L.toFixed(2)})` });
        }
        if (p1 && cc === p1.cc) {
          m *= ccL1L;
          if (logs && Math.abs(ccL1L - 1) > 0.03) logs.push({ pts: Math.round((ccL1L - 1) * 38), label: `Lag-1 CloseCond ${cc} repeat (×${ccL1L.toFixed(2)})` });
        }

        if (logs) {
          if (lockedOpen === null && cleanCoup > 1.03) {
            logs.push({ pts: Math.round((cleanCoup - 1) * 45), label: `Clean O${o}→C${c} coupling (×${cleanCoup.toFixed(2)})` });
          }
          if (lockedOpen === null && o === oC1C2Digit && oC1C2L > 1.03) {
            logs.push({ pts: Math.round((oC1C2L - 1) * 40), label: `User Close-Sum C1+C2→Open ${o} (×${oC1C2L.toFixed(2)})` });
          }
          if (lockedOpen === null && o === oTriDigit && oTriL > 1.03) {
            logs.push({ pts: Math.round((oTriL - 1) * 40), label: `Triangle Cross → Open ${o} (×${oTriL.toFixed(2)})` });
          }
          if (p2 && pt === p2.pt && ptL2L > 1.03) {
            logs.push({ pts: Math.round((ptL2L - 1) * 48), label: `SR +Total Lag-2 ${pt} repeat (×${ptL2L.toFixed(2)})` });
          }
          if (pt === ptLogTS && ptTS12L > 1.03) {
            logs.push({ pts: Math.round((ptTS12L - 1) * 42), label: `User Tot-Sum T1+T2→+T ${pt} (×${ptTS12L.toFixed(2)})` });
          }
          if (pt === ptLogCS && ptCS12L > 1.03) {
            logs.push({ pts: Math.round((ptCS12L - 1) * 42), label: `User Close-Sum C1+C2→+T ${pt} (×${ptCS12L.toFixed(2)})` });
          }
          if (pt === ptLogL52 && ptL52OCL > 1.03) {
            logs.push({ pts: Math.round((ptL52OCL - 1) * 42), label: `User Lag-(5,2) O+C→+T ${pt} (×${ptL52OCL.toFixed(2)})` });
          }
          if (pt === ptLogMCD && ptMCDL > 1.03) {
            logs.push({ pts: Math.round((ptMCDL - 1) * 45), label: `Mon Close-Double → +T ${pt} (×${ptMCDL.toFixed(2)})` });
          }
          if (mon && pt === mon.o && ptMOL > 1.03) {
            logs.push({ pts: Math.round((ptMOL - 1) * 35), label: `Mon Open → +T ${pt} (×${ptMOL.toFixed(2)})` });
          }
          if (pt === ptLogMOp1O && ptMOp1OL > 1.03) {
            logs.push({ pts: Math.round((ptMOp1OL - 1) * 35), label: `MonO+PrevO → +T ${pt} (×${ptMOp1OL.toFixed(2)})` });
          }
          if (pt === ptLogCDR1c && ptCDR1cL > 1.03) {
            logs.push({ pts: Math.round((ptCDR1cL - 1) * 35), label: `DiagR1 CutC → +T ${pt} (×${ptCDR1cL.toFixed(2)})` });
          }
          if (pt === ptLogCLV && ptCLVL > 1.03) {
            logs.push({ pts: Math.round((ptCLVL - 1) * 35), label: `LeftVert 2-Total Cut → +T ${pt} (×${ptCLVL.toFixed(2)})` });
          }
          if (lockedOpen === null && p1 && p2 && c === cutDigit((p1.cl + p2.cl) % 10) && cCutC1C2L > 1.03) {
            logs.push({ pts: Math.round((cCutC1C2L - 1) * 38), label: `User Cut Close-Sum → Close ${c} (×${cCutC1C2L.toFixed(2)})` });
          }
        }

        const v = b * m;
        baseJBuf[idx] = v;
        sBase += v;
      }
    }

    if (sBase > 0) {
      const invBase = 1 / sBase;
      for (let j = 0; j < 100; j++) baseJBuf[j] *= invBase;
    }

    // Pre-temper with SRIDEVI +Total coupling (precompute 10 pt powers instead of 100)
    for (let pt = 0; pt < 10; pt++) {
      ptPowBuf[pt] = Math.pow(clamp(ptBuf[pt] / 0.1, 0.55, 1.85), SRIDEVI_PT_GAMMA);
    }
    rawBuf.fill(0);
    let sRaw = 0;
    for (let o = oStart; o < oEnd; o++) {
      for (let c = 0; c < 10; c++) {
        const idx = o * 10 + c;
        const pt = o + c >= 10 ? o + c - 10 : o + c;
        const v = Math.pow(Math.max(1e-9, baseJBuf[idx] * ptPowBuf[pt]), SRIDEVI_TEMP);
        rawBuf[idx] = v;
        sRaw += v;
      }
    }
    if (sRaw > 0) {
      const invRaw = 1 / sRaw;
      for (let j = 0; j < 100; j++) rawBuf[j] *= invRaw;
    }

    if (lockedOpen !== null) {
      finalBuf.fill(0);
      for (let c = 0; c < 10; c++) {
        const j = lockedOpen * 10 + c;
        finalBuf[j] = rawBuf[j];
      }
    } else {
      // Post-temper IPF (0.85) onto dedicated SRIDEVI +Total posterior
      rPTBuf.fill(0);
      for (let j = 0; j < 100; j++) {
        const o = (j / 10) | 0;
        const c = j % 10;
        rPTBuf[o + c >= 10 ? o + c - 10 : o + c] += rawBuf[j];
      }
      let sFin = 0;
      for (let j = 0; j < 100; j++) {
        const o = (j / 10) | 0;
        const c = j % 10;
        const pt = o + c >= 10 ? o + c - 10 : o + c;
        const tgt = (1 - SRIDEVI_POST_IPF) * rPTBuf[pt] + SRIDEVI_POST_IPF * ptBuf[pt];
        const v = rawBuf[j] * (tgt / Math.max(1e-6, rPTBuf[pt]));
        finalBuf[j] = v;
        sFin += v;
      }
      if (sFin > 0) {
        const invFin = 1 / sFin;
        for (let j = 0; j < 100; j++) finalBuf[j] *= invFin;
      }
    }

    if (!collectLogs) return null;

    const top2PT = getTop2Digits(ptBuf);
    return {
      patternLogs,
      jodiLifts: {
        eqL, cutL, nrPL,
        l1ExLift: l1ExPow,
        l2ExLift: l2ExL,
        l23ExLift: l2ExL,
        l410ExLift: l35ExL,
        wk1ExLift: wk1ExL,
        l811ExLift: l811ExL,
        wk23ExLift: wk23ExL,
        wk4ExLift: wk4ExL,
        l1OrdFLift: l1OFL,
        l2OrdFLift: l2OFL,
        l6FamLift: l6FL,
        wk1FamLift: w1FL,
        wk1RevLift: w1RL,
        wk1DeadLift: w1DL,
        dLFamLift: dLFL,
        dRFamLift: dRFL,
        monFamLift: mFL,
        ptL2Lift: ptL2L,
        mtL2Lift: mtL2L,
        ccL1Lift: ccL1L,
        uCsLift: ptCS12L,
        ptTS12Lift: ptTS12L,
        ptL52OCLift: ptL52OCL,
        ptMCDLift: ptMCDL,
        ptSWLift: ptSWL,
        c7HotL: c7hL,
        swOOL,
        monCOL,
        top2PTPreview: top2PT
      }
    };
  };

  const stepCausal = (i, aO, aC, cF, recentAudit) => {
    const cur = history[i];
    const curM = jMeta[i];
    if (!cur || !curM) return;

    computeCoreDist(aO, aC, cF, i, cur.r, cur.c, null, null, false);

    if (!emaRaw) {
      emaRaw = new Float64Array(finalBuf);
    } else {
      const keep = 1 - SRIDEVI_EMA_BETA;
      for (let j = 0; j < 100; j++) {
        emaRaw[j] = keep * finalBuf[j] + SRIDEVI_EMA_BETA * emaRaw[j];
      }
    }

    if (recentAudit) {
      // Marginalize smoothed posterior into +Totals
      fPTBuf.fill(0);
      for (let j = 0; j < 100; j++) {
        const v = emaRaw[j];
        if (v > 0) {
          const o = (j / 10) | 0;
          const c = j % 10;
          fPTBuf[o + c >= 10 ? o + c - 10 : o + c] += v;
        }
      }
      const [pt1, pt2, pt3] = getTop3Digits(fPTBuf);
      if (pt1 === curM.pt || pt2 === curM.pt || pt3 === curM.pt) {
        recentAudit.top3TotalPass++;
      }

      // Top-3 Total-Aligned Jodis (strictly inside Top-2 +Totals)
      let b1 = -1, b2 = -1, b3 = -1;
      let s1 = -1, s2 = -1, s3 = -1;
      for (let j = 0; j < 100; j++) {
        const o = (j / 10) | 0;
        const c = j % 10;
        const pt = o + c >= 10 ? o + c - 10 : o + c;
        if (pt !== pt1 && pt !== pt2) continue;
        const v = emaRaw[j];
        if (v > s1) { s3 = s2; b3 = b2; s2 = s1; b2 = b1; s1 = v; b1 = j; }
        else if (v > s2) { s3 = s2; b3 = b2; s2 = v; b2 = j; }
        else if (v > s3) { s3 = v; b3 = j; }
      }
      const h3 = b1 === curM.idx || b2 === curM.idx || b3 === curM.idx;
      if (h3) recentAudit.top3JodiPass++;
      else if (curM.o !== curM.cl && (b1 === curM.revIdx || b2 === curM.revIdx || b3 === curM.revIdx)) {
        recentAudit.top3JodiRev++;
      }
    }
  };

  const observe = (i) => {
    const cur = history[i];
    const x = jMeta[i];
    if (cur && x) {
      const safeC = cur.c < 0 ? 0 : cur.c >= safeCols ? safeCols - 1 : cur.c;
      const p1 = i >= 1 ? jMeta[i - 1] : null;
      const p2 = i >= 2 ? jMeta[i - 2] : null;
      const p3 = i >= 3 ? jMeta[i - 3] : null;
      const p4 = i >= 4 ? jMeta[i - 4] : null;
      const p5 = i >= 5 ? jMeta[i - 5] : null;
      const p6 = i >= 6 ? jMeta[i - 6] : null;
      const p7 = i >= 7 ? jMeta[i - 7] : null;
      const p8 = i >= 8 ? jMeta[i - 8] : null;
      const p9 = i >= 9 ? jMeta[i - 9] : null;
      const p10 = i >= 10 ? jMeta[i - 10] : null;
      const p11 = i >= 11 ? jMeta[i - 11] : null;
      const p12 = i >= 12 ? jMeta[i - 12] : null;

      const wk1 = getMetaAt(cur.r - 1, safeC, i);
      const wk2 = getMetaAt(cur.r - 2, safeC, i);
      const wk3 = getMetaAt(cur.r - 3, safeC, i);
      const wk4 = getMetaAt(cur.r - 4, safeC, i);
      const wk5 = getMetaAt(cur.r - 5, safeC, i);
      const dL1 = getMetaAt(cur.r - 1, safeC - 1, i);
      const dR1 = getMetaAt(cur.r - 1, safeC + 1, i);
      const left1 = safeC > 0 ? getMetaAt(cur.r, safeC - 1, i) : null;
      const mon = safeC > 0 ? getMetaAt(cur.r, 0, i) : null;

      jointOC[x.o][x.cl]++;
      oTot[x.o]++;
      ptDow[safeC][x.pt]++;
      if (p2) ptM2[p2.pt][x.pt]++;

      eqN++; if (x.o === x.cl) eqH++;
      cutN++; if (x.isCut) cutH++;
      if (x.o !== x.cl && !x.isCut) {
        nrPN++;
        if ((x.o & 1) === (x.cl & 1)) nrPH++;
      }

      if (i >= 40) {
        for (let d = 0; d < 10; d++) {
          if (c7[d] >= 3) { c7hN++; if (x.cl === d) c7hH++; }
          if (o7[d] >= 3) { o7hN++; if (x.o === d) o7hH++; }
          const gO = i - lastO[d];
          if (gO >= 20 && gO < 30) { og20N++; if (x.o === d) og20H++; }
          const gC = i - lastC[d];
          if (gC >= 20 && gC < 30) { cg20N++; if (x.cl === d) cg20H++; }
        }
      }

      collectSameWeek(cur.r, safeC, i);
      for (let q = 0; q < swNonMonOLen; q++) { swOON++; if (x.o === swNonMonOBuf[q]) swOOH++; }
      for (let q = 0; q < swAllCLen; q++) { swCON++; if (x.o === swAllCBuf[q]) swCOH++; }
      for (let q = 0; q < swAllPTLen; q++) { ptSWN++; if (x.pt === swAllPTBuf[q]) ptSWH++; }

      if (mon) {
        monCON++; if (x.o === mon.cl) monCOH++;
        monOCN++; if (x.cl === mon.o) monOCH++;
        ptMCDN++; if (x.pt === (mon.cl * 2) % 10) ptMCDH++;
        ptMON++; if (x.pt === mon.o) ptMOH++;
        if (p1) { ptMOp1ON++; if (x.pt === (mon.o + p1.o) % 10) ptMOp1OH++; }
        if (x.idx !== mon.idx) { mFN++; if (x.fkNum === mon.fkNum) mFH++; }
      }
      if (p1) {
        oL1p1N++; if (x.o === (p1.o + 1) % 10) oL1p1H++;
        ptL1p1N++; if (x.pt === (p1.pt + 1) % 10) ptL1p1H++;
        ptL1m1N++; if (x.pt === (p1.pt + 9) % 10) ptL1m1H++;
        jL1N++; if (x.idx === p1.idx) jL1H++;
        l1OFN++; if (x.om5 === p1.om5 && x.cm5 === p1.cm5) l1OFH++;
        ccL1N++; if (x.cc === p1.cc) ccL1H++;
      }
      if (p1 && p2) {
        if (p1.o !== p2.o) { hpON++; if (x.o === (2 * p1.o - p2.o + 20) % 10) hpOH++; }
        if (p1.cl !== p2.cl) { hpCN++; if (x.cl === (2 * p1.cl - p2.cl + 20) % 10) hpCH++; }
        oC1C2N++; if (x.o === (p1.cl + p2.cl) % 10) oC1C2H++;
        cCutC1C2N++; if (x.cl === cutDigit((p1.cl + p2.cl) % 10)) cCutC1C2H++;
        ptL2N++; if (x.pt === p2.pt) ptL2H++;
        ptCL2N++; if (x.pt === cutDigit(p2.pt)) ptCL2H++;
        ptCL2oN++; if (x.pt === cutDigit(p2.o)) ptCL2oH++;
        ptTS12N++; if (x.pt === (p1.pt + p2.pt) % 10) ptTS12H++;
        ptCS12N++; if (x.pt === (p1.cl + p2.cl) % 10) ptCS12H++;
        jL2N++; if (x.idx === p2.idx) jL2H++;
        l2OFN++; if (x.om5 === p2.om5 && x.cm5 === p2.cm5) l2OFH++;
        mtL2N++; if (x.mt === p2.mt) mtL2H++;
      }
      if (p4) { ocL4N++; if (x.cl === p4.o) ocL4H++; }
      if (p5 && p2) {
        coL5N++; if (x.o === p5.cl) coL5H++;
        ptL52OCN++; if (x.pt === (p5.o + p2.cl) % 10) ptL52OCH++;
        if (p3 && p4) {
          jL35N++;
          if (x.idx === p3.idx || x.idx === p4.idx || x.idx === p5.idx) jL35H++;
        }
      }
      if (p6) {
        cOOL6N++; if (x.o === cutDigit(p6.o)) cOOL6H++;
        cCCL6N++; if (x.cl === cutDigit(p6.cl)) cCCL6H++;
        cCOL6N++; if (x.o === cutDigit(p6.cl)) cCOL6H++;
        if (x.idx !== p6.idx) { l6FN++; if (x.fkNum === p6.fkNum) l6FH++; }
        l6CCN++; if (x.idx === p6.o * 10 + cutDigit(p6.cl)) l6CCH++;
      }
      if (p7) {
        if (x.idx !== p7.idx) { l7FN++; if (x.fkNum === p7.fkNum) l7FH++; }
        if (p7.o !== p7.cl) { l7RN++; if (x.idx === p7.revIdx) l7RH++; }
      }
      if (p9) {
        cOOL9N++; if (x.o === cutDigit(p9.o)) cOOL9H++;
        ccL9N++; if (x.cl === p9.cl) ccL9H++;
      }
      if (p10) { ccL10N++; if (x.cl === p10.cl) ccL10H++; }
      if (p11) {
        ocL11N++; if (x.cl === p11.o) ocL11H++;
        if (p8 && p9 && p10) {
          jL811N++;
          if (x.idx === p8.idx || x.idx === p9.idx || x.idx === p10.idx || x.idx === p11.idx) jL811H++;
        }
      }
      if (p12) {
        cOOL12N++; if (x.o === cutDigit(p12.o)) cOOL12H++;
        cCOL12N++; if (x.o === cutDigit(p12.cl)) cCOL12H++;
      }
      if (wk1) {
        cOOWk1N++; if (x.o === cutDigit(wk1.o)) cOOWk1H++;
        cCOWk1N++; if (x.o === cutDigit(wk1.cl)) cCOWk1H++;
        cOCWk1N++; if (x.cl === cutDigit(wk1.o)) cOCWk1H++;
        cWk1p1N++; if (x.cl === (wk1.cl + 1) % 10) cWk1p1H++;
        if (p1) { oTriN++; if (x.o === (p1.cl + wk1.o) % 10) oTriH++; }
        if (wk1.o === wk1.cl || wk1.isCut) { ptRWk1N++; if (x.pt === wk1.pt) ptRWk1H++; }
        jW1N++; if (x.idx === wk1.idx) jW1H++;
        if (x.idx !== wk1.idx) { w1FN++; if (x.fkNum === wk1.fkNum) w1FH++; }
        if (wk1.o !== wk1.cl) { w1RN++; if (x.idx === wk1.revIdx) w1RH++; }
        if (!wk1.isCut) { w1DN++; if (x.idx === wk1.deadIdx) w1DH++; }
        w1CON++; if (x.idx === cutDigit(wk1.o) * 10 + wk1.cl) w1COH++;
      }
      if (wk1 && wk2) {
        if (wk1.o !== wk2.o) { vpON++; if (x.o === (2 * wk1.o - wk2.o + 20) % 10) vpOH++; }
        if (wk1.cl !== wk2.cl) { vpCN++; if (x.cl === (2 * wk1.cl - wk2.cl + 20) % 10) vpCH++; }
      }
      if (wk2 && wk3) {
        jW23N++; if (x.idx === wk2.idx || x.idx === wk3.idx) jW23H++;
      }
      if (wk3 && x.idx !== wk3.idx) { w3FN++; if (x.fkNum === wk3.fkNum) w3FH++; }
      if (wk4) {
        jW4N++; if (x.idx === wk4.idx) jW4H++;
        if (x.idx !== wk4.idx) { w4FN++; if (x.fkNum === wk4.fkNum) w4FH++; }
        if (wk4.o !== wk4.cl) { w4RN++; if (x.idx === wk4.revIdx) w4RH++; }
      }
      if (wk5 && x.idx !== wk5.idx) { w5FN++; if (x.fkNum === wk5.fkNum) w5FH++; }
      if (dL1) {
        cDL1oN++; if (x.cl === dL1.o) cDL1oH++;
        if (x.idx !== dL1.idx) { dLFN++; if (x.fkNum === dL1.fkNum) dLFH++; }
      }
      if (dR1) {
        oCDR1oN++; if (x.o === cutDigit(dR1.o)) oCDR1oH++;
        cDR1oN++; if (x.cl === dR1.o) cDR1oH++;
        cCDR1oN++; if (x.cl === cutDigit(dR1.o)) cCDR1oH++;
        cCDR1cN++; if (x.cl === cutDigit(dR1.cl)) cCDR1cH++;
        ptCDR1cN++; if (x.pt === cutDigit(dR1.cl)) ptCDR1cH++;
        if (x.idx !== dR1.idx) { dRFN++; if (x.fkNum === dR1.fkNum) dRFH++; }
      }
      if (left1 && dL1) {
        ptCLVN++; if (x.pt === cutDigit((dL1.pt + left1.pt) % 10)) ptCLVH++;
      }

      lastO[x.o] = i;
      lastC[x.cl] = i;
      o7[x.o]++;
      c7[x.cl]++;
    }

    if (i >= 7) {
      const old7M = jMeta[i - 7];
      if (old7M) {
        o7[old7M.o]--;
        c7[old7M.cl]--;
      }
    }
  };

  const buildFinalJodiProbs = (pO, pC, baseCloseP, targetRowIdx, targetColIdx, lockedOpen = null, customBoost = null) => {
    const meta = computeCoreDist(pO, pC, baseCloseP, history.length, targetRowIdx, targetColIdx, lockedOpen, customBoost, true);
    const out = new Array(100).fill(0);

    if (lockedOpen !== null) {
      let emaRowSum = 0;
      if (emaRaw) {
        for (let c = 0; c < 10; c++) emaRowSum += emaRaw[lockedOpen * 10 + c];
      }
      let outSum = 0;
      for (let c = 0; c < 10; c++) {
        const j = lockedOpen * 10 + c;
        const emaC = emaRaw && emaRowSum > 0 ? emaRaw[j] / emaRowSum : finalBuf[j];
        const v = (1 - SRIDEVI_EMA_BETA) * finalBuf[j] + SRIDEVI_EMA_BETA * emaC;
        out[j] = v;
        outSum += v;
      }
      if (outSum > 0) {
        const inv = 1 / outSum;
        for (let c = 0; c < 10; c++) out[lockedOpen * 10 + c] *= inv;
      }
      const lockedOrder = [];
      for (let c = 0; c < 10; c++) lockedOrder.push(lockedOpen * 10 + c);
      lockedOrder.sort((a, b) => out[b] - out[a]);
      const rest = [];
      for (let j = 0; j < 100; j++) {
        if (((j / 10) | 0) !== lockedOpen) rest.push(j);
      }
      const jl = meta.jodiLifts;
      return {
        jodiProbs: out,
        rankedIndices: lockedOrder.concat(rest),
        jodiPatternLogs: meta.patternLogs,
        jodiLifts: jl,
        marketAuditNotes: [
          `SRIDEVI Dedicated Jodi Engine (Live Open ${lockedOpen} Locked): Close OC-Ref + SRIDEVI +Total + ExactEcho + AntiVar`,
          `SRIDEVI Pattern Lifts: Lag1Ex ${jl.l1ExLift.toFixed(2)}x | Lag2Ex ${jl.l2ExLift.toFixed(2)}x | PT2 ${jl.ptL2Lift.toFixed(2)}x | MonCD ${jl.ptMCDLift.toFixed(2)}x | Lag52OC ${jl.ptL52OCLift.toFixed(2)}x | EMA 6%`
        ]
      };
    }

    let outSum = 0;
    for (let j = 0; j < 100; j++) {
      const v = emaRaw ? (1 - SRIDEVI_EMA_BETA) * finalBuf[j] + SRIDEVI_EMA_BETA * emaRaw[j] : finalBuf[j];
      out[j] = v;
      outSum += v;
    }
    if (outSum > 0) {
      const inv = 1 / outSum;
      for (let j = 0; j < 100; j++) out[j] *= inv;
    }

    fPTBuf.fill(0);
    for (let j = 0; j < 100; j++) {
      const o = (j / 10) | 0;
      const c = j % 10;
      fPTBuf[o + c >= 10 ? o + c - 10 : o + c] += out[j];
    }
    const [topPT1, topPT2] = getTop2Digits(fPTBuf);
    const rankedIndices = buildTotalAlignedRanking(out, topPT1, topPT2);
    const jl = meta.jodiLifts;

    return {
      jodiProbs: out,
      rankedIndices,
      jodiPatternLogs: meta.patternLogs,
      jodiLifts: jl,
      marketAuditNotes: [
        `SRIDEVI Dedicated Jodi Engine: Top-3 Jodis strictly aligned to Top-2 +Totals (${topPT1}, ${topPT2}) via IPF 85% + EMA 6%`,
        `SRIDEVI Lifts: Lag1Ex ${jl.l1ExLift.toFixed(2)}x | Lag2Ex ${jl.l2ExLift.toFixed(2)}x | Wk1Ex ${jl.wk1ExLift.toFixed(2)}x | PT2 ${jl.ptL2Lift.toFixed(2)}x | CloseSum ${jl.uCsLift.toFixed(2)}x | TotSum ${jl.ptTS12Lift.toFixed(2)}x | Lag52OC ${jl.ptL52OCLift.toFixed(2)}x | MonCD ${jl.ptMCDLift.toFixed(2)}x`
      ]
    };
  };

  const snapshotCausal = () => {
    const src = emaRaw || finalBuf;
    const out = new Array(100);
    let outSum = 0;
    for (let j = 0; j < 100; j++) {
      const v = src[j] > 0 ? src[j] : 0;
      out[j] = v;
      outSum += v;
    }
    if (outSum > 0) {
      const inv = 1 / outSum;
      for (let j = 0; j < 100; j++) out[j] *= inv;
    }
    fPTBuf.fill(0);
    for (let j = 0; j < 100; j++) {
      const o = (j / 10) | 0;
      const c = j % 10;
      fPTBuf[o + c >= 10 ? o + c - 10 : o + c] += out[j];
    }
    const [topPT1, topPT2] = getTop2Digits(fPTBuf);
    return {
      jodiProbs: out,
      rankedIndices: buildTotalAlignedRanking(out, topPT1, topPT2)
    };
  };

  return {
    stepCausal,
    observe,
    buildFinalJodiProbs,
    snapshotCausal
  };
};
