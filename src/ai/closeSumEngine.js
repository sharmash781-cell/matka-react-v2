// Close-Sum Total Engine
// ------------------------------------------------------------------
// New rule discovered on the Rajadhani Night chart:
//   The jodi TOTAL (root sum, mod 10) of a day equals the sum of the
//   CLOSE digits of the two preceding days, taken mod 10.
//
//       total(n) = ( close(n-1) + close(n-2) ) % 10
//
//   Example (chronological): 14  ->  89  ->  12
//     close(14) = 4 , close(89) = 9  =>  4 + 9 = 13  =>  3  =>  total(12) = 1+2 = 3  ✔
//   Example: 89  ->  78  ->  98
//     close(89) = 9 , close(78) = 8  =>  9 + 8 = 17  =>  7  =>  total(98) = 9+8 = 7  ✔

export const isJodi = (v) => typeof v === 'string' && /^\d{2}$/.test(v);
export const closeDigit = (jodi) => parseInt(jodi[1], 10);
export const rootTotal = (jodi) => (parseInt(jodi[0], 10) + parseInt(jodi[1], 10)) % 10;

// Read every filled cell that comes BEFORE the target cell, in chronological
// (row-major) order. endRow / endCol point at the cell being predicted.
export function extractSequenceUpTo(grid, endRow, endCol) {
  const seq = [];
  if (!grid) return seq;
  for (let r = 0; r < grid.length; r++) {
    if (r > endRow) break;
    const row = grid[r];
    if (!row) continue;
    for (let c = 0; c < row.length; c++) {
      if (r === endRow && c >= endCol) return seq;
      const v = row[c] && row[c].val ? row[c].val : null;
      if (isJodi(v)) seq.push(v);
    }
  }
  return seq;
}

// Evaluate the rule over history and predict the next day's total.
export function computeCloseSumSignal(seq) {
  let hits = 0;
  let checks = 0;

  for (let i = 2; i < seq.length; i++) {
    const predicted = (closeDigit(seq[i - 1]) + closeDigit(seq[i - 2])) % 10;
    if (rootTotal(seq[i]) === predicted) hits++;
    checks++;
  }

  const accuracy = checks ? (hits / checks) * 100 : 0;

  let nextTotal = null;
  let prevClose1 = null;
  let prevClose2 = null;
  let rawSum = null;
  if (seq.length >= 2) {
    prevClose1 = closeDigit(seq[seq.length - 1]);
    prevClose2 = closeDigit(seq[seq.length - 2]);
    rawSum = prevClose1 + prevClose2;
    nextTotal = rawSum % 10;
  }

  // Historical frequency of each jodi inside each total bucket (for ranking).
  const totalJodiFreq = {};
  for (const j of seq) {
    const t = rootTotal(j);
    if (!totalJodiFreq[t]) totalJodiFreq[t] = {};
    totalJodiFreq[t][j] = (totalJodiFreq[t][j] || 0) + 1;
  }

  return {
    accuracy: Math.round(accuracy * 10) / 10,
    hits,
    checks,
    nextTotal,
    prevClose1,
    prevClose2,
    rawSum,
    sampleSize: seq.length,
    totalJodiFreq
  };
}

// Open-Sum -> Close Engine (from the Time Bazar chart):
//   close(n) = ( open(n-1) + open(n-2) ) % 10
//   ...and the answer may be the "same" digit or the "opposite" (cut, +5).
//   Example given by user: 03(open 0) & 19(open 1) => 0+1 = 1 ... and 89(open 8) & 78(open 7) => 8+7 = 15 => 5.
export function computeOpenSumCloseSignal(seq) {
  let hits = 0;
  let checks = 0;

  for (let i = 2; i < seq.length; i++) {
    const pred = (parseInt(seq[i - 1][0], 10) + parseInt(seq[i - 2][0], 10)) % 10;
    checks++;
    if (closeDigit(seq[i]) === pred || closeDigit(seq[i]) === (pred + 5) % 10) hits++;
  }

  const accuracy = checks ? (hits / checks) * 100 : 0;

  let nextClose = null;
  let opposite = null;
  let prevOpen1 = null;
  let prevOpen2 = null;
  if (seq.length >= 2) {
    prevOpen1 = parseInt(seq[seq.length - 1][0], 10);
    prevOpen2 = parseInt(seq[seq.length - 2][0], 10);
    nextClose = (prevOpen1 + prevOpen2) % 10;
    opposite = (nextClose + 5) % 10;
  }

  return {
    accuracy: Math.round(accuracy * 10) / 10,
    hits,
    checks,
    nextClose,
    opposite,
    prevOpen1,
    prevOpen2,
    sampleSize: seq.length
  };
}

