/**
 * Visual Sequence Highlighting Engine for Matka Chart Platform
 * -------------------------------------------------------------
 * Scans 2-digit Jodi chart grids for digit sequences of ANY length (2, 3, 4, 5+ digits).
 * Defaults:
 * - digitTypeFilter: 'pure_open_or_close' (strictly ALL Opens OR strictly ALL Closes — NO mixed)
 * - directionFilter: 'straight' (strictly Horizontal OR Vertical — NO diagonals)
 * - selectedGap: '0' (adjacent straight cells)
 * - matchMode: 'all' (exact digit OR cut/opposite +5)
 */

// Distinct neon color palette for match instances
export const MATCH_COLORS = [
  '#00f0ff', // Electric Cyan
  '#ff007f', // Neon Pink
  '#00ff88', // Emerald Green
  '#ffd700', // Bright Gold
  '#a855f7', // Electric Purple
  '#ff5722', // Deep Orange
  '#3b82f6', // Vivid Blue
  '#e11d48', // Rose Red
  '#14b8a6', // Teal
  '#f43f5e'  // Crimson
];

/**
 * Parses user input string like "7, 0, 3" or "703" or "7034" into array of digit strings
 */
export const parseSequenceInput = (input) => {
  if (!input) return [];
  const digits = input.replace(/[^0-9]/g, '').split('');
  return digits.length >= 2 ? digits : [];
};

/**
 * Main sequence finder function
 * @param {Array} grid 2D array of cells [{val: "53"}, ...]
 * @param {String|Array} sequenceInput User input e.g. "703" or "7034" or "7, 0, 3"
 * @param {Object} options Filtering options
 */
