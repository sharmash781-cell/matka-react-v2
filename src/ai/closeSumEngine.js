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