// Close + Open -> Open Engine (mirror of the rule above, from the Time Bazar chart):
//   open(n) = ( close(n-1) + open(n-2) ) % 10        "same"
//   open(n) = ( open(n-1) + close(n-2) ) % 10        mirrored combination
//   ...and the answer may be the "same" digit or the "opposite" (cut, +5).
//   Examples from the Time Bazar chart (user picture):
//     99(close 9) & 97(open 9) => 18 => 8  = open of 81
//     95(open 9)  & 42(close 2) => 11 => 1 = open of 13
//     36(close 6) & 10(open 1) => 7  => 2 (opposite) = open of 25
export function computeCloseOpenOpenSignal(seq) {
  const openOf = (j) => parseInt(j[0], 10);

  let hits = 0;
  let checks = 0;

  for (let i = 2; i < seq.length; i++) {
    const s1 = (closeDigit(seq[i - 1]) + openOf(seq[i - 2])) % 10;
    const s2 = (openOf(seq[i - 1]) + closeDigit(seq[i - 2])) % 10;
    const preds = new Set([s1, (s1 + 5) % 10, s2, (s2 + 5) % 10]);
    checks++;
    if (preds.has(openOf(seq[i]))) hits++;
  }

  const accuracy = checks ? (hits / checks) * 100 : 0;

  let nextOpen = null;
  let opposite = null;
  let mirrorOpen = null;
  let mirrorOpposite = null;
  if (seq.length >= 2) {
    nextOpen = (closeDigit(seq[seq.length - 1]) + openOf(seq[seq.length - 2])) % 10;
    opposite = (nextOpen + 5) % 10;
    mirrorOpen = (openOf(seq[seq.length - 1]) + closeDigit(seq[seq.length - 2])) % 10;
    mirrorOpposite = (mirrorOpen + 5) % 10;
  }

  return {
    accuracy: Math.round(accuracy * 10) / 10,
    hits,
    checks,
    nextOpen,
    opposite,
    mirrorOpen,
    mirrorOpposite,
    sampleSize: seq.length
  };
}