export const findSequenceMatches = (grid, sequenceInput, options = {}) => {
  const targetSeq = Array.isArray(sequenceInput)
    ? sequenceInput.map(String)
    : parseSequenceInput(sequenceInput);

  if (!grid || !Array.isArray(grid) || grid.length === 0 || targetSeq.length < 2) {
    return {
      targetSeq: [],
      targetSeqStr: '',
      totalMatches: 0,
      openMatchCount: 0,
      closeMatchCount: 0,
      shortRangeMatchesCount: 0,
      partialSetupsCount: 0,
      matches: [],
      partialSetups: [],
      predictions: {
        totalOutcomes: 0,
        totalShortOutcomes: 0,
        topOpen: [],
        topClose: [],
        topJodis: [],
        topNextSameType: [],
        topShortOpen: [],
        topShortClose: [],
        bestOpen: '-',
        bestClose: '-',
        cutOpen: '-',
        bestSameType: '-',
        cutSameType: '-'
      }
    };
  }

  const {
    digitTypeFilter = 'pure_open_or_close', // 'pure_open_or_close', 'opens_only', 'closes_only', 'all'
    directionFilter = 'straight',           // 'straight', 'vertical', 'horizontal', 'diagonal', 'all'
    selectedGap = '0',                      // '0', '1', '2', '3', '4', '5', 'all'
    matchMode = 'all'                       // 'all' (exact or cut), 'exact_only', 'cut_only'
  } = options;

  const rows = grid.length;
  const cols = grid[0] ? grid[0].length : 7;
  const seqLen = targetSeq.length;
  const rawMatches = [];
  const rawPartialSetups = [];

  // Direction vectors
  const allDirections = [
    [0, 1, 'Horizontal', 'horizontal', 'HORIZONTAL'],
    [1, 0, 'Vertical', 'vertical', 'VERTICAL'],
    [1, 1, 'Diagonal Down-Right', 'diagonal', 'DIAGONAL'],
    [1, -1, 'Diagonal Down-Left', 'diagonal', 'DIAGONAL']
  ];

  const directions = allDirections.filter(([, , , category]) => {
    if (directionFilter === 'straight') return category === 'horizontal' || category === 'vertical';
    if (directionFilter === 'horizontal') return category === 'horizontal';
    if (directionFilter === 'vertical') return category === 'vertical';
    if (directionFilter === 'diagonal') return category === 'diagonal';
    return true; // 'all'
  });

  // Gap step multipliers (Gap 0 = adjacent / dist 1, Gap 1 = dist 2, ..., Gap 5 = dist 6)
  let gapsToTest = [0];
  if (selectedGap === 'all') {
    gapsToTest = [0, 1, 2, 3, 4, 5];
  } else if (selectedGap !== undefined && selectedGap !== null && selectedGap !== '') {
    const parsedG = parseInt(selectedGap, 10);
    if (!isNaN(parsedG) && parsedG >= 0 && parsedG <= 5) {
      gapsToTest = [parsedG];
    }
  }

  // Helper to extract digit from cell ('open' = index 0, 'close' = index 1)
  const getCellDigit = (r, c, digitType) => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
    const val = grid[r]?.[c]?.val;
    if (!val || val === '**' || !/^\d{2}$/.test(val)) return null;
    return digitType === 'open' ? val[0] : val[1];
  };

  const getPositionGroup = (combo) => {
    const allOpen = combo.every((d) => d === 'open');
    const allClose = combo.every((d) => d === 'close');
    if (allOpen) return 'OPEN';
    if (allClose) return 'CLOSE';
    return 'MIXED';
  };

  // Helper to check if a specific step combination matches full targetSeq
  const checkSequenceAlongPath = (rStart, cStart, dr, dc, gap, digitTypeCombo, dirName, axis) => {
    const matchedCells = [];
    let isCutMatch = false;
    const stepDist = gap + 1;

    for (let i = 0; i < seqLen; i++) {
      const r = rStart + i * dr * stepDist;
      const c = cStart + i * dc * stepDist;

      if (r < 0 || r >= rows || c < 0 || c >= cols) return null;

      const digitType = digitTypeCombo[i];
      const digit = getCellDigit(r, c, digitType);
      if (digit === null) return null;

      const targetD = targetSeq[i];
      const cutD = String((parseInt(targetD, 10) + 5) % 10);

      if (digit === targetD) {
        if (matchMode === 'cut_only') return null;
      } else if (digit === cutD) {
        if (matchMode === 'exact_only') return null;
        isCutMatch = true;
      } else {
        return null;
      }

      matchedCells.push({
        r,
        c,
        digit,
        digitType,
        val: grid[r][c].val
      });
    }

    const positionGroup = getPositionGroup(digitTypeCombo);
    const gapLabel = gap === 0 ? 'Gap 0' : `Gap ${gap}`;
    const posLabel =
      positionGroup === 'OPEN'
        ? 'OPENS'
        : positionGroup === 'CLOSE'
        ? 'CLOSES'
        : digitTypeCombo.map((d) => d[0].toUpperCase()).join('→');

    return {
      direction: gap === 0 ? dirName : `${dirName} (${gapLabel})`,
      axis,
      dr,
      dc,
      gap,
      positionGroup,
      isCutMatch,
      matchedDigits: matchedCells.map((cell) => cell.digit).join(''),
      matchedVals: matchedCells.map((cell) => cell.val).join('→'),
      digitTypeLabel: `${posLabel}${isCutMatch ? ' (Cut/Equal)' : ' (Exact)'}`,
      cells: matchedCells
    };
  };

  // Helper to check partial setups for ANY seqLen >= 2 (e.g. 2/3 or 3/4 digits right before an EMPTY cell)
  const checkPartialSequenceAlongPath = (rStart, cStart, dr, dc, gap, digitTypeCombo, dirName, axis) => {
    if (seqLen < 2) return null;

    const matchedCells = [];
    let isCutMatch = false;
    const stepDist = gap + 1;

    for (let i = 0; i < seqLen - 1; i++) {
      const r = rStart + i * dr * stepDist;
      const c = cStart + i * dc * stepDist;
      if (r < 0 || r >= rows || c < 0 || c >= cols) return null;

      const digitType = digitTypeCombo[i];
      const digit = getCellDigit(r, c, digitType);
      if (digit === null) return null;

      const targetD = targetSeq[i];
      const cutD = String((parseInt(targetD, 10) + 5) % 10);

      if (digit === targetD) {
        if (matchMode === 'cut_only') return null;
      } else if (digit === cutD) {
        if (matchMode === 'exact_only') return null;
        isCutMatch = true;
      } else {
        return null;
      }

      matchedCells.push({
        r,
        c,
        digit,
        digitType,
        val: grid[r][c].val
      });
    }

    // Final step must land on an EMPTY cell
    const targetR = rStart + (seqLen - 1) * dr * stepDist;
    const targetC = cStart + (seqLen - 1) * dc * stepDist;
    if (targetR < 0 || targetR >= rows || targetC < 0 || targetC >= cols) return null;

    const targetVal = grid[targetR]?.[targetC]?.val || '';
    if (targetVal !== '' && targetVal !== null) return null;

    const predictedDigit = targetSeq[seqLen - 1];
    const cutDigit = String((parseInt(predictedDigit, 10) + 5) % 10);
    const predictedDigitType = digitTypeCombo[seqLen - 1];
    const positionGroup = getPositionGroup(digitTypeCombo);
    const gapLabel = gap === 0 ? 'Gap 0' : `Gap ${gap}`;

    return {
      direction: gap === 0 ? dirName : `${dirName} (${gapLabel})`,
      axis,
      gap,
      positionGroup,
      isCutMatch,
      matchedDigits: matchedCells.map((cell) => cell.digit).join(''),
      matchedVals: matchedCells.map((cell) => cell.val).join('→'),
      digitTypeLabel: `${positionGroup}${isCutMatch ? ' (Cut/Equal)' : ' (Exact)'}`,
      cells: matchedCells,
      isPartialSetup: true,
      emptyCell: {
        r: targetR,
        c: targetC,
        predictedDigit,
        cutDigit,
        predictedDigitType
      }
    };
  };

  // Digit type combinations based on filter
  let digitCombos = [];
  if (digitTypeFilter === 'opens_only') {
    digitCombos = [Array(seqLen).fill('open')];
  } else if (digitTypeFilter === 'closes_only') {
    digitCombos = [Array(seqLen).fill('close')];
  } else if (digitTypeFilter === 'all' && seqLen <= 6) {
    // Mixed Open & Close mode (capped at seqLen <= 6 to prevent exponential blowup)
    const numCombos = Math.pow(2, seqLen);
    for (let i = 0; i < numCombos; i++) {
      const combo = [];
      for (let j = 0; j < seqLen; j++) {
        combo.push(i & (1 << j) ? 'close' : 'open');
      }
      digitCombos.push(combo);
    }
  } else {
    // Default 'pure_open_or_close' (and safe fallback when seqLen > 6):
    // Strictly ALL Opens OR strictly ALL Closes (NO mixed combos)
    digitCombos = [Array(seqLen).fill('open'), Array(seqLen).fill('close')];
  }

  // Separate deduplication trackers for complete matches vs partial setups
  const seenPaths = new Set();
  const seenPartialKeys = new Set();

  // Scan entire grid
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (const [dr, dc, dirName, , axis] of directions) {
        for (const gap of gapsToTest) {
          for (const combo of digitCombos) {
            const matchResult = checkSequenceAlongPath(r, c, dr, dc, gap, combo, dirName, axis);
            if (matchResult) {
              const pathKey = matchResult.cells.map((cell) => `${cell.r}:${cell.c}:${cell.digitType}`).join('|');
              if (!seenPaths.has(pathKey)) {
                seenPaths.add(pathKey);

                const lastCell = matchResult.cells[matchResult.cells.length - 1];
                let nextR = lastCell.r + dr * (gap + 1);
                let nextC = lastCell.c + dc * (gap + 1);
                if (axis === 'HORIZONTAL' && nextC >= cols) {
                  nextC = 0;
                  nextR = lastCell.r + 1;
                }

                let subsequentOutcome = null;
                let isLiveNextEmpty = false;
                let liveNextCell = null;

                if (nextR >= 0 && nextR < rows && nextC >= 0 && nextC < cols) {
                  const nextVal = grid[nextR]?.[nextC]?.val || '';
                  const samePosType = matchResult.positionGroup === 'CLOSE' ? 'close' : 'open';

                  if (nextVal && nextVal !== '**' && /^\d{2}$/.test(nextVal)) {
                    subsequentOutcome = {
                      nextR,
                      nextC,
                      nextVal,
                      nextOpen: nextVal[0],
                      nextClose: nextVal[1],
                      samePosType,
                      nextSameTypeDigit: samePosType === 'close' ? nextVal[1] : nextVal[0]
                    };
                  } else if (nextVal === '' || nextVal === null) {
                    isLiveNextEmpty = true;
                    liveNextCell = {
                      r: nextR,
                      c: nextC,
                      digitType: samePosType
                    };
                  }
                }

                rawMatches.push({
                  ...matchResult,
                  startRow: matchResult.cells[0].r,
                  endRow: lastCell.r,
                  subsequentOutcome,
                  isLiveNextEmpty,
                  liveNextCell
                });
              }
            } else {
              const partialResult = checkPartialSequenceAlongPath(r, c, dr, dc, gap, combo, dirName, axis);
              if (partialResult) {
                const partialKey = `${r}:${c}:${dirName}:${gap}:${combo[0]}:${partialResult.emptyCell.r}:${partialResult.emptyCell.c}`;
                if (!seenPartialKeys.has(partialKey)) {
                  seenPartialKeys.add(partialKey);
                  rawPartialSetups.push(partialResult);
                }
              }
            }
          }
        }
      }
    }
  }

  // Format matches with distinct colors and compute short-range row gaps (5 to 12 rows)
  const matches = rawMatches.map((m, idx) => {
    const prevMatch = idx > 0 ? rawMatches[idx - 1] : null;
    const rowGap = prevMatch ? Math.abs(m.startRow - prevMatch.startRow) : null;
    const isShortRangeGap = rowGap !== null && rowGap >= 5 && rowGap <= 12;

    return {
      id: `seq_match_${idx + 1}`,
      matchNumber: idx + 1,
      color: MATCH_COLORS[idx % MATCH_COLORS.length],
      direction: m.direction,
      axis: m.axis,
      gap: m.gap,
      positionGroup: m.positionGroup,
      isCutMatch: m.isCutMatch,
      matchedDigits: m.matchedDigits,
      matchedVals: m.matchedVals,
      digitTypeLabel: m.digitTypeLabel,
      cells: m.cells,
      startRow: m.startRow,
      endRow: m.endRow,
      rowGap,
      isShortRangeGap,
      subsequentOutcome: m.subsequentOutcome,
      isLiveNextEmpty: m.isLiveNextEmpty,
      liveNextCell: m.liveNextCell,
      summary: `Match #${idx + 1}: ${m.direction} [${m.positionGroup}] ${m.matchedVals} (${m.matchedDigits})${rowGap !== null ? ` | Gap: ${rowGap} Rows` : ''}`
    };
  });

  const partialSetups = rawPartialSetups.map((p, idx) => ({
    id: `partial_setup_${idx + 1}`,
    setupNumber: idx + 1,
    color: '#ec4899',
    direction: p.direction,
    axis: p.axis,
    gap: p.gap,
    positionGroup: p.positionGroup,
    isCutMatch: p.isCutMatch,
    matchedDigits: p.matchedDigits,
    matchedVals: p.matchedVals,
    digitTypeLabel: p.digitTypeLabel,
    cells: p.cells,
    emptyCell: p.emptyCell,
    summary: `Live Setup #${idx + 1}: [${p.positionGroup} • ${p.axis[0]}] ${p.matchedVals} (${p.matchedDigits}) → Needs ${p.emptyCell.predictedDigit} (Cut ${p.emptyCell.cutDigit}) at R${p.emptyCell.r + 1}`
  }));

  const openMatchCount = matches.filter((m) => m.positionGroup === 'OPEN').length;
  const closeMatchCount = matches.filter((m) => m.positionGroup === 'CLOSE').length;

  // Calculate Subsequent Predictions and Analytics
  const predictions = calculateOutcomePredictions(matches);

  return {
    targetSeq,
    targetSeqStr: targetSeq.join(' → '),
    totalMatches: matches.length,
    openMatchCount,
    closeMatchCount,
    shortRangeMatchesCount: matches.filter((m) => m.isShortRangeGap).length,
    partialSetupsCount: partialSetups.length,
    matches,
    partialSetups,
    predictions
  };
};

