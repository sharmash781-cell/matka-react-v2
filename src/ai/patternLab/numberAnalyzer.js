// Pure ES module: Multi-Possibility Number Analyzer & Advanced Multi-Filter Search Engine
// Requirement #2 (Multi-Possibility Number Analyzer) & Requirement #8 (Advanced Search & Filtering)
// Supports 3-digit Pana (e.g. 120, 456), 2-digit Jodi (e.g. 69, 93), 1-digit Ank (0-9), or any clicked cell (r, c).
// Clearly separates VERIFIED mathematical relationships from APPROXIMATE / COINCIDENTAL similarities.

import {
  cutDigit,
  isRedJodi,
  getDeadJodi,
  getReverseJodi,
  calculatePlusTotal,
  calculateMinusTotal,
  calculateCN,
  calculateCloseCond,
  normalizeMatkaPana,
  getPanaTotal,
  getPanaType,
  getPanaFamily,
  getPanaFamilyKey,
  computeDoubleJodiTotalFamily,
  getJodiFamilySet,
  formatCellShort,
  formatCellCoord,
  normalizeChartForLab
} from './chartNormalizer.js';

const getCell = (lab, r, c) => {
  if (r < 0 || r >= lab.rows || c < 0 || c >= lab.cols) return null;
  const cell = lab.grid[r]?.[c];
  return cell && cell.isComplete ? cell : null;
};

/**
 * Multi-Possibility Number Analyzer:
 * Analyzes ANY Panna (3 digits), Jodi (2 digits), Single Ank (1 digit), or exact chart cell (r, c).
 * Returns structured sections + coordinate-locked visual annotations + cross-chart matches.
 */