// Open + Open -> Total Engine (Time Bazar chart, 2-column picture):
//   total(n) = ( open(n-5) + open(n-2) ) % 10        "same"
//   ...and the answer may be the same total or the opposite (cut, +5).
//   The sum can also come from close+close, open+close or close+open
//   of the same two source cells.
//   Picture rows: 61 98 / 22 23 / 62 76 / 19 58 / 57 29 / 82 22 / 65 16
//     61(open 6) + 23(open 2) = 8  -> 76 total 3 (opposite of 8)
//     62(open 6) + 58(open 5) = 11 -> 1 -> 29 total 1
//     57(open 5) + 22(open 2) = 7  -> 16 total 7
export function computeOpenOpenTotalSignal(seq) {
  const openOf = (j) => parseInt(j[0], 10);
  const closeOf = (j) => parseInt(j[1], 10);
  const LAG_A = 5;
  const LAG_B = 2;

  const combos = [
    { key: 'OO', label: 'Open+Open', calc: (a, b) => (openOf(a) + openOf(b)) % 10 },
    { key: 'CC', label: 'Close+Close', calc: (a, b) => (closeOf(a) + closeOf(b)) % 10 },
    { key: 'OC', label: 'Open+Close', calc: (a, b) => (openOf(a) + closeOf(b)) % 10 },
    { key: 'CO', label: 'Close+Open', calc: (a, b) => (closeOf(a) + openOf(b)) % 10 }
  ];

  const stats = {};
  for (const cb of combos) stats[cb.key] = { hits: 0, checks: 0 };

  for (let i = LAG_A; i < seq.length; i++) {
    const a = seq[i - LAG_B];
    const b = seq[i - LAG_A];
    const t = rootTotal(seq[i]);
    for (const cb of combos) {
      const p = cb.calc(a, b);
      if (t === p || t === (p + 5) % 10) stats[cb.key].hits++;
      stats[cb.key].checks++;
    }
  }

  const pct = (s) => (s.checks ? Math.round((s.hits / s.checks) * 1000) / 10 : 0);
  const main = stats.OO;

  let nextTotal = null;
  let opposite = null;
  let prevOpenB = null;
  let prevOpenA = null;
  let srcA = null;
  let srcB = null;
  const altTotals = [];

  if (seq.length >= LAG_A) {
    srcA = seq[seq.length - LAG_B];
    srcB = seq[seq.length - LAG_A];
    prevOpenA = openOf(srcA);
    prevOpenB = openOf(srcB);
    nextTotal = (prevOpenB + prevOpenA) % 10;
    opposite = (nextTotal + 5) % 10;
    for (const cb of combos) {
      if (cb.key === 'OO') continue;
      const total = cb.calc(srcA, srcB);
      altTotals.push({ key: cb.key, label: cb.label, total, opposite: (total + 5) % 10, accuracy: pct(stats[cb.key]) });
    }
  }

  return {
    accuracy: pct(main),
    hits: main.hits,
    checks: main.checks,
    nextTotal,
    opposite,
    prevOpenB,
    prevOpenA,
    srcA,
    srcB,
    altTotals,
    comboAccuracy: { OO: pct(stats.OO), CC: pct(stats.CC), OC: pct(stats.OC), CO: pct(stats.CO) },
    sampleSize: seq.length
  };
}

// Any-Pair Sum -> Close Engine (3-column chart picture):
//   Any digit (open or close) of the jodi 2 steps back PLUS any digit
//   (open or close) of the jodi 1 step back gives the CLOSE digit of the
//   next jodi. Same or opposite (+5) is allowed.
//   Picture rows: 62 76 63 / 19 58 71 / 57 29 97
//     62(open 6) + 76(open 7) = 13 -> 3 = close of 63  ✔
//     19(open 1) + 58(open 5) = 6  -> 1 (opposite) = close of 71  ✔
//     57(open 5) + 29(open 2) = 7  = close of 97  ✔
//   Tries Open+Open, Close+Close, Open+Close, Close+Open and uses the
//   combo with the best historical hit rate on this chart.
export function computeAnyPairCloseSignal(seq) {
  const openOf = (j) => parseInt(j[0], 10);
  const combos = [
    { key: 'OO', label: 'Open+Open', calc: (a, b) => (openOf(a) + openOf(b)) % 10 },
    { key: 'CC', label: 'Close+Close', calc: (a, b) => (closeDigit(a) + closeDigit(b)) % 10 },
    { key: 'OC', label: 'Open+Close', calc: (a, b) => (openOf(a) + closeDigit(b)) % 10 },
    { key: 'CO', label: 'Close+Open', calc: (a, b) => (closeDigit(a) + openOf(b)) % 10 }
  ];

  const stats = {};
  for (const cb of combos) stats[cb.key] = { hits: 0, checks: 0 };

  for (let i = 2; i < seq.length; i++) {
    const older = seq[i - 2];
    const newer = seq[i - 1];
    const target = closeDigit(seq[i]);
    for (const cb of combos) {
      const p = cb.calc(older, newer);
      if (target === p || target === (p + 5) % 10) stats[cb.key].hits++;
      stats[cb.key].checks++;
    }
  }

  const pct = (s) => (s.checks ? Math.round((s.hits / s.checks) * 1000) / 10 : 0);

  const results = combos.map((cb) => {
    let nextClose = null;
    let opposite = null;
    if (seq.length >= 2) {
      nextClose = cb.calc(seq[seq.length - 2], seq[seq.length - 1]);
      opposite = (nextClose + 5) % 10;
    }
    return {
      key: cb.key,
      label: cb.label,
      accuracy: pct(stats[cb.key]),
      hits: stats[cb.key].hits,
      checks: stats[cb.key].checks,
      nextClose,
      opposite
    };
  });

  let best = results[0];
  for (const r of results) {
    if (r.accuracy > best.accuracy) best = r;
  }

  return {
    accuracy: best.accuracy,
    hits: best.hits,
    checks: best.checks,
    bestKey: best.key,
    bestLabel: best.label,
    nextClose: best.nextClose,
    opposite: best.opposite,
    results,
    sampleSize: seq.length
  };
}

