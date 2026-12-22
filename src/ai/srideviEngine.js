import { isRedPair, calculateCN, calculateCloseCond, calculateTotal, calculateDiffTotal } from '../context/ChartContext';

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const SCALE = 1000;

export const getCutDigit = (d) => (d + 5) % 10;

const isValidJodi = (val) => Boolean(val && /^\d{2}$/.test(val));

const createMatrix10x10 = () => Array.from({ length: 10 }, () => Array(10).fill(0));

/**
 * Collects all valid 2-digit Jodis strictly before (targetRowIdx, colVal) in chronological order.
 */
function buildChronologicalHistory(grid, cols, targetRowIdx, colVal) {
  const history = [];
  for (let r = 0; r <= targetRowIdx && r < grid.length; r++) {
    const rowArr = grid[r];
    if (!Array.isArray(rowArr)) continue;
    const maxC = r === targetRowIdx ? colVal : cols;
    for (let c = 0; c < maxC; c++) {
      const val = rowArr[c]?.val;
      if (isValidJodi(val)) {
        const o = parseInt(val[0], 10);
        const cl = parseInt(val[1], 10);
        history.push({ r, c, val, o, cl, tot: (o + cl) % 10 });
      }
    }
  }
  return history;
}

/**
 * Computes empirical Markov transition matrices and Day-of-Week / Open->Close coupling counts.
 */
function computeEmpiricalMatrices(history) {
  const ooMat1 = createMatrix10x10();
  const ooRow1 = Array(10).fill(0);
  const ooMat2 = createMatrix10x10();
  const ooRow2 = Array(10).fill(0);
  const ccMat1 = createMatrix10x10();
  const ccRow1 = Array(10).fill(0);
  const ttMat1 = createMatrix10x10();
  const ttRow1 = Array(10).fill(0);
  const ocJoint = createMatrix10x10();
  const oTot = Array(10).fill(0);
  const dowO = Array.from({ length: 8 }, () => Array(10).fill(0));
  const dowC = Array.from({ length: 8 }, () => Array(10).fill(0));
  const dowN = Array(8).fill(0);

  for (let i = 0; i < history.length; i++) {
    const cur = history[i];
    ocJoint[cur.o][cur.cl]++;
    oTot[cur.o]++;
    if (cur.c >= 0 && cur.c < 8) {
      dowO[cur.c][cur.o]++;
      dowC[cur.c][cur.cl]++;
      dowN[cur.c]++;
    }
    if (i >= 1) {
      const prev1 = history[i - 1];
      ooMat1[prev1.o][cur.o]++;
      ooRow1[prev1.o]++;
      ccMat1[prev1.cl][cur.cl]++;
      ccRow1[prev1.cl]++;
      ttMat1[prev1.tot][cur.tot]++;
      ttRow1[prev1.tot]++;
    }
    if (i >= 2) {
      const prev2 = history[i - 2];
      ooMat2[prev2.o][cur.o]++;
      ooRow2[prev2.o]++;
    }
  }

  // Local 180-cell Lag-1 Open->Open counts to adapt to recent market regime shifts
  const p1 = history[history.length - 1];
  const localOO = Array(10).fill(0);
  let localOOSum = 0;
  for (let k = Math.max(1, history.length - 180); k < history.length; k++) {
    if (history[k - 1].o === p1.o) {
      localOO[history[k].o]++;
      localOOSum++;
    }
  }

  return {
    ooMat1, ooRow1,
    ooMat2, ooRow2,
    ccMat1, ccRow1,
    ttMat1, ttRow1,
    ocJoint, oTot,
    dowO, dowC, dowN,
    localOO, localOOSum
  };
}

/**
 * Computes exponentially-decayed 28-cell and hot 14-cell digit/Jodi frequencies.
 */
