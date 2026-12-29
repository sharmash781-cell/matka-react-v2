/**
 * Smart Find Chat & Scan Engine v2 (Tenglish + English, 0ms Client-Side)
 * - Understands natural Tenglish & English queries for Jodi + Pana charts
 * - Auto-resolves paired <MARKET> (PANA) chart when Pana is requested
 * - Supports: Circle, Connect/Arrow, Twin, Red, Family, Cut, Open/Close digit,
 *   Total, 3-digit Pana lookup, Scan Latest / Cell Origin, Scan User-Drawn Cells,
 *   Undo / Redo / Clear / Help, and fallback to queryChart() relational engine
 * - Returns structured `matches` for clickable jump chips inside bot replies
 */
import { queryChart, analyzeCellOrigin } from './queryEngine';
import { isRedPair } from '../context/ChartContext';

export const DAY_NAMES = ['Mo', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const TWIN_SET = new Set(['00', '11', '22', '33', '44', '55', '66', '77', '88', '99']);

const DAY_NAME_REGEX_MAP = [
  { col: 0, re: /\b(mon|monday|mo|somavaram|somvar)\b/i },
  { col: 1, re: /\b(tue|tues|tuesday|tu|mangalavaram|mangalvar)\b/i },
  { col: 2, re: /\b(wed|wednesday|we|budhavaram|budhvar)\b/i },
  { col: 3, re: /\b(thu|thur|thurs|thursday|th|guruvaram|gurvar)\b/i },
  { col: 4, re: /\b(fri|friday|fr|sukravaram|shukravaram)\b/i },
  { col: 5, re: /\b(sat|saturday|sa|sanivaram|shanivaram)\b/i },
  { col: 6, re: /\b(sun|sunday|su|adivaram|aadivaram)\b/i }
];

const cutDigit = (d) => (d + 5) % 10;

export const getJodiFamilyList = (jodiStr) => {
  if (!jodiStr || !/^\d{2}$/.test(jodiStr)) return [];
  const o = parseInt(jodiStr[0], 10);
  const c = parseInt(jodiStr[1], 10);
  return Array.from(new Set([
    `${o}${c}`,
    `${cutDigit(o)}${c}`,
    `${o}${cutDigit(c)}`,
    `${cutDigit(o)}${cutDigit(c)}`,
    `${c}${o}`,
    `${cutDigit(c)}${o}`,
    `${c}${cutDigit(o)}`,
    `${cutDigit(c)}${cutDigit(o)}`
  ]));
};

export const stripPanaSuffix = (name = '') =>
  name.trim().toUpperCase().replace(/\s*\(PANA\)$/i, '').replace(/\s+(?:PANA|PANEL)$/i, '').trim();

export const resolveChartContext = (charts, activeChartKey, rawText = '') => {
  const keys = Object.keys(charts || {});
  const lower = rawText.toLowerCase();

  let targetBase = stripPanaSuffix(activeChartKey || keys[0] || 'SRIDEVI');
  const explicitPanaWanted = /\b(open\s*pana|close\s*pana|pana|panel|panna|patta)\b/i.test(lower);
  const explicitJodiWanted = /\b(jodi\s*chart)\b/i.test(lower);

  const baseNames = Array.from(new Set(keys.map(stripPanaSuffix)))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const base of baseNames) {
    const bLow = base.toLowerCase();
    const alias = bLow.replace(/dayy/g, 'day').replace(/nightt/g, 'night').replace(/_/g, ' ');
    if (lower.includes(bLow) || (alias !== bLow && lower.includes(alias))) {
      targetBase = base;
      break;
    }
  }

  const jodiKey = keys.find((k) => !/\(PANA\)$/i.test(k) && stripPanaSuffix(k) === targetBase) || null;
  const panaKey = keys.find((k) => /\(PANA\)$/i.test(k) && stripPanaSuffix(k) === targetBase) || null;

  const isActivePana = /\(PANA\)$/i.test(activeChartKey || '');
  const preferredKey = explicitPanaWanted
    ? (panaKey || activeChartKey)
    : explicitJodiWanted
    ? (jodiKey || activeChartKey)
    : (isActivePana ? (panaKey || activeChartKey) : (jodiKey || activeChartKey));

  return {
    targetBase,
    jodiKey,
    panaKey,
    preferredKey,
    explicitPanaWanted
  };
};