export const analyzeNumberMultiPossibility = ({
  input = '',
  clickedCell = null,
  lab,
  allCharts = {}
}) => {
  const cleanRaw = String(input || '').trim();
  const digitsOnly = cleanRaw.replace(/\D/g, '');

  // If user clicked a cell without typing a query, default to its Open Pana (on Pana charts) or Jodi
  let mode = '';
  let queryValue = digitsOnly;
  if (!queryValue && clickedCell) {
    if (lab.kind === 'pana' && clickedCell.openPana) {
      queryValue = clickedCell.openPana;
    } else if (clickedCell.jodi) {
      queryValue = clickedCell.jodi;
    }
  }

  if (!queryValue) {
    return { valid: false, error: 'Enter a 3-digit Panna (e.g. 120), 2-digit Jodi (e.g. 69), 1-digit Ank (0-9), or click any chart cell.' };
  }

  if (queryValue.length === 3) mode = 'pana';
  else if (queryValue.length === 2) mode = 'jodi';
  else if (queryValue.length === 1) mode = 'single';
  else return { valid: false, error: `Unsupported input "${cleanRaw}". Enter 1 digit (Ank), 2 digits (Jodi), or 3 digits (Panna).` };

  const findings = [];
  const annotations = [];

  if (mode === 'pana') {
    const rawDigits = [parseInt(queryValue[0], 10), parseInt(queryValue[1], 10), parseInt(queryValue[2], 10)];
    const canonical = normalizeMatkaPana(queryValue);
    const canonDigits = [parseInt(canonical[0], 10), parseInt(canonical[1], 10), parseInt(canonical[2], 10)];
    const type = getPanaType(canonical);
    const singleTotal = getPanaTotal(canonical);
    const cutSingle = cutDigit(singleTotal);
    const family = getPanaFamily(canonical);
    const familyKey = getPanaFamilyKey(canonical);

    const uniqueDigits = Array.from(new Set(canonDigits));
    const digitCounts = {};
    canonDigits.forEach((d) => { digitCounts[d] = (digitCounts[d] || 0) + 1; });
    const repeatedDigits = Object.entries(digitCounts).filter(([, cnt]) => cnt > 1).map(([d, cnt]) => `${d} (${cnt}x)`);
    const cutPana = normalizeMatkaPana(canonDigits.map(cutDigit).join(''));
    const pairDiffs = [
      `D2-D1=${(canonDigits[1] - canonDigits[0] + 10) % 10}`,
      `D3-D2=${(canonDigits[2] - canonDigits[1] + 10) % 10}`,
      `D3-D1=${(canonDigits[2] - canonDigits[0] + 10) % 10}`
    ];

    // 1. Structural Decomposition (Verified Mathematical Facts)
    findings.push({
      id: 'ana_struct',
      title: `Panna ${queryValue}${canonical !== queryValue ? ` (Canonical: ${canonical})` : ''} — Structural Decomposition`,
      kind: 'VERIFIED MATH',
      color: '#38bdf8',
      items: [
        { label: 'Individual Digits & Positions', value: `D1=${canonDigits[0]}, D2=${canonDigits[1]}, D3=${canonDigits[2]}${canonical !== queryValue ? ` (raw: ${rawDigits.join('-')})` : ''}` },
        { label: 'Type & Uniqueness', value: `${type} (${type === 'SP' ? '3 Unique Digits' : type === 'DP' ? `Repeated: ${repeatedDigits.join(', ')}` : `Triple: ${repeatedDigits[0]}`})` },
        { label: 'Single Ank (Digit Sum mod 10)', value: `(${canonDigits.join('+')}) % 10 = ${singleTotal} (Cut Ank = ${cutSingle})` },
        { label: 'Full Cut Opposite Panna', value: `${cutPana} (each digit +5 mod 10)` },
        { label: 'Cut-Digit Family (Key ' + familyKey + ')', value: `${family.length} Panas: ${family.join(', ')}` },
        { label: 'Internal Digit Differences', value: pairDiffs.join(' | ') }
      ]
    });

    // 2. Historical Occurrences on Current Chart
    const exactOpen = lab.byOpenPana.get(canonical) || [];
    const exactClose = lab.byClosePana.get(canonical) || [];
    const famOpen = lab.byOpenFam.get(familyKey) || [];
    const famClose = lab.byCloseFam.get(familyKey) || [];
    const allExact = [...exactOpen.map((c) => ({ cell: c, side: 'open' })), ...exactClose.map((c) => ({ cell: c, side: 'close' }))]
      .sort((a, b) => a.cell.r - b.cell.r || a.cell.c - b.cell.c);

    // Compute exact week intervals between occurrences
    const intervals = [];
    for (let i = 1; i < allExact.length; i++) {
      intervals.push(allExact[i].cell.r - allExact[i - 1].cell.r);
    }
    const avgGap = intervals.length ? (intervals.reduce((a, b) => a + b, 0) / intervals.length).toFixed(1) : 'N/A';
    const lastOcc = allExact[allExact.length - 1] || null;
    const weeksSinceLast = lastOcc ? (lab.rows - 1 - lastOcc.cell.r) : null;

    allExact.slice(-6).forEach((occ, idx) => {
      annotations.push({
        id: `ana_occ_${idx}_${occ.cell.key}_${occ.side}`,
        type: 'rect',
        r: occ.cell.r,
        c: occ.cell.c,
        part: occ.side,
        color: '#f59e0b',
        label: `${canonical} (${occ.side[0].toUpperCase()})`
      });
    });

    findings.push({
      id: 'ana_history',
      title: `Historical Occurrences in ${lab.name}`,
      kind: 'VERIFIED HISTORY',
      color: '#f59e0b',
      items: [
        { label: `Exact ${canonical} Hits`, value: `${allExact.length} total (Open: ${exactOpen.length}, Close: ${exactClose.length})` },
        { label: `Family ${familyKey} Hits`, value: `${famOpen.length + famClose.length} total (Open: ${famOpen.length}, Close: ${famClose.length})` },
        { label: 'Interval Spacing', value: intervals.length ? `Avg ${avgGap} wks | Recent gaps: ${intervals.slice(-5).map((g) => `${g}w`).join(', ')}` : 'Insufficient repeats for interval' },
        { label: 'Recency / Dormancy', value: lastOcc ? `Last seen at ${formatCellCoord(lastOcc.cell.r, lastOcc.cell.c, lab.dates)} (${weeksSinceLast}w ago)` : 'Never appeared in this chart' },
        { label: 'Recent Locations', value: allExact.slice(-6).map((o) => `${formatCellShort(o.cell.r, o.cell.c)}(${o.side[0].toUpperCase()}:${o.cell.jodi})`).join(' | ') || 'None' }
      ]
    });

    // 3. Neighbor & Directional Analysis (Upper, Lower, Left, Right, Cross, Diagonal) around Exact Occurrences
    if (allExact.length > 0) {
      const belowTotCnt = new Int32Array(10);
      const nextDayOpenCnt = new Int32Array(10);
      const crossFamCnt = new Map();
      let belowN = 0, nextN = 0, crossN = 0;

      for (const { cell } of allExact) {
        const below = getCell(lab, cell.r + 1, cell.c);
        if (below) { belowN++; belowTotCnt[below.total]++; }
        const right = getCell(lab, cell.r, cell.c + 1);
        if (right) { nextN++; nextDayOpenCnt[right.open]++; }
        const crL = getCell(lab, cell.r + 1, cell.c - 1);
        const crR = getCell(lab, cell.r + 1, cell.c + 1);
        [crL, crR].forEach((nb) => {
          if (nb && nb.openFam) {
            crossN++;
            crossFamCnt.set(nb.openFam, (crossFamCnt.get(nb.openFam) || 0) + 1);
          }
        });
      }

      const topBelowTot = Array.from({ length: 10 }, (_, d) => [d, belowTotCnt[d]]).sort((a, b) => b[1] - a[1]).slice(0, 3).filter((x) => x[1] > 0);
      const topNextOpen = Array.from({ length: 10 }, (_, d) => [d, nextDayOpenCnt[d]]).sort((a, b) => b[1] - a[1]).slice(0, 3).filter((x) => x[1] > 0);
      const topCrossFam = Array.from(crossFamCnt.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3);

      // Annotate upper, lower, left, right, cross around the MOST RECENT occurrence (or clicked cell!)
      const focus = (clickedCell && (clickedCell.openPana === canonical || clickedCell.closePana === canonical))
        ? clickedCell
        : lastOcc.cell;

      const nbSpecs = [
        { lbl: 'UP -1w', cell: getCell(lab, focus.r - 1, focus.c), color: '#38bdf8' },
        { lbl: 'DN +1w', cell: getCell(lab, focus.r + 1, focus.c), color: '#10b981' },
        { lbl: 'LEFT', cell: getCell(lab, focus.r, focus.c - 1), color: '#a855f7' },
        { lbl: 'RIGHT', cell: getCell(lab, focus.r, focus.c + 1), color: '#ec4899' },
        { lbl: 'CROSS-L', cell: getCell(lab, focus.r + 1, focus.c - 1), color: '#f97316' },
        { lbl: 'CROSS-R', cell: getCell(lab, focus.r + 1, focus.c + 1), color: '#22d3ee' }
      ];
      nbSpecs.forEach((nb) => {
        if (!nb.cell) return;
        annotations.push({
          id: `ana_nb_${nb.lbl}_${nb.cell.key}`,
          type: 'arrow',
          r1: focus.r, c1: focus.c, part1: 'jodi',
          r2: nb.cell.r, c2: nb.cell.c, part2: 'jodi',
          color: nb.color,
          label: `${nb.lbl}: ${nb.cell.jodi}`
        });
      });

      findings.push({
        id: 'ana_neighbors',
        title: `Directional & Neighbor Relationships (Focus: ${formatCellShort(focus.r, focus.c)})`,
        kind: allExact.length >= 6 ? 'OBSERVED DISTRIBUTION' : 'COINCIDENTAL / SMALL SAMPLE',
        color: '#10b981',
        items: [
          ...nbSpecs.filter((x) => x.cell).map((x) => ({
            label: `${x.lbl} (${formatCellShort(x.cell.r, x.cell.c)})`,
            value: `${x.cell.openPana || '---'}-${x.cell.jodi}-${x.cell.closePana || '---'} (T${x.cell.total}, D${x.cell.diff}, OpenDiff=${(x.cell.open - focus.open + 10) % 10})`
          })),
          { label: `Next-Week (+1w) Totals (N=${belowN})`, value: topBelowTot.map(([d, n]) => `T${d}: ${n}/${belowN}`).join(' | ') || 'N/A' },
          { label: `Next-Day Open Digits (N=${nextN})`, value: topNextOpen.map(([d, n]) => `${d}: ${n}/${nextN}`).join(' | ') || 'N/A' },
          { label: `Cross-Below Open Families (N=${crossN})`, value: topCrossFam.map(([fk, n]) => `Fam ${fk}: ${n}x`).join(' | ') || 'N/A' }
        ]
      });
    }

    // 4. Cross-Chart Comparison (all other loaded Pana charts!)
    const crossMatches = [];
    for (const [cName, cObj] of Object.entries(allCharts || {})) {
      if (cName === lab.name) continue;
      if (cObj?.chartType !== 'pana' && !/\(PANA\)/i.test(cName)) continue;
      const otherLab = normalizeChartForLab(cName, cObj);
      const oEx = (otherLab.byOpenPana.get(canonical)?.length || 0) + (otherLab.byClosePana.get(canonical)?.length || 0);
      const oFam = (otherLab.byOpenFam.get(familyKey)?.length || 0) + (otherLab.byCloseFam.get(familyKey)?.length || 0);
      const lastO = otherLab.byAnyPana.get(canonical)?.slice(-1)[0];
      if (oEx > 0) {
        crossMatches.push({
          label: cName,
          value: `Exact ${oEx}x | Fam ${oFam}x${lastO ? ` | Last: ${formatCellShort(lastO.r, lastO.c)} (${lastO.jodi})` : ''}`
        });
      }
    }
    if (crossMatches.length > 0) {
      findings.push({
        id: 'ana_crosschart',
        title: `Cross-Chart Comparison (${crossMatches.length} Other Pana Charts)`,
        kind: 'CROSS-CHART VERIFIED',
        color: '#a855f7',
        items: crossMatches
      });
    }

    return {
      valid: true,
      mode: 'pana',
      query: canonical,
      headline: `Panna ${canonical} (${type}) • Ank ${singleTotal} • Cut-Family ${familyKey}`,
      focusRow: lastOcc ? lastOcc.cell.r : Math.max(0, lab.rows - 1),
      findings,
      annotations
    };
  }

  if (mode === 'jodi') {
    const o = parseInt(queryValue[0], 10);
    const c = parseInt(queryValue[1], 10);
    const total = calculatePlusTotal(o, c);
    const diff = calculateMinusTotal(o, c);
    const cn = calculateCN(o, c);
    const closeCond = calculateCloseCond(o, c);
    const red = isRedJodi(queryValue);
    const dead = getDeadJodi(queryValue);
    const rev = getReverseJodi(queryValue);
    const fam = Array.from(getJodiFamilySet(queryValue)).sort();
    const djt = computeDoubleJodiTotalFamily(queryValue);

    findings.push({
      id: 'ana_jodi_struct',
      title: `Jodi ${queryValue} — Complete Mathematical Profile`,
      kind: 'VERIFIED MATH',
      color: '#38bdf8',
      items: [
        { label: 'Digits & Type', value: `Open=${o} (Cut ${cutDigit(o)}), Close=${c} (Cut ${cutDigit(c)}) • ${red ? (o === c ? 'RED TWIN' : 'RED CUT PAIR') : 'Standard Jodi'}` },
        { label: 'Totals & Conditions', value: `Plus Total=${total} | Minus Diff=${diff} | CN=${cn} | CloseCond=${closeCond}` },
        { label: 'Transforms', value: `Dead/Cut=${dead} | Reverse=${rev} | Family (${fam.length}): ${fam.join(', ')}` },
        { label: '2x(Jodi+Total) Formula', value: djt ? `2 x (${queryValue} + ${total}) = ${djt.raw3} -> Pana ${djt.normPana} (${djt.type}) -> Fam ${djt.familyKey}` : 'N/A' }
      ]
    });

    const exactHits = lab.byJodi.get(queryValue) || [];
    const famHits = lab.byJodiFam.get(fam[0]) || [];
    const gaps = [];
    for (let i = 1; i < exactHits.length; i++) gaps.push(exactHits[i].r - exactHits[i - 1].r);
    const lastHit = exactHits[exactHits.length - 1] || null;

    exactHits.slice(-6).forEach((cell, i) => {
      annotations.push({
        id: `ana_jodi_${i}_${cell.key}`,
        type: 'circle',
        r: cell.r, c: cell.c, part: 'jodi',
        color: '#f59e0b',
        label: cell.jodi
      });
    });

    findings.push({
      id: 'ana_jodi_hist',
      title: `Historical Occurrences in ${lab.name}`,
      kind: 'VERIFIED HISTORY',
      color: '#f59e0b',
      items: [
        { label: `Exact ${queryValue} Count`, value: `${exactHits.length} times (${lab.validCells.length ? ((100 * exactHits.length) / lab.validCells.length).toFixed(2) : 0}% vs 1.00% uniform)` },
        { label: `8-Jodi Family Count`, value: `${famHits.length} times across chart` },
        { label: 'Week Intervals', value: gaps.length ? `Avg ${(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1)}w | Recent: ${gaps.slice(-5).map((g) => `${g}w`).join(', ')}` : 'Fewer than 2 occurrences' },
        { label: 'Recent Positions', value: exactHits.slice(-6).map((x) => `${formatCellShort(x.r, x.c)}${x.openPana ? `(${x.openPana}-${x.closePana})` : ''}`).join(' | ') || 'None' }
      ]
    });

    if (lastHit) {
      const focus = (clickedCell && clickedCell.jodi === queryValue) ? clickedCell : lastHit;
      const nbs = [
        { lbl: 'UP -1w', cell: getCell(lab, focus.r - 1, focus.c), color: '#38bdf8' },
        { lbl: 'DN +1w', cell: getCell(lab, focus.r + 1, focus.c), color: '#10b981' },
        { lbl: 'NEXT DAY', cell: getCell(lab, focus.r, focus.c + 1), color: '#ec4899' },
        { lbl: 'CROSS-L', cell: getCell(lab, focus.r + 1, focus.c - 1), color: '#f97316' },
        { lbl: 'CROSS-R', cell: getCell(lab, focus.r + 1, focus.c + 1), color: '#22d3ee' }
      ];
      nbs.forEach((nb) => {
        if (!nb.cell) return;
        annotations.push({
          id: `ana_jnb_${nb.lbl}_${nb.cell.key}`,
          type: 'arrow',
          r1: focus.r, c1: focus.c, part1: 'jodi',
          r2: nb.cell.r, c2: nb.cell.c, part2: 'jodi',
          color: nb.color,
          label: `${nb.lbl}: ${nb.cell.jodi}`
        });
      });

      // Aggregate what followed exactHits next day & next week
      const nextDayTot = new Int32Array(10);
      const nextWkOpen = new Int32Array(10);
      let ndN = 0, nwN = 0;
      exactHits.forEach((h) => {
        const nd = getCell(lab, h.r, h.c + 1);
        if (nd) { ndN++; nextDayTot[nd.total]++; }
        const nw = getCell(lab, h.r + 1, h.c);
        if (nw) { nwN++; nextWkOpen[nw.open]++; }
      });
      const topNdT = Array.from({ length: 10 }, (_, d) => [d, nextDayTot[d]]).sort((a, b) => b[1] - a[1]).slice(0, 3).filter((x) => x[1] > 0);
      const topNwO = Array.from({ length: 10 }, (_, d) => [d, nextWkOpen[d]]).sort((a, b) => b[1] - a[1]).slice(0, 3).filter((x) => x[1] > 0);

      findings.push({
        id: 'ana_jodi_nb',
        title: `Surroundings & Follow-ups (Focus: ${formatCellShort(focus.r, focus.c)})`,
        kind: exactHits.length >= 8 ? 'OBSERVED DISTRIBUTION' : 'COINCIDENTAL / SMALL SAMPLE',
        color: '#10b981',
        items: [
          ...nbs.filter((x) => x.cell).map((x) => ({
            label: `${x.lbl} (${formatCellShort(x.cell.r, x.cell.c)})`,
            value: `${x.cell.jodi} (T${x.cell.total}, D${x.cell.diff}, OpenShift=${(x.cell.open - o + 10) % 10}, CloseShift=${(x.cell.close - c + 10) % 10})`
          })),
          { label: `Next-Day Totals (N=${ndN})`, value: topNdT.map(([d, n]) => `T${d}:${n}`).join(' | ') || 'N/A' },
          { label: `Next-Week Opens (N=${nwN})`, value: topNwO.map(([d, n]) => `${d}:${n}`).join(' | ') || 'N/A' }
        ]
      });
    }

    return {
      valid: true,
      mode: 'jodi',
      query: queryValue,
      headline: `Jodi ${queryValue} • Total ${total} • Diff ${diff} • Dead ${dead} • Rev ${rev}`,
      focusRow: lastHit ? lastHit.r : Math.max(0, lab.rows - 1),
      findings,
      annotations
    };
  }

  // Single digit (0..9)
  const d = parseInt(queryValue, 10);
  const openHits = lab.byOpen[d] || [];
  const closeHits = lab.byClose[d] || [];
  const totHits = lab.byTotal[d] || [];
  const recentOpen = openHits.slice(-5);
  recentOpen.forEach((cell, i) => {
    annotations.push({
      id: `ana_dig_${i}_${cell.key}`,
      type: 'circle',
      r: cell.r, c: cell.c, part: 'jodi',
      color: '#38bdf8',
      label: `O=${d}`
    });
  });

  findings.push({
    id: 'ana_single',
    title: `Single Ank ${d} (Cut ${cutDigit(d)}) — Chart Distribution`,
    kind: 'VERIFIED STATS',
    color: '#38bdf8',
    items: [
      { label: 'Open Occurrences', value: `${openHits.length} / ${lab.validCells.length} (${lab.validCells.length ? ((100 * openHits.length) / lab.validCells.length).toFixed(1) : 0}%)` },
      { label: 'Close Occurrences', value: `${closeHits.length} / ${lab.validCells.length} (${lab.validCells.length ? ((100 * closeHits.length) / lab.validCells.length).toFixed(1) : 0}%)` },
      { label: 'As Plus Total', value: `${totHits.length} times` },
      { label: 'Recent Open Positions', value: recentOpen.map((x) => `${formatCellShort(x.r, x.c)}(${x.jodi})`).join(' | ') || 'None' }
    ]
  });

  return {
    valid: true,
    mode: 'single',
    query: queryValue,
    headline: `Single Ank ${d} • Cut ${cutDigit(d)} • Open ${openHits.length}x / Close ${closeHits.length}x`,
    focusRow: recentOpen[recentOpen.length - 1]?.r ?? Math.max(0, lab.rows - 1),
    findings,
    annotations
  };
};