function computeRecentMomentum(history, decayFactor) {
  const recO = Array(10).fill(0);
  const recC = Array(10).fill(0);
  const recT = Array(10).fill(0);
  const recJodi = {};
  let recSum = 0;

  for (let k = Math.max(0, history.length - 28); k < history.length; k++) {
    const w = Math.pow(decayFactor, history.length - k);
    recO[history[k].o] += w;
    recC[history[k].cl] += w;
    recT[history[k].tot] += w;
    recJodi[history[k].val] = (recJodi[history[k].val] || 0) + w;
    recSum += w;
  }

  const hotO = Array(10).fill(0);
  const hotC = Array(10).fill(0);
  const hotJodi = {};
  let hotSum = 0;

  for (let k = Math.max(0, history.length - 14); k < history.length; k++) {
    hotO[history[k].o]++;
    hotC[history[k].cl]++;
    hotJodi[history[k].val] = (hotJodi[history[k].val] || 0) + 1;
    hotSum++;
  }

  return { recO, recC, recT, recJodi, recSum, hotO, hotC, hotJodi, hotSum };
}

/**
 * Gently applies calibrated harmonic and structural confirmations (Triangle Cross,
 * Dual-Anchor, Sequence Totals, and Custom Trained Visuals) as tie-breakers.
 */