const normalizeTenglish = (text = '') => {
  let s = text.toLowerCase().trim();
  s = s.replace(
    /\b(\d)\s+(\d)\b(?=\s*(?:lo|ki|ni|ko|open|close|pana|jodi|circle|mark|family|cut|ekkada|undha|unda|scan|connect|line))/g,
    '$1$2'
  );
  return s;
};

const extractDayFilter = (norm) => {
  for (const d of DAY_NAME_REGEX_MAP) {
    if (d.re.test(norm)) return d.col;
  }
  return null;
};

const extractLimit = (norm) => {
  const m = norm.match(/\b(?:last|recent|top)\s*(\d{1,2})\b/i);
  return m ? Math.max(1, Math.min(30, parseInt(m[1], 10))) : null;
};

export const formatCellLoc = (r, c) => `R#${r + 1} ${DAY_NAMES[c] || `C${c + 1}`}`;

const makeJumpChips = (hits, maxChips = 8) =>
  hits
    .slice(-maxChips)
    .reverse()
    .map((h) => ({
      r: h.r,
      c: h.c,
      val: h.val || h.op || h.cp || '',
      label: `${formatCellLoc(h.r, h.c)}: ${h.val || ''}${h.op ? ` (${h.op})` : ''}`
    }));

/**
 * Analyzes cells manually circled/connected by the user on the chart.
 */
export const scanDrawnCells = ({ cells = [], grid = [], chartKey = '' }) => {
  const valid = [];
  const seen = new Set();
  for (const pos of cells) {
    if (pos.r < 0 || pos.r >= grid.length) continue;
    const row = grid[pos.r];
    if (!Array.isArray(row) || pos.c < 0 || pos.c >= row.length) continue;
    const key = `${pos.r}_${pos.c}`;
    if (seen.has(key)) continue;
    const cell = row[pos.c];
    const val = (cell?.val || '').toString().trim();
    if (!/^\d{2}$/.test(val)) continue;
    seen.add(key);
    const o = parseInt(val[0], 10);
    const cl = parseInt(val[1], 10);
    valid.push({
      r: pos.r,
      c: pos.c,
      val,
      o,
      cl,
      total: (o + cl) % 10,
      diff: (cl - o + 10) % 10,
      op: (cell?.openPana || '').toString().trim(),
      cp: (cell?.closePana || '').toString().trim()
    });
  }

  valid.sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));

  if (valid.length === 0) {
    return {
      reply: 'Nuvvu draw chesina area lo valid Jodi cells dorakaledu bro. Pen/Circle/Line tho chart cells meeda draw chesi malli "Scan Drawn" nokku!'
    };
  }

  const lines = valid.map(
    (v) =>
      `• ${formatCellLoc(v.r, v.c)} → ${v.val} (T=${v.total}, D=${v.diff}${v.op ? `, OpenPana ${v.op}` : ''}${v.cp ? `, ClosePana ${v.cp}` : ''})`
  );

  // Detect shared relationships between drawn cells
  const insights = [];
  if (valid.length >= 2) {
    const totals = valid.map((v) => v.total);
    if (new Set(totals).size === 1) insights.push(`All share SAME Total = ${totals[0]}`);
    const opens = valid.map((v) => v.o);
    if (new Set(opens).size === 1) insights.push(`All share SAME Open = ${opens[0]}`);
    const closes = valid.map((v) => v.cl);
    if (new Set(closes).size === 1) insights.push(`All share SAME Close = ${closes[0]}`);

    const fam0 = new Set(getJodiFamilyList(valid[0].val));
    if (valid.every((v) => fam0.has(v.val))) insights.push(`All belong to ${valid[0].val} Family!`);

    const diffs = [];
    for (let i = 1; i < totals.length; i++) {
      diffs.push((totals[i] - totals[i - 1] + 10) % 10);
    }
    if (diffs.length >= 1 && new Set(diffs).size === 1 && diffs[0] !== 0) {
      const nextT = (totals[totals.length - 1] + diffs[0]) % 10;
      insights.push(`Total Sequence +${diffs[0]} detected → Next expected Total: ${nextT}`);
    }
  }

  const newest = valid[valid.length - 1];
  const origin = analyzeCellOrigin(grid, newest.r, newest.c);
  if (origin) {
    insights.push(
      `Latest (${newest.val}) Origin: Open ${origin.openDigit} (${origin.openOrigins?.length || 0} rules), Close ${origin.closeDigit} (${origin.closeOrigins?.length || 0} rules)`
    );
  }

  return {
    reply: [
      `${chartKey} lo nuvvu draw chesina ${valid.length} cell(s) scan chesa bro:`,
      ...lines.slice(-6),
      ...(insights.length ? [`Insights: ${insights.join(' • ')}`] : [])
    ].join('\n'),
    matches: makeJumpChips(valid, 8),
    jumpToRow: newest.r,
    runOriginAt: { r: newest.r, c: newest.c }
  };
};