// Open/Close Pair Sum -> Open or Close Engine
//
// Any digit (open or close) of the jodi 2 steps back PLUS any digit
// (open or close) of the jodi 1 step back gives the OPEN or CLOSE digit
// of the next jodi. Same or opposite (+5 / cut) is allowed.
//
// User examples:
//   45(open 4) & 32(open 3) => 4+3 = 7 => opposite 2 => close of 72 is 2  ✔
//   18(open 1) & 49(open 4) => 1+4 = 5 => opposite 0 => close would be 0  ✔
//
// Tries Open+Open, Close+Close, Open+Close, Close+Open and targets both
// Open and Close, using the variant with the best historical hit rate.
export function computeOpenClosePairSumSignal(seq) {
  const openOf = (j) => parseInt(j[0], 10);
  const combos = [
    { key: 'OO', label: 'Open+Open', calc: (a, b) => (openOf(a) + openOf(b)) % 10 },
    { key: 'CC', label: 'Close+Close', calc: (a, b) => (closeDigit(a) + closeDigit(b)) % 10 },
    { key: 'OC', label: 'Open+Close', calc: (a, b) => (openOf(a) + closeDigit(b)) % 10 },
    { key: 'CO', label: 'Close+Open', calc: (a, b) => (closeDigit(a) + openOf(b)) % 10 }
  ];
  const targets = [
    { key: 'open', label: 'Open', read: (j) => openOf(j) },
    { key: 'close', label: 'Close', read: (j) => closeDigit(j) }
  ];

  const stats = {};
  const variants = [];
  for (const cb of combos) {
    for (const tg of targets) {
      const id = `${cb.key}->${tg.key}`;
      stats[id] = { hits: 0, checks: 0 };
      variants.push({ id, combo: cb, target: tg });
    }
  }

  for (let i = 2; i < seq.length; i++) {
    const older = seq[i - 2];
    const newer = seq[i - 1];
    for (const v of variants) {
      const p = v.combo.calc(older, newer);
      const t = v.target.read(seq[i]);
      if (t === p || t === (p + 5) % 10) stats[v.id].hits++;
      stats[v.id].checks++;
    }
  }

  const pct = (s) => (s.checks ? Math.round((s.hits / s.checks) * 1000) / 10 : 0);

  const results = variants.map((v) => {
    let nextDigit = null;
    let opposite = null;
    if (seq.length >= 2) {
      nextDigit = v.combo.calc(seq[seq.length - 2], seq[seq.length - 1]);
      opposite = (nextDigit + 5) % 10;
    }
    return {
      id: v.id,
      comboKey: v.combo.key,
      comboLabel: v.combo.label,
      targetKey: v.target.key,
      targetLabel: v.target.label,
      accuracy: pct(stats[v.id]),
      hits: stats[v.id].hits,
      checks: stats[v.id].checks,
      nextDigit,
      opposite
    };
  });

  let best = results[0];
  for (const r of results) {
    if (r.accuracy > best.accuracy) best = r;
  }

  return {
    accuracy: best.accuracy,
    hits: best.hits,
    checks: best.checks,
    bestId: best.id,
    bestLabel: `${best.comboLabel} -> ${best.targetLabel}`,
    targetKey: best.targetKey,
    targetLabel: best.targetLabel,
    nextDigit: best.nextDigit,
    opposite: best.opposite,
    results,
    sampleSize: seq.length
  };
}