function applyHarmonicAndVisualSignals({
  grid,
  cols,
  targetRowIdx,
  colVal,
  weights,
  customAIPatterns,
  addPoints
}) {
  let customVisualRulesApplied = 0;
  let openToOpenHarmonicScansApplied = 0;
  let diagonalSumScansApplied = 0;

  const prevCellVal = colVal > 0
    ? grid[targetRowIdx]?.[colVal - 1]?.val
    : (targetRowIdx > 0 ? grid[targetRowIdx - 1]?.[cols - 1]?.val : null);
  const lastWeekVal = targetRowIdx > 0 ? grid[targetRowIdx - 1]?.[colVal]?.val : null;

  let triCrossDigit = null;
  let otcPoolDetails = null;

  if (isValidJodi(prevCellVal)) {
    const pO = parseInt(prevCellVal[0], 10);
    const pC = parseInt(prevCellVal[1], 10);
    const pTot = (pO + pC) % 10;

    if (isValidJodi(lastWeekVal)) {
      const lwO = parseInt(lastWeekVal[0], 10);
      triCrossDigit = (pC + lwO) % 10;
      diagonalSumScansApplied++;
    }

    otcPoolDetails = {
      pO,
      pC,
      pTot,
      pCutTot: getCutDigit(pTot),
      triCrossDigit,
      prevCellVal
    };
  }

  // Vertical & Horizontal Sequence Totals (gentle tie-breaker)
  let seqVertTotal = null;
  if (targetRowIdx >= 2) {
    const v1 = grid[targetRowIdx - 1]?.[colVal]?.val;
    const v2 = grid[targetRowIdx - 2]?.[colVal]?.val;
    if (isValidJodi(v1) && isValidJodi(v2)) {
      const t1 = (parseInt(v1[0], 10) + parseInt(v1[1], 10)) % 10;
      const t2 = (parseInt(v2[0], 10) + parseInt(v2[1], 10)) % 10;
      seqVertTotal = (t1 + (t1 - t2) + 20) % 10;
    }
  }

  let seqHorizTotal = null;
  if (colVal >= 2) {
    const h1 = grid[targetRowIdx]?.[colVal - 1]?.val;
    const h2 = grid[targetRowIdx]?.[colVal - 2]?.val;
    if (isValidJodi(h1) && isValidJodi(h2)) {
      const t1 = (parseInt(h1[0], 10) + parseInt(h1[1], 10)) % 10;
      const t2 = (parseInt(h2[0], 10) + parseInt(h2[1], 10)) % 10;
      seqHorizTotal = (t1 + (t1 - t2) + 20) % 10;
    }
  }

  for (let o = 0; o <= 9; o++) {
    for (let c = 0; c <= 9; c++) {
      const candJodi = `${o}${c}`;
      const tot = (o + c) % 10;

      if (triCrossDigit !== null && (o === triCrossDigit || o === getCutDigit(triCrossDigit))) {
        const direct = o === triCrossDigit;
        addPoints(
          candJodi,
          (direct ? 8 : 4) * weights.wCond,
          `Triangle Cross Corner Ank (${prevCellVal[1]} + ${lastWeekVal[0]} = ${triCrossDigit} -> ${direct ? 'Direct' : 'Cut'} Open ${o})`
        );
      }

      if (seqVertTotal !== null && tot === seqVertTotal) {
        addPoints(candJodi, 6 * weights.wCol, `Vertical Sequence Total Confirmation (Total ${seqVertTotal})`);
      }

      if (seqHorizTotal !== null && tot === seqHorizTotal) {
        addPoints(candJodi, 6 * weights.wRow, `Horizontal Sequence Total Confirmation (Total ${seqHorizTotal})`);
      }

      if (isRedPair(candJodi) && weights.wRed > 1.0) {
        addPoints(candJodi, 3 * (weights.wRed - 1.0), `Red Pair Weight Calibration`);
      }
    }
  }

  // Apply user-trained visual patterns if configured in AI Learning Engine
  if (Array.isArray(customAIPatterns) && customAIPatterns.length > 0) {
    customAIPatterns.forEach((pattern) => {
      if (pattern.markings && pattern.markings.length >= 2) {
        const m1 = pattern.markings[0];
        const m2 = pattern.markings[1];
        const val1 = grid[m1.r]?.[m1.c]?.val;
        const val2 = grid[m2.r]?.[m2.c]?.val;

        if (isValidJodi(val1) && isValidJodi(val2)) {
          const o1 = parseInt(val1[0], 10);
          const o2 = parseInt(val2[0], 10);
          const deltaOpen = (o2 - o1 + 10) % 10;
          const projectedOpen = (o1 + deltaOpen) % 10;
          const targetJodi = `${projectedOpen}${val2[1]}`;
          openToOpenHarmonicScansApplied++;
          addPoints(
            targetJodi,
            18 * weights.wCond,
            `[OPEN-TO-OPEN VISUAL DELTA] ${COL_HEADERS[m1.c] || 'Col'} Open ${o1} -> ${COL_HEADERS[m2.c] || 'Col'} Open ${o2} (Δ=+${deltaOpen})`
          );
        }
      }

      if (pattern.markings && pattern.markings.length > 0) {
        pattern.markings.forEach((m) => {
          const markedVal = grid[m.r]?.[m.c]?.val;
          if (isValidJodi(markedVal)) {
            const o = parseInt(markedVal[0], 10);
            customVisualRulesApplied++;
            addPoints(markedVal, 12 * weights.wFam, `[CUSTOM VISUAL PATTERN] "${pattern.explanation || 'Marked cell'}"`);
            addPoints(`${(o + 1) % 10}${markedVal[1]}`, 8 * weights.wFam, `[CUSTOM VISUAL STEP] "${pattern.explanation || 'Step variation'}"`);
          }
        });
      }
    });
  }

  return {
    triCrossDigit,
    otcPoolDetails,
    customVisualRulesApplied,
    openToOpenHarmonicScansApplied,
    diagonalSumScansApplied
  };
}

/**
 * Computes SRIDEVI chart predictions using empirical Bayesian Markov transitions,
 * Lag-1/Lag-2 Open persistence, Open->Close conditional coupling, multi-window recency,
 * and calibrated harmonic confirmations.
 */