export const processFinderChat = ({
  message,
  charts,
  activeChartKey,
  drawnCells = []
}) => {
  const raw = (message || '').trim();
  if (!raw) {
    return {
      reply: 'Cheppu bro, em search or circle cheyali? (e.g. "54 lo open pana circle chey", "twin chupinchu", "total 9")'
    };
  }

  const norm = normalizeTenglish(raw);
  const ctx = resolveChartContext(charts, activeChartKey, norm);
  const targetChartKey = ctx.preferredKey;
  const targetChartObj = charts?.[targetChartKey];
  const grid = targetChartObj?.data || [];
  const cols = targetChartObj?.cols || 7;
  const dayFilter = extractDayFilter(norm);
  const limitCount = extractLimit(norm);

  // 1. CLEAR / UNDO / REDO COMMANDS
  if (/^(clear|reset|clean|teesey|erase all|remove all|clear all)\b/i.test(norm) || /\b(clear chey|anni teesey)\b/i.test(norm)) {
    return {
      reply: 'Done bro! Anni circles, lines, drawings, and highlights clear chesa.',
      annotationMode: 'clear',
      searchQuery: ''
    };
  }

  if (/^(undo|venakki|back)\b/i.test(norm) || /\b(undo chey|last di teesey)\b/i.test(norm)) {
    return {
      reply: 'Last action undo chesa bro!',
      annotationMode: 'undo'
    };
  }

  if (/^(redo)\b/i.test(norm)) {
    return {
      reply: 'Redo chesa bro!',
      annotationMode: 'redo'
    };
  }

  // 2. HELP COMMAND
  if (/^(help|commands|em adagochu|\?)$/i.test(norm) || /\b(em em adagochu|how to use)\b/i.test(norm)) {
    return {
      reply: [
        'Tenglish or English lo edaina adugu bro:',
        '• Pana & Circle: "54 lo open pana ni circle chey", "54 ki open pana ekkadaina undha?", "148 pana"',
        '• Digits & Totals: "open 5 circle chey", "close 4", "total 9", "54 family", "54 cut"',
        '• Special: "twin chupinchu", "red jodi", "mon 54", "54 ni connect chey"',
        '• Scan & Draw: "last cell scan chey", "scan my drawing" (Pen/Circle/Line/Erase + Undo/Redo)'
      ].join('\n')
    };
  }

  // 3. SCAN USER DRAWING
  if (/\b(my draw|drawn|nenu draw|nenu circle|chesina|scan draw)\b/i.test(norm)) {
    return scanDrawnCells({ cells: drawnCells, grid, chartKey: targetChartKey });
  }

  // Intent flags
  const wantsCircle = /\b(circle|round|gundu|mark|highlight|chupinchu|pettu|show)\b/i.test(norm);
  const wantsConnect = /\b(connect|line|kalupu|jodu|link|arrow)\b/i.test(norm);
  const wantsScan = /\b(scan|origin|ela vachindi|analyze|analysis|breakdown|pattern)\b/i.test(norm);
  const wantsAsk = /\b(ekkada|ekkadaina|undha|unda|undhaa|vachinda|came|where|find|search|check|how many|enni|entha)\b/i.test(norm);
  const wantsOpenPana = /\b(open\s*pana|open\s*panel|open\s*patta|open\s*panna)\b/i.test(norm);
  const wantsClosePana = /\b(close\s*pana|close\s*panel|close\s*patta|close\s*panna)\b/i.test(norm);
  const wantsAnyPana = ctx.explicitPanaWanted || wantsOpenPana || wantsClosePana;

  const maybeAddLines = (annotations, hits, color = '#ef4444') => {
    if (!wantsConnect || hits.length < 2) return;
    const tail = hits.slice(-(limitCount || 6));
    for (let i = 0; i < tail.length - 1; i++) {
      annotations.push({
        id: `bline_${Date.now()}_${i}`,
        type: 'line',
        from: { r: tail[i].r, c: tail[i].c },
        to: { r: tail[i + 1].r, c: tail[i + 1].c },
        color,
        arrow: true
      });
    }
  };

  // 4. TWIN / DOUBLE JODI
  if (/\b(twin|twins|double|janta|same digit)\b/i.test(norm) && !/\b(open double|close double)\b/i.test(norm)) {
    let found = [];
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(cols, row.length); c++) {
        if (dayFilter !== null && c !== dayFilter) continue;
        const val = (row[c]?.val || '').toString().trim();
        if (TWIN_SET.has(val)) {
          found.push({ r, c, val, op: row[c]?.openPana || '', cp: row[c]?.closePana || '' });
        }
      }
    }
    if (limitCount) found = found.slice(-limitCount);

    if (found.length === 0) {
      return {
        reply: `${targetChartKey} lo Twin jodis em dorakaledu bro.`,
        switchChartKey: targetChartKey
      };
    }

    const annotations = found.map((m, idx) => ({
      id: `bcirc_${Date.now()}_${idx}`,
      type: 'circle',
      r: m.r,
      c: m.c,
      color: '#ec4899',
      targetPart: 'jodi',
      label: m.val
    }));
    maybeAddLines(annotations, found, '#f59e0b');

    return {
      reply: `${targetChartKey}${dayFilter !== null ? ` (${DAY_NAMES[dayFilter]})` : ''} lo total ${found.length} Twin jodis unnai bro! Circle chesa — tap any chip to jump:`,
      switchChartKey: targetChartKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches: makeJumpChips(found, 8),
      jumpToRow: found[found.length - 1].r
    };
  }

  // 5. SPECIFIC 3-DIGIT PANA SEARCH
  const pana3Match = norm.match(/\b(\d{3})\b/);
  if (pana3Match && !/\brow\s*\d{3}\b/i.test(norm)) {
    const p3 = pana3Match[1];
    const scanKey = ctx.panaKey || targetChartKey;
    const scanGrid = charts?.[scanKey]?.data || [];
    const scanCols = charts?.[scanKey]?.cols || 7;

    let hits = [];
    for (let r = 0; r < scanGrid.length; r++) {
      const row = scanGrid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(scanCols, row.length); c++) {
        if (dayFilter !== null && c !== dayFilter) continue;
        const op = (row[c]?.openPana || '').toString().trim();
        const cp = (row[c]?.closePana || '').toString().trim();
        const val = (row[c]?.val || '').toString().trim();
        const hitOpen = !wantsClosePana && op === p3;
        const hitClose = !wantsOpenPana && cp === p3;
        if (hitOpen || hitClose) {
          hits.push({
            r,
            c,
            val,
            op,
            cp,
            part: hitOpen && hitClose ? 'both' : hitOpen ? 'openPana' : 'closePana'
          });
        }
      }
    }
    if (limitCount) hits = hits.slice(-limitCount);

    if (hits.length === 0) {
      return {
        reply: `${scanKey} chart lo Pana "${p3}" ekkada dorakaledu bro.`,
        switchChartKey: scanKey
      };
    }

    const annotations = hits.map((h, idx) => ({
      id: `bcirc_${Date.now()}_${idx}`,
      type: 'circle',
      r: h.r,
      c: h.c,
      color: h.part === 'closePana' ? '#a855f7' : '#06b6d4',
      targetPart: h.part,
      label: p3
    }));
    maybeAddLines(annotations, hits, '#ef4444');

    return {
      reply: `${scanKey} lo Pana ${p3} total ${hits.length} times vachindi bro! Circle chesa:`,
      switchChartKey: scanKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches: makeJumpChips(hits, 8),
      jumpToRow: hits[hits.length - 1].r
    };
  }

  // 6. OPEN / CLOSE SINGLE DIGIT OR TOTAL SEARCH (e.g. "open 5 circle chey", "close 4", "total 9")
  const singleRuleMatch = norm.match(/\b(open|close|total|mottam|motham)\s*(?:digit|ank|number|is|=)?\s*(\d)\b/i);
  if (singleRuleMatch && !wantsAnyPana && !/\b(to|same|down|up|near)\b/i.test(norm)) {
    const kind = singleRuleMatch[1].toLowerCase();
    const targetD = parseInt(singleRuleMatch[2], 10);
    let hits = [];

    for (let r = 0; r < grid.length; r++) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(cols, row.length); c++) {
        if (dayFilter !== null && c !== dayFilter) continue;
        const val = (row[c]?.val || '').toString().trim();
        if (!/^\d{2}$/.test(val)) continue;
        const o = parseInt(val[0], 10);
        const cl = parseInt(val[1], 10);
        const ok =
          kind === 'open'
            ? o === targetD
            : kind === 'close'
            ? cl === targetD
            : (o + cl) % 10 === targetD;
        if (ok) {
          hits.push({ r, c, val, op: row[c]?.openPana || '', cp: row[c]?.closePana || '' });
        }
      }
    }
    if (limitCount) hits = hits.slice(-limitCount);

    if (hits.length === 0) {
      return {
        reply: `${targetChartKey} lo ${kind.toUpperCase()} ${targetD} dorakaledu bro.`,
        switchChartKey: targetChartKey
      };
    }

    const color = kind === 'open' ? '#06b6d4' : kind === 'close' ? '#a855f7' : '#f59e0b';
    const annotations = hits.map((h, idx) => ({
      id: `bcirc_${Date.now()}_${idx}`,
      type: 'circle',
      r: h.r,
      c: h.c,
      color,
      targetPart: 'jodi',
      label: h.val
    }));
    maybeAddLines(annotations, hits, color);

    const labelName = kind === 'open' ? 'Open' : kind === 'close' ? 'Close' : 'Total';
    return {
      reply: `${targetChartKey}${dayFilter !== null ? ` (${DAY_NAMES[dayFilter]})` : ''} lo ${labelName} ${targetD} total ${hits.length} times undi bro! Circle chesa:`,
      switchChartKey: targetChartKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches: makeJumpChips(hits, 8),
      jumpToRow: hits[hits.length - 1].r
    };
  }

  // 7. SCAN CELL ORIGIN
  if (wantsScan && !/\b(sequence|master|open-close finder)\b/i.test(norm)) {
    let targetR = -1;
    let targetC = -1;
    const rowMatch = norm.match(/\br#?\s*(\d{1,4})\b/i) || norm.match(/\brow\s*(\d{1,4})\b/i);
    const jodiMatch = norm.match(/\b(\d{2})\b/);

    if (rowMatch) {
      const rCand = parseInt(rowMatch[1], 10) - 1;
      if (rCand >= 0 && rCand < grid.length) {
        targetR = rCand;
        targetC = dayFilter !== null ? Math.min(cols - 1, dayFilter) : 0;
      }
    } else if (jodiMatch) {
      const targetJ = jodiMatch[1];
      for (let r = grid.length - 1; r >= 0 && targetR === -1; r--) {
        const row = grid[r];
        if (!Array.isArray(row)) continue;
        for (let c = Math.min(cols, row.length) - 1; c >= 0; c--) {
          if (dayFilter !== null && c !== dayFilter) continue;
          if ((row[c]?.val || '').toString().trim() === targetJ) {
            targetR = r;
            targetC = c;
            break;
          }
        }
      }
    }

    if (targetR === -1) {
      for (let r = grid.length - 1; r >= 0 && targetR === -1; r--) {
        const row = grid[r];
        if (!Array.isArray(row)) continue;
        for (let c = Math.min(cols, row.length) - 1; c >= 0; c--) {
          if (dayFilter !== null && c !== dayFilter) continue;
          if (/^\d{2}$/.test((row[c]?.val || '').toString().trim())) {
            targetR = r;
            targetC = c;
            break;
          }
        }
      }
    }

    if (targetR !== -1) {
      const origin = analyzeCellOrigin(grid, targetR, targetC);
      if (origin) {
        const openCnt = origin.openOrigins?.length || 0;
        const closeCnt = origin.closeOrigins?.length || 0;
        const topOpen = origin.openOrigins?.[0]?.title || 'No direct rule';
        const topClose = origin.closeOrigins?.[0]?.title || 'No direct rule';
        return {
          reply: `${targetChartKey} ${formatCellLoc(targetR, targetC)} (${origin.targetVal}) scan chesa bro!\n• Open ${origin.openDigit}: ${openCnt} rule(s) (${topOpen})\n• Close ${origin.closeDigit}: ${closeCnt} rule(s) (${topClose})\nKindha full Origin Breakdown open chesa.`,
          switchChartKey: targetChartKey,
          botAnnotations: [
            { id: `bcirc_${Date.now()}_0`, type: 'circle', r: targetR, c: targetC, color: '#f59e0b', targetPart: 'jodi', label: origin.targetVal }
          ],
          annotationMode: 'replace',
          matches: [{ r: targetR, c: targetC, val: origin.targetVal, label: `${formatCellLoc(targetR, targetC)}: ${origin.targetVal}` }],
          jumpToRow: targetR,
          runOriginAt: { r: targetR, c: targetC }
        };
      }
    }
  }

  // 8. 2-DIGIT JODI + OPEN/CLOSE PANA / CIRCLE / CONNECT / FAMILY / CUT
  const jodi2Match = norm.match(/\b(\d{2})\b/);
  if (jodi2Match && (wantsAnyPana || wantsCircle || wantsConnect || wantsAsk || /\b(family|cut|oppo|opposite)\b/i.test(norm) || /^\d{2}$/.test(norm))) {
    const jodi = jodi2Match[1];
    const wantsFamily = /\bfamily\b/i.test(norm);
    const wantsCut = /\b(cut|oppo|opposite)\b/i.test(norm);
    const cutJodi = `${cutDigit(parseInt(jodi[0], 10))}${cutDigit(parseInt(jodi[1], 10))}`;
    const searchSet = new Set(wantsFamily ? getJodiFamilyList(jodi) : wantsCut ? [jodi, cutJodi] : [jodi]);

    const scanKey = wantsAnyPana ? (ctx.panaKey || targetChartKey) : targetChartKey;
    const scanGrid = charts?.[scanKey]?.data || [];
    const scanCols = charts?.[scanKey]?.cols || 7;

    let hits = [];
    for (let r = 0; r < scanGrid.length; r++) {
      const row = scanGrid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(scanCols, row.length); c++) {
        if (dayFilter !== null && c !== dayFilter) continue;
        const val = (row[c]?.val || '').toString().trim();
        if (searchSet.has(val)) {
          hits.push({
            r,
            c,
            val,
            op: (row[c]?.openPana || '').toString().trim(),
            cp: (row[c]?.closePana || '').toString().trim()
          });
        }
      }
    }
    if (limitCount) hits = hits.slice(-limitCount);

    if (hits.length === 0) {
      return {
        reply: `${scanKey} chart lo "${jodi}"${wantsFamily ? ' family' : wantsCut ? ` / cut ${cutJodi}` : ''} ekkada dorakaledu bro.`,
        switchChartKey: scanKey
      };
    }

    const targetPart = wantsOpenPana ? 'openPana' : wantsClosePana ? 'closePana' : 'jodi';
    const annotations = hits.map((h, idx) => ({
      id: `bcirc_${Date.now()}_${idx}`,
      type: 'circle',
      r: h.r,
      c: h.c,
      color: h.val === jodi ? '#ef4444' : '#06b6d4',
      targetPart,
      label: wantsOpenPana ? (h.op || h.val) : wantsClosePana ? (h.cp || h.val) : h.val
    }));
    maybeAddLines(annotations, hits, '#ef4444');

    if (wantsAnyPana) {
      const uniqueOpen = Array.from(new Set(hits.map((h) => h.op).filter(Boolean)));
      const uniqueClose = Array.from(new Set(hits.map((h) => h.cp).filter(Boolean)));
      return {
        reply: `${scanKey} lo ${jodi}${wantsFamily ? ' family' : ''} total ${hits.length} times vachindi bro! ${wantsOpenPana ? 'Open Pana' : wantsClosePana ? 'Close Pana' : 'Pana'} circle chesa.\n• Open Panas (${uniqueOpen.length}): ${uniqueOpen.slice(-10).join(', ') || 'N/A'}\n• Close Panas (${uniqueClose.length}): ${uniqueClose.slice(-10).join(', ') || 'N/A'}`,
        switchChartKey: scanKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches: makeJumpChips(hits, 8),
        jumpToRow: hits[hits.length - 1].r
      };
    }

    return {
      reply: `${scanKey}${dayFilter !== null ? ` (${DAY_NAMES[dayFilter]})` : ''} lo ${jodi}${wantsFamily ? ' family' : wantsCut ? ` + cut ${cutJodi}` : ''} total ${hits.length} times undi bro! Circle chesa:`,
      switchChartKey: scanKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches: makeJumpChips(hits, 8),
      jumpToRow: hits[hits.length - 1].r
    };
  }

  // 9. RED JODI
  if (/\b(red|red jodi|red pair|erupu|red janta)\b/i.test(norm)) {
    let hits = [];
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(cols, row.length); c++) {
        if (dayFilter !== null && c !== dayFilter) continue;
        const val = (row[c]?.val || '').toString().trim();
        if (isRedPair(val)) hits.push({ r, c, val, op: row[c]?.openPana || '' });
      }
    }
    if (limitCount) hits = hits.slice(-limitCount);
    const annotations = hits.map((h, idx) => ({
      id: `bcirc_${Date.now()}_${idx}`,
      type: 'circle',
      r: h.r,
      c: h.c,
      color: '#ef4444',
      targetPart: 'jodi',
      label: h.val
    }));
    maybeAddLines(annotations, hits, '#ef4444');
    return {
      reply: `${targetChartKey} lo total ${hits.length} Red Jodis unnai bro! Circle chesa:`,
      switchChartKey: targetChartKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches: makeJumpChips(hits, 8),
      jumpToRow: hits.length ? hits[hits.length - 1].r : undefined
    };
  }

  // 10. FALLBACK TO UNIVERSAL RELATIONAL QUERY ENGINE (queryChart)
  const cleanedForQuery = norm
    .replace(/\b(bro|yaar|please|pls|chey|chupinchu|pettu|ekkada|ekkadaina|undha|unda|vachinda|circle|mark|ni|lo|ki)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const qRes = queryChart(grid, cleanedForQuery || norm);
  const matches = qRes?.matches || [];

  if (matches.length > 0) {
    const annotations = matches.map((m, idx) => ({
      id: `bcirc_${Date.now()}_${idx}`,
      type: 'circle',
      r: m.r,
      c: m.c,
      color: m.color || '#06b6d4',
      targetPart: 'jodi',
      label: m.val
    }));
    maybeAddLines(annotations, matches, '#f59e0b');

    const countLabel = matches.some((m) => m.pairId)
      ? `${new Set(matches.map((m) => m.pairId)).size} pattern match(es)`
      : `${matches.length} cell(s)`;

    return {
      reply: `${targetChartKey} lo "${cleanedForQuery || raw}" ki ${countLabel} dorikai bro! Highlight + circle chesa:`,
      switchChartKey: targetChartKey,
      searchQuery: cleanedForQuery || raw,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches: makeJumpChips(matches, 8),
      jumpToRow: matches[matches.length - 1].r
    };
  }

  return {
    reply: `${targetChartKey} lo "${raw}" ki direct match dorakaledu bro. Try: "54 lo open pana circle chey", "twin chupinchu", "open 5", "total 9", "03 family", or "148 pana".`,
    switchChartKey: targetChartKey
  };
};