/**
 * Requirement #8: Advanced Combinable Multi-Filter Search Engine
 * Supports combining simultaneously:
 * - number / pana / jodi / family
 * - digit & position (D1, D2, D3, open, close)
 * - color / red / twin / panaType (SP/DP/TP)
 * - date substring & week range (fromWeek..toWeek) & weekday column
 * - relationship filter (vertical_repeat, horiz_repeat, one_up_vert, one_down_vert, cross_same_total, djt_hit)
 * - custom math expression: e.g. "total=5", "diff=3", "open+close=8", "d1+d2=7", "cn=4", "2jt=145"
 */
export const runAdvancedSearch = (lab, filters = {}) => {
  if (!lab || !lab.validCells.length) return { matches: [], annotations: [], summary: 'No chart data loaded.' };

  const numQ = String(filters.number || '').trim().replace(/\D/g, '');
  const includeFamily = Boolean(filters.includeFamily);
  const digitQ = filters.digit !== '' && filters.digit !== undefined && filters.digit !== null ? parseInt(filters.digit, 10) : null;
  const digitPos = filters.digitPos || 'any'; // any, open, close, d1, d2, d3
  const colorType = filters.colorType || 'all'; // all, red, twin, cutpair, standard
  const panaType = filters.panaType || 'all'; // all, SP, DP, TP
  const dateText = String(filters.dateText || '').trim().toLowerCase();
  const fromWeek = filters.fromWeek ? parseInt(filters.fromWeek, 10) : null;
  const toWeek = filters.toWeek ? parseInt(filters.toWeek, 10) : null;
  const weekday = filters.weekday !== '' && filters.weekday !== undefined && filters.weekday !== null ? parseInt(filters.weekday, 10) : null;
  const relation = filters.relation || 'all'; // all, vert_repeat, horiz_repeat, one_up_vert, one_down_vert, cross_same_tot, djt_hit
  const mathExpr = String(filters.mathExpr || '').trim().toLowerCase();

  // Pre-parse target family if numQ is set
  const targetPanaCanon = numQ.length === 3 ? normalizeMatkaPana(numQ) : '';
  const targetPanaFam = targetPanaCanon ? getPanaFamilyKey(targetPanaCanon) : '';
  const targetJodiFam = numQ.length === 2 ? getJodiFamilySet(numQ) : null;

  // Parse custom math condition safely (no eval!)
  const matchCustomMath = (cell) => {
    if (!mathExpr) return true;
    const m = mathExpr.match(/^([a-z0-9_+]+)\s*(=|==|!=|>|<)\s*(\d{1,3})$/);
    if (!m) return true;
    const lhs = m[1], op = m[2], rhs = parseInt(m[3], 10);
    let val = null;
    if (lhs === 'total' || lhs === 't') val = cell.total;
    else if (lhs === 'diff' || lhs === 'd') val = cell.diff;
    else if (lhs === 'open' || lhs === 'o') val = cell.open;
    else if (lhs === 'close' || lhs === 'c') val = cell.close;
    else if (lhs === 'cn') val = cell.cn;
    else if (lhs === 'cc' || lhs === 'closecond') val = cell.closeCond;
    else if (lhs === 'open+close' || lhs === 'o+c') val = (cell.open + cell.close) % 10;
    else if (lhs === 'd1') val = cell.openDigits ? cell.openDigits[0] : null;
    else if (lhs === 'd2') val = cell.openDigits ? cell.openDigits[1] : null;
    else if (lhs === 'd3') val = cell.openDigits ? cell.openDigits[2] : null;
    else if (lhs === 'd1+d2') val = cell.openDigits ? (cell.openDigits[0] + cell.openDigits[1]) % 10 : null;
    else if (lhs === 'd1+d3') val = cell.openDigits ? (cell.openDigits[0] + cell.openDigits[2]) % 10 : null;
    else if (lhs === '2jt') {
      if (!cell.djt) return false;
      const rhsStr = String(rhs).padStart(3, '0');
      const rhsFam = getPanaFamilyKey(normalizeMatkaPana(rhsStr));
      return cell.djt.familyKey === rhsFam || cell.djt.normPana === normalizeMatkaPana(rhsStr);
    }
    if (val === null) return false;
    if (op === '=' || op === '==') return val === rhs;
    if (op === '!=') return val !== rhs;
    if (op === '>') return val > rhs;
    if (op === '<') return val < rhs;
    return true;
  };

  const matches = [];
  const annotations = [];

  for (const cell of lab.validCells) {
    if (fromWeek !== null && cell.weekNum < fromWeek) continue;
    if (toWeek !== null && cell.weekNum > toWeek) continue;
    if (weekday !== null && cell.c !== weekday) continue;
    if (dateText && !cell.dateLabel.toLowerCase().includes(dateText)) continue;

    // Color filter
    if (colorType === 'red' && !cell.isRed) continue;
    if (colorType === 'twin' && !cell.isTwin) continue;
    if (colorType === 'cutpair' && !cell.isCutPair) continue;
    if (colorType === 'standard' && cell.isRed) continue;

    // Pana type filter
    if (panaType !== 'all') {
      if (cell.openType !== panaType && cell.closeType !== panaType) continue;
    }

    // Number / Panna / Jodi filter
    if (numQ) {
      if (numQ.length === 3) {
        const hitExact = cell.openPana === targetPanaCanon || cell.closePana === targetPanaCanon;
        const hitFam = includeFamily && (cell.openFam === targetPanaFam || cell.closeFam === targetPanaFam);
        if (!hitExact && !hitFam) continue;
      } else if (numQ.length === 2) {
        const hitExact = cell.jodi === numQ;
        const hitFam = includeFamily && targetJodiFam?.has(cell.jodi);
        if (!hitExact && !hitFam) continue;
      } else if (numQ.length === 1) {
        const d = parseInt(numQ, 10);
        if (cell.open !== d && cell.close !== d) continue;
      }
    }

    // Digit + position filter
    if (digitQ !== null && !Number.isNaN(digitQ)) {
      if (digitPos === 'open' && cell.open !== digitQ) continue;
      else if (digitPos === 'close' && cell.close !== digitQ) continue;
      else if (digitPos === 'd1' && cell.openDigits?.[0] !== digitQ && cell.closeDigits?.[0] !== digitQ) continue;
      else if (digitPos === 'd2' && cell.openDigits?.[1] !== digitQ && cell.closeDigits?.[1] !== digitQ) continue;
      else if (digitPos === 'd3' && cell.openDigits?.[2] !== digitQ && cell.closeDigits?.[2] !== digitQ) continue;
      else if (digitPos === 'any') {
        const inJ = cell.open === digitQ || cell.close === digitQ;
        const inP = cell.openDigits?.includes(digitQ) || cell.closeDigits?.includes(digitQ);
        if (!inJ && !inP) continue;
      }
    }

    // Custom math filter
    if (!matchCustomMath(cell)) continue;

    // Structural relationship filter
    let relLink = null;
    if (relation !== 'all') {
      if (relation === 'vert_repeat') {
        const prev = getCell(lab, cell.r - 1, cell.c);
        if (!prev || (prev.jodi !== cell.jodi && prev.open !== cell.open && prev.close !== cell.close)) continue;
        relLink = { src: prev, label: 'VERT REP' };
      } else if (relation === 'horiz_repeat') {
        const prev = getCell(lab, cell.r, cell.c - 1);
        if (!prev || prev.jodi !== cell.jodi) continue;
        relLink = { src: prev, label: 'BRACKET' };
      } else if (relation === 'one_up_vert') {
        const prev = getCell(lab, cell.r - 1, cell.c);
        if (!prev || (prev.open + 1) % 10 !== cell.open) continue;
        relLink = { src: prev, label: '+1 UP' };
      } else if (relation === 'one_down_vert') {
        const prev = getCell(lab, cell.r - 1, cell.c);
        if (!prev || (prev.open + 9) % 10 !== cell.open) continue;
        relLink = { src: prev, label: '-1 DN' };
      } else if (relation === 'cross_same_tot') {
        const prev = getCell(lab, cell.r - 1, cell.c + 1);
        if (!prev || prev.total !== cell.total) continue;
        relLink = { src: prev, label: `T${cell.total}=T${prev.total}` };
      } else if (relation === 'djt_hit') {
        const prev = getCell(lab, cell.r - 1, cell.c - 1) || getCell(lab, cell.r, cell.c - 1);
        if (!prev || !prev.djt || (cell.openFam !== prev.djt.familyKey && cell.closeFam !== prev.djt.familyKey)) continue;
        relLink = { src: prev, label: `2xJT F${prev.djt.familyKey}` };
      }
    }

    matches.push({ cell, relLink });
  }

  // Generate clean visual annotations for up to 35 most recent matches
  matches.slice(-35).forEach(({ cell, relLink }, idx) => {
    annotations.push({
      id: `flt_${idx}_${cell.key}`,
      type: 'rect',
      r: cell.r, c: cell.c, part: 'jodi',
      color: '#ec4899',
      layerId: 'customRules',
      label: cell.jodi
    });
    if (relLink?.src) {
      annotations.push({
        id: `flt_arr_${idx}_${cell.key}`,
        type: 'arrow',
        r1: relLink.src.r, c1: relLink.src.c, part1: 'jodi',
        r2: cell.r, c2: cell.c, part2: 'jodi',
        color: '#f59e0b',
        layerId: 'customRules',
        label: relLink.label
      });
    }
  });

  return {
    matches,
    annotations,
    focusRow: matches.length ? matches[matches.length - 1].cell.r : Math.max(0, lab.rows - 1),
    summary: `Found ${matches.length} verified cell match${matches.length === 1 ? '' : 'es'} in ${lab.name}.`
  };
};