// Any-Pair Sum -> Down (next) Open or Close Engine (2-column chart picture):
//   Take the two jodis before the target cell. Any digit (open or close)
//   of the older jodi PLUS any digit (open or close) of the newer jodi
//   gives the OPEN or CLOSE digit of the next cell ("down").
//   Same or opposite (+5) is allowed.
//   Picture rows: 51 82 / 82 02 / 57 26 / 25 11 / 66 84 / 41 83
//     51(open 5) + 82(open 8) = 13 -> 3  -> 82 open 8 (opposite)  ✔
//     57(open 5) + 26(open 2) = 7       -> 25 open 2 (opposite)  ✔
//     66(open 6) + 84(open 8) = 14 -> 4 -> 41 open 4            ✔
//   Tries all 4 digit combos x 2 targets (open / close) and uses the
//   variant with the best historical hit rate on this chart.
export function computeAnyPairDownSignal(seq) {
  const openOf = (j) => parseInt(j[0], 10);
  const combos = [
    { key: 'OO', label: 'Open+Open', calc: (a, b) => (openOf(a) + openOf(b)) % 10 },
    { key: 'CC', label: 'Close+Close', calc: (a, b) => (closeDigit(a) + closeDigit(b)) % 10 },
    { key: 'OC', label: 'Open+Close', calc: (a, b) => (openOf(a) + closeDigit(b)) % 10 },
    { key: 'CO', label: 'Close+Open', calc: (a, b) => (closeDigit(a) + openOf(b)) % 10 }
  ];
  const targets = [
    { key: 'open', label: 'Open', read: (j) => openOf(j) },
    { key: 'close', label: 'Close', read: (j) => closeDigit(j) }
  ];

  const stats = {};
  const variants = [];
  for (const cb of combos) {
    for (const tg of targets) {
      const id = `${cb.key}->${tg.key}`;
      stats[id] = { hits: 0, checks: 0 };
      variants.push({ id, combo: cb, target: tg });
    }
  }

  for (let i = 2; i < seq.length; i++) {
    const older = seq[i - 2];
    const newer = seq[i - 1];
    for (const v of variants) {
      const p = v.combo.calc(older, newer);
      const t = v.target.read(seq[i]);
      if (t === p || t === (p + 5) % 10) stats[v.id].hits++;
      stats[v.id].checks++;
    }
  }

  const pct = (s) => (s.checks ? Math.round((s.hits / s.checks) * 1000) / 10 : 0);

  const results = variants.map((v) => {
    let nextDigit = null;
    let opposite = null;
    if (seq.length >= 2) {
      nextDigit = v.combo.calc(seq[seq.length - 2], seq[seq.length - 1]);
      opposite = (nextDigit + 5) % 10;
    }
    return {
      id: v.id,
      comboKey: v.combo.key,
      comboLabel: v.combo.label,
      targetKey: v.target.key,
      targetLabel: v.target.label,
      accuracy: pct(stats[v.id]),
      hits: stats[v.id].hits,
      checks: stats[v.id].checks,
      nextDigit,
      opposite
    };
  });

  let best = results[0];
  for (const r of results) {
    if (r.accuracy > best.accuracy) best = r;
  }

  return {
    accuracy: best.accuracy,
    hits: best.hits,
    checks: best.checks,
    bestId: best.id,
    bestLabel: `${best.comboLabel} -> ${best.targetLabel}`,
    targetKey: best.targetKey,
    targetLabel: best.targetLabel,
    nextDigit: best.nextDigit,
    opposite: best.opposite,
    results,
    sampleSize: seq.length
  };
}