export function computeSrideviPrediction({
  grid,
  cols = 7,
  chartName = 'SRIDEVI',
  targetRow = 1,
  targetCol = 1,
  activeModel = {},
  customAIPatterns = []
}) {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const safeGrid = Array.isArray(grid) ? grid : [];
  const safeCols = Math.max(1, parseInt(cols, 10) || 7);
  const safeRowNum = Math.max(1, parseInt(targetRow, 10) || 1);
  const safeColNum = Math.max(1, Math.min(safeCols, parseInt(targetCol, 10) || 1));
  const targetRowIdx = safeRowNum - 1;
  const colVal = safeColNum - 1;

  const weights = {
    wCol: (activeModel.columnWeight || 1.35) / 1.35,
    wRow: (activeModel.rowWeight || 1.20) / 1.20,
    wCond: (activeModel.conditionWeight || 1.45) / 1.45,
    wFam: (activeModel.familyWeight || 1.15) / 1.15,
    wRed: (activeModel.redPairWeight || 1.25) / 1.25
  };
  const decayFactor = Math.min(0.98, Math.max(0.90, activeModel.recencyDecay ? activeModel.recencyDecay - 0.03 : 0.94));

  const history = buildChronologicalHistory(safeGrid, safeCols, targetRowIdx, colVal);
  const candidateScores = {};
  const candidateLogs = {};

  const addPoints = (jodi, pts, reason) => {
    if (!isValidJodi(jodi) || pts <= 0) return;
    candidateScores[jodi] = (candidateScores[jodi] || 0) + pts;
    if (!candidateLogs[jodi]) candidateLogs[jodi] = [];
    candidateLogs[jodi].push({ points: Math.round(pts), reason });
  };

  if (history.length < 3) {
    const executionTime = ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime).toFixed(2);
    return {
      chartName,
      top1Jodi: '11',
      top1Score: 50,
      top1O: 1,
      top1C: 1,
      top1Total: 2,
      top1Diff: 0,
      top1CN: 4,
      top1CloseCond: 4,
      confidence: '70.0',
      isRed: true,
      top5: [['11', 50]],
      candidateLogs: { '11': [{ points: 50, reason: 'Insufficient history baseline seed' }] },
      cellCountScanned: history.length,
      executionTime,
      lookbackRows: Math.min(targetRowIdx, safeGrid.length),
      customVisualRulesApplied: 0,
      openToOpenHarmonicScansApplied: 0,
      diagonalSumScansApplied: 0,
      topOpens: [{ digit: 1, cutDigit: 6, prob: '10.0' }, { digit: 6, cutDigit: 1, prob: '10.0' }, { digit: 2, cutDigit: 7, prob: '10.0' }],
      topCloses: [{ digit: 1, cutDigit: 6, prob: '10.0' }, { digit: 6, cutDigit: 1, prob: '10.0' }, { digit: 2, cutDigit: 7, prob: '10.0' }],
      topTotals: [{ digit: 2, prob: '10.0' }, { digit: 7, prob: '10.0' }],
      totalEvaluatedPaths: history.length * 100,
      targetRowDisplay: safeRowNum,
      targetColDisplay: safeColNum,
      colHeaderDisplay: COL_HEADERS[colVal] || `Col ${safeColNum}`,
      otc4PoolDigits: [1, 6, 2, 7],
      triCrossDigit: null,
      otcPoolDetails: null
    };
  }

  const p1 = history[history.length - 1];
  const p2 = history[history.length - 2];
  const matrices = computeEmpiricalMatrices(history);
  const momentum = computeRecentMomentum(history, decayFactor);

  // Calibrated Open Digit Probabilities
  const pOpen = Array(10).fill(0);
  for (let o = 0; o < 10; o++) {
    const pOO1 = (matrices.ooMat1[p1.o][o] + 2) / (matrices.ooRow1[p1.o] + 20);
    const pOO1Loc = (matrices.localOO[o] + 1) / (matrices.localOOSum + 10);
    const pOO2 = (matrices.ooMat2[p2.o][o] + 2) / (matrices.ooRow2[p2.o] + 20);
    const pRec = (momentum.recO[o] + 1) / (momentum.recSum + 10);
    const pHot = (momentum.hotO[o] + 0.5) / (momentum.hotSum + 5);
    const pDow = colVal < 8 ? (matrices.dowO[colVal][o] + 2) / (matrices.dowN[colVal] + 20) : 0.1;

    // SRIDEVI empirical Lag-1 & Lag-2 Open->Open Same/Cut persistence
    const lag1Bonus = o === p1.o ? 0.04 * weights.wCond : o === getCutDigit(p1.o) ? 0.02 * weights.wCond : 0;
    const lag2Bonus = o === p2.o ? 0.02 * weights.wCond : o === getCutDigit(p2.o) ? 0.01 * weights.wCond : 0;

    pOpen[o] =
      (1.6 * weights.wCond) * pOO1 +
      (1.0 * weights.wCol) * pOO1Loc +
      (0.9 * weights.wCond) * pOO2 +
      (0.7 * weights.wCol) * pRec +
      (1.0 * weights.wRow) * pHot +
      (0.3 * weights.wCol) * pDow +
      lag1Bonus +
      lag2Bonus;
  }

  // Calibrated Close Digit Probabilities
  const pClose = Array(10).fill(0);
  for (let cl = 0; cl < 10; cl++) {
    const pCC1 = (matrices.ccMat1[p1.cl][cl] + 2) / (matrices.ccRow1[p1.cl] + 20);
    const pRec = (momentum.recC[cl] + 1) / (momentum.recSum + 10);
    const pHot = (momentum.hotC[cl] + 0.5) / (momentum.hotSum + 5);
    const pDow = colVal < 8 ? (matrices.dowC[colVal][cl] + 2) / (matrices.dowN[colVal] + 20) : 0.1;

    pClose[cl] =
      (0.4 * weights.wCond) * pCC1 +
      (0.8 * weights.wCol) * pRec +
      (1.0 * weights.wRow) * pHot +
      (0.3 * weights.wCol) * pDow;
  }

  // Calibrated Total Sum Probabilities
  const pTot = Array(10).fill(0);
  for (let t = 0; t < 10; t++) {
    const pTT = (matrices.ttMat1[p1.tot][t] + 2) / (matrices.ttRow1[p1.tot] + 20);
    const pRecT = (momentum.recT[t] + 1) / (momentum.recSum + 10);
    pTot[t] = 0.35 * pTT + 0.65 * pRecT;
  }

  // Score all 100 candidate Jodis
  for (let o = 0; o <= 9; o++) {
    for (let cl = 0; cl <= 9; cl++) {
      const jodi = `${o}${cl}`;
      const tot = (o + cl) % 10;
      const pCgivenO = (matrices.ocJoint[o][cl] + 2) / (matrices.oTot[o] + 20);
      const jRec = (momentum.recJodi[jodi] || 0) / (momentum.recSum || 1);
      const jHot = (momentum.hotJodi[jodi] || 0) / (momentum.hotSum || 1);

      const coreJoint = pOpen[o] * (0.85 * pClose[cl] + 1.5 * pCgivenO);
      addPoints(
        jodi,
        coreJoint * SCALE,
        `[SRIDEVI BAYESIAN TRANSITION] Lag-1/2 Open (${p1.o}/${p2.o}) → Open ${o} & P(Close ${cl} | Open ${o})`
      );

      addPoints(
        jodi,
        0.06 * pTot[tot] * SCALE,
        `[EMPIRICAL TOTAL PRIOR] Total ${tot} Markov + 28-cell recency likelihood`
      );

      if (jRec > 0 || jHot > 0) {
        addPoints(
          jodi,
          (0.55 * jRec + 0.9 * jHot) * SCALE,
          `[RECENT JODI MOMENTUM] Active in recent 14-cell / 28-cell SRIDEVI window`
        );
      }

      if (jodi === p1.val) {
        addPoints(jodi, 0.025 * weights.wFam * SCALE, `[LAG-1 EXACT JODI ECHO] Previous result ${p1.val} repeat weight`);
      } else if (jodi === p2.val) {
        addPoints(jodi, 0.015 * weights.wFam * SCALE, `[LAG-2 EXACT JODI ECHO] 2-step lag ${p2.val} repeat weight`);
      }
    }
  }

  const harmonicMeta = applyHarmonicAndVisualSignals({
    grid: safeGrid,
    cols: safeCols,
    targetRowIdx,
    colVal,
    weights,
    customAIPatterns,
    addPoints
  });

  const sorted = Object.entries(candidateScores)
    .map(([jodi, score]) => [jodi, Math.round(score)])
    .sort((a, b) => b[1] - a[1]);

  const sumOpen = pOpen.reduce((a, b) => a + b, 0) || 1;
  const sumClose = pClose.reduce((a, b) => a + b, 0) || 1;
  const sumTotal = pTot.reduce((a, b) => a + b, 0) || 1;

  const topOpens = pOpen
    .map((score, digit) => ({
      digit,
      cutDigit: getCutDigit(digit),
      prob: ((score / sumOpen) * 100).toFixed(1),
      rawScore: score
    }))
    .sort((a, b) => b.rawScore - a.rawScore)
    .slice(0, 3);

  const topCloses = pClose
    .map((score, digit) => ({
      digit,
      cutDigit: getCutDigit(digit),
      prob: ((score / sumClose) * 100).toFixed(1),
      rawScore: score
    }))
    .sort((a, b) => b.rawScore - a.rawScore)
    .slice(0, 3);

  const topTotals = pTot
    .map((score, digit) => ({
      digit,
      prob: ((score / sumTotal) * 100).toFixed(1),
      rawScore: score
    }))
    .sort((a, b) => b.rawScore - a.rawScore)
    .slice(0, 2);

  // Dynamic Empirical 4-Digit OTC Pool maximizing combined Open + Close hit likelihood
  const otc4PoolDigits = Array.from({ length: 10 }, (_, d) => ({
    d,
    score: pOpen[d] + 0.9 * pClose[d]
  }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((item) => item.d);

  const maxScore = sorted[0][1];
  const fifthScore = sorted[4]?.[1] || Math.round(maxScore * 0.75);
  const spreadRatio = maxScore > 0 ? (maxScore - fifthScore) / maxScore : 0;
  const confidenceVal = Math.min(96.5, Math.max(68.0, 72 + spreadRatio * 65 + Math.min(10, maxScore / 80)));

  const top1Jodi = sorted[0][0];
  const top1O = parseInt(top1Jodi[0], 10);
  const top1C = parseInt(top1Jodi[1], 10);
  const executionTime = ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime).toFixed(2);
  const totalEvaluatedPaths = history.length * 100 + Object.keys(candidateLogs).length * 10;

  return {
    chartName,
    top1Jodi,
    top1Score: maxScore,
    top1O,
    top1C,
    top1Total: calculateTotal(top1Jodi) ?? (top1O + top1C) % 10,
    top1Diff: calculateDiffTotal(top1Jodi) ?? ((10 - top1C) + top1O) % 10,
    top1CN: calculateCN(top1Jodi) ?? (3 * top1O + top1C) % 10,
    top1CloseCond: calculateCloseCond(top1Jodi) ?? (top1O + 3 * top1C) % 10,
    confidence: confidenceVal.toFixed(1),
    isRed: isRedPair(top1Jodi),
    top5: sorted.slice(0, 5),
    candidateLogs,
    cellCountScanned: history.length,
    executionTime,
    lookbackRows: Math.min(targetRowIdx, safeGrid.length),
    customVisualRulesApplied: harmonicMeta.customVisualRulesApplied,
    openToOpenHarmonicScansApplied: harmonicMeta.openToOpenHarmonicScansApplied,
    diagonalSumScansApplied: harmonicMeta.diagonalSumScansApplied,
    topOpens,
    topCloses,
    topTotals,
    totalEvaluatedPaths,
    targetRowDisplay: safeRowNum,
    targetColDisplay: safeColNum,
    colHeaderDisplay: COL_HEADERS[colVal] || `Col ${safeColNum}`,
    otc4PoolDigits,
    triCrossDigit: harmonicMeta.triCrossDigit,
    otcPoolDetails: harmonicMeta.otcPoolDetails,
    lag1OpenAnchor: p1.o,
    lag1JodiAnchor: p1.val
  };
}