/**
 * Calculates subsequent outcome statistics (Predicted Next Same-Line Digit, Open, Close, Jodi)
 */
export const calculateOutcomePredictions = (matches) => {
  const openCounts = {};
  const closeCounts = {};
  const jodiCounts = {};
  const sameTypeCounts = {};

  const shortOpenCounts = {};
  const shortCloseCounts = {};

  let totalOutcomes = 0;
  let totalShortOutcomes = 0;

  matches.forEach((m) => {
    if (m.subsequentOutcome) {
      const { nextOpen, nextClose, nextVal, nextSameTypeDigit } = m.subsequentOutcome;
      totalOutcomes++;
      openCounts[nextOpen] = (openCounts[nextOpen] || 0) + 1;
      closeCounts[nextClose] = (closeCounts[nextClose] || 0) + 1;
      jodiCounts[nextVal] = (jodiCounts[nextVal] || 0) + 1;
      if (nextSameTypeDigit !== undefined && nextSameTypeDigit !== null) {
        sameTypeCounts[nextSameTypeDigit] = (sameTypeCounts[nextSameTypeDigit] || 0) + 1;
      }

      if (m.isShortRangeGap) {
        totalShortOutcomes++;
        shortOpenCounts[nextOpen] = (shortOpenCounts[nextOpen] || 0) + 1;
        shortCloseCounts[nextClose] = (shortCloseCounts[nextClose] || 0) + 1;
      }
    }
  });

  const getTopItems = (countsObj, total, includeCut = false) => {
    return Object.entries(countsObj)
      .map(([key, count]) => ({
        val: key,
        ...(includeCut ? { cutVal: String((parseInt(key, 10) + 5) % 10) } : {}),
        count,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count);
  };

  const topOpen = getTopItems(openCounts, totalOutcomes);
  const topClose = getTopItems(closeCounts, totalOutcomes);
  const topJodis = getTopItems(jodiCounts, totalOutcomes);
  const topNextSameType = getTopItems(sameTypeCounts, totalOutcomes, true);

  const topShortOpen = getTopItems(shortOpenCounts, totalShortOutcomes);
  const topShortClose = getTopItems(shortCloseCounts, totalShortOutcomes);

  const bestOpen = topShortOpen.length > 0 ? topShortOpen[0].val : (topOpen.length > 0 ? topOpen[0].val : '-');
  const bestClose = topShortClose.length > 0 ? topShortClose[0].val : (topClose.length > 0 ? topClose[0].val : '-');
  const cutOpen = bestOpen !== '-' ? String((parseInt(bestOpen, 10) + 5) % 10) : '-';
  const bestSameType = topNextSameType.length > 0 ? topNextSameType[0].val : '-';
  const cutSameType = bestSameType !== '-' ? String((parseInt(bestSameType, 10) + 5) % 10) : '-';

  return {
    totalOutcomes,
    totalShortOutcomes,
    topOpen,
    topClose,
    topJodis,
    topNextSameType,
    topShortOpen,
    topShortClose,
    bestOpen,
    bestClose,
    cutOpen,
    bestSameType,
    cutSameType
  };
};
