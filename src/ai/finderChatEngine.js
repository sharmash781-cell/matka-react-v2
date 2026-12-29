/**
 * Smart Find Chat & Scan Engine (Tenglish + English, 0ms Client-Side)
 * Understands natural Telugu-in-English (Tenglish) and English queries for:
 * - Jodi & Pana charts (auto-resolves paired <MARKET> (PANA) chart when Pana is asked)
 * - Circle / Mark / Connect Line bot actions on the chart
 * - Twin, Family, Red Jodi, Open/Close digit, Total, Pana lookup, & Pattern Scan
 * - Undo / Clear / Help & fallback to queryChart() relational engine
 */
import { queryChart, analyzeCellOrigin } from './queryEngine';
import { isRedPair } from '../context/ChartContext';

const DAY_NAMES = ['Mo', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const TWIN_SET = new Set(['00', '11', '22', '33', '44', '55', '66', '77', '88', '99']);

const cutDigit = (d) => (d + 5) % 10;

const getJodiFamilyList = (jodiStr) => {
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

const stripPanaSuffix = (name = '') =>
  name.trim().toUpperCase().replace(/\s*\(PANA\)$/i, '').replace(/\s+(?:PANA|PANEL)$/i, '').trim();

/**
 * Resolves if user mentioned a specific market in their message, otherwise uses activeChartKey.
 * Also finds the paired Jodi and Pana chart keys.
 */
export const resolveChartContext = (charts, activeChartKey, rawText = '') => {
  const keys = Object.keys(charts || {});
  const lower = rawText.toLowerCase();

  let targetBase = stripPanaSuffix(activeChartKey || keys[0] || 'SRIDEVI');
  let explicitPanaWanted = /\b(open\s*pana|close\s*pana|pana|panel|panna|patta|sp|dp|tp)\b/i.test(lower);

  // Check if user explicitly named another market in the message
  const baseNames = Array.from(new Set(keys.map(stripPanaSuffix)))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length); // longest first (e.g. SRIDEVI NIGHT before SRIDEVI)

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
    : (isActivePana ? (panaKey || activeChartKey) : (jodiKey || activeChartKey));

  return {
    targetBase,
    jodiKey,
    panaKey,
    preferredKey,
    explicitPanaWanted
  };
};

/**
 * Normalizes Tenglish phrases into clean intent signals while preserving digits.
 */
const normalizeTenglish = (text = '') => {
  let s = text.toLowerCase().trim();
  // Merge spaced 2-digit numbers like "5 4" when user says "5 4 lo open pana"
  s = s.replace(/\b(\d)\s+(\d)\b(?=\s*(?:lo|ki|ni|ko|open|close|pana|jodi|circle|mark|family|cut|ekkada|undha|unda|scan))/g, '$1$2');
  return s;
};

const formatCellLoc = (r, c) => `R#${r + 1} ${DAY_NAMES[c] || `C${c + 1}`}`;

/**
 * Main handler for a chat message in Find tab.
 * Returns:
 * {
 *   reply: string,            // Tenglish + English friendly response
 *   switchChartKey?: string,  // If chat wants to switch view to Pana/another market
 *   searchQuery?: string,     // Optional query string to sync with queryEngine
 *   botAnnotations?: Array,   // Circles/Lines to draw on the active chart
 *   annotationMode?: 'replace' | 'append' | 'clear' | 'undo',
 *   jumpToRow?: number,       // Row index (0-based) to scroll to
 *   runOriginAt?: { r, c }    // Trigger origin breakdown card
 * }
 */
export const processFinderChat = ({
  message,
  charts,
  activeChartKey,
  userDrawings = []
}) => {
  const raw = (message || '').trim();
  if (!raw) {
    return { reply: 'Cheppu bro, em search or circle cheyali? (e.g. "54 lo open pana circle chey", "twin chupinchu")' };
  }

  const norm = normalizeTenglish(raw);
  const ctx = resolveChartContext(charts, activeChartKey, norm);
  const targetChartKey = ctx.preferredKey;
  const targetChartObj = charts?.[targetChartKey];
  const grid = targetChartObj?.data || [];
  const cols = targetChartObj?.cols || 7;
  const isPanaChart = /\(PANA\)$/i.test(targetChartKey);

  // 1. CLEAR / UNDO COMMANDS
  if (/^(clear|reset|clean|teesey|erase|remove all|clear all)\b/i.test(norm) || /\b(clear chey|teesey|anni teesey)\b/i.test(norm)) {
    return {
      reply: 'Done bro! Anni circles, lines, and highlights clear chesa.',
      annotationMode: 'clear',
      searchQuery: ''
    };
  }

  if (/^(undo|venakki|back)\b/i.test(norm) || /\b(undo chey|last di teesey)\b/i.test(norm)) {
    return {
      reply: 'Last drawing/circle undo chesa bro!',
      annotationMode: 'undo'
    };
  }

  // 2. HELP COMMAND
  if (/^(help|commands|em adagochu|\?)$/i.test(norm) || /\b(em em adagochu|how to use)\b/i.test(norm)) {
    return {
      reply: [
        'Ee commands Telugu-English (Tenglish) or English lo edaina adagochu bro:',
        '• Circle / Mark: "54 lo open pana ni circle chey", "twin circle chey", "54 family mark chey"',
        '• Ask / Find: "54 ki open pana ekkadaina undha?", "148 pana ekkada vachindi?", "red jodi chupinchu"',
        '• Connect / Draw: "54 ni connect chey", "last 5 twin connect chey" (or Draw Pen tho nuvve draw chey!)',
        '• Scan: "last cell scan chey", "R#12 Tue scan chey", "sequence totals"'
      ].join('\n')
    };
  }

  // Intent flags
  const wantsCircle = /\b(circle|round|gundu|mark|highlight|chupinchu|pettu|show)\b/i.test(norm);
  const wantsConnect = /\b(connect|line|kalupu|jodu|link|arrow)\b/i.test(norm);
  const wantsScan = /\b(scan|origin|ela vachindi|analyze|analysis|breakdown|pattern)\b/i.test(norm);
  const wantsAsk = /\b(ekkada|ekkadaina|undha|unda|undhaa|vachinda|came|where|find|search|check|how many|enni|entha)\b/i.test(norm);
  const wantsOpenPana = /\b(open\s*pana|open\s*panel|open\s*patta|open\s*panna)\b/i.test(norm);
  const wantsClosePana = /\b(close\s*pana|close\s*panel|close\s*patta|close\s*panna)\b/i.test(norm);
  const wantsAnyPana = ctx.explicitPanaWanted || wantsOpenPana || wantsClosePana;

  // 3. TWIN / DOUBLE JODI
  if (/\b(twin|twins|double|janta|same digit)\b/i.test(norm) && !/\b(open double|close double)\b/i.test(norm)) {
    const found = [];
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(cols, row.length); c++) {
        const val = (row[c]?.val || '').toString().trim();
        if (TWIN_SET.has(val)) {
          found.push({
            r,
            c,
            val,
            openPana: row[c]?.openPana || '',
            closePana: row[c]?.closePana || ''
          });
        }
      }
    }

    if (found.length === 0) {
      return {
        reply: `${targetChartKey} chart lo Twin jodis (00, 11..99) em dorakaledu bro.`,
        switchChartKey: targetChartKey
      };
    }

    const annotations = found.map((m) => ({
      type: 'circle',
      r: m.r,
      c: m.c,
      color: '#ec4899',
      targetPart: 'jodi',
      label: m.val
    }));

    if (wantsConnect && found.length >= 2) {
      const tail = found.slice(-6);
      for (let i = 0; i < tail.length - 1; i++) {
        annotations.push({
          type: 'line',
          from: { r: tail[i].r, c: tail[i].c },
          to: { r: tail[i + 1].r, c: tail[i + 1].c },
          color: '#f59e0b'
        });
      }
    }

    const latest = found.slice(-5).reverse().map((m) =>
      `${formatCellLoc(m.r, m.c)}: ${m.val}${m.openPana ? ` (${m.openPana}-${m.closePana || '?'})` : ''}`
    );

    return {
      reply: `${targetChartKey} lo total ${found.length} Twin jodis unnai bro! Anni circle chesa.\nLatest: ${latest.join(' | ')}`,
      switchChartKey: targetChartKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      jumpToRow: found[found.length - 1].r
    };
  }

  // 4. SPECIFIC 3-DIGIT PANA SEARCH (e.g. "148 pana ekkada vachindi", "148 circle chey")
  const pana3Match = norm.match(/\b(\d{3})\b/);
  if (pana3Match && (!/\brow\s*\d{3}\b/i.test(norm))) {
    const p3 = pana3Match[1];
    const scanKey = ctx.panaKey || targetChartKey;
    const scanGrid = charts?.[scanKey]?.data || [];
    const scanCols = charts?.[scanKey]?.cols || 7;

    const hits = [];
    for (let r = 0; r < scanGrid.length; r++) {
      const row = scanGrid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(scanCols, row.length); c++) {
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

    if (hits.length === 0) {
      return {
        reply: `${scanKey} chart lo Pana "${p3}" ekkada dorakaledu bro.`,
        switchChartKey: scanKey
      };
    }

    const annotations = hits.map((h) => ({
      type: 'circle',
      r: h.r,
      c: h.c,
      color: h.part === 'closePana' ? '#a855f7' : '#06b6d4',
      targetPart: h.part,
      label: p3
    }));

    if (wantsConnect && hits.length >= 2) {
      const tail = hits.slice(-6);
      for (let i = 0; i < tail.length - 1; i++) {
        annotations.push({
          type: 'line',
          from: { r: tail[i].r, c: tail[i].c },
          to: { r: tail[i + 1].r, c: tail[i + 1].c },
          color: '#ef4444'
        });
      }
    }

    const latestList = hits.slice(-5).reverse().map((h) =>
      `${formatCellLoc(h.r, h.c)}: ${h.op || '---'} | ${h.val || '--'} | ${h.cp || '---'}`
    );

    return {
      reply: `${scanKey} lo Pana ${p3} total ${hits.length} times vachindi bro! Circle chesa.\nLatest: ${latestList.join(' • ')}`,
      switchChartKey: scanKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      jumpToRow: hits[hits.length - 1].r
    };
  }

  // 5. SCAN CELL ORIGIN (e.g. "last cell scan chey", "scan 54", "R#12 Tue scan")
  if (wantsScan && !/\b(sequence|master|open-close finder)\b/i.test(norm)) {
    // Find target cell: explicit row/day, or last valid cell, or latest match of a 2-digit jodi
    let targetR = -1;
    let targetC = -1;
    const jodiMatch = norm.match(/\b(\d{2})\b/);

    if (jodiMatch) {
      const targetJ = jodiMatch[1];
      for (let r = grid.length - 1; r >= 0 && targetR === -1; r--) {
        const row = grid[r];
        if (!Array.isArray(row)) continue;
        for (let c = Math.min(cols, row.length) - 1; c >= 0; c--) {
          if ((row[c]?.val || '').toString().trim() === targetJ) {
            targetR = r;
            targetC = c;
            break;
          }
        }
      }
    } else if (userDrawings.length > 0) {
      // Pick the latest user-drawn cell if available
      const lastDraw = userDrawings[userDrawings.length - 1];
      if (lastDraw?.cell) {
        targetR = lastDraw.cell.r;
        targetC = lastDraw.cell.c;
      }
    }

    if (targetR === -1) {
      // Fallback: latest non-empty cell in chart
      for (let r = grid.length - 1; r >= 0 && targetR === -1; r--) {
        const row = grid[r];
        if (!Array.isArray(row)) continue;
        for (let c = Math.min(cols, row.length) - 1; c >= 0; c--) {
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
          reply: `${targetChartKey} ${formatCellLoc(targetR, targetC)} (${origin.targetVal}) scan chesa bro!\n• Open ${origin.openDigit}: ${openCnt} pattern(s) (${topOpen})\n• Close ${origin.closeDigit}: ${closeCnt} pattern(s) (${topClose})\nKindha full Pattern Origin Breakdown open chesa.`,
          switchChartKey: targetChartKey,
          botAnnotations: [{ type: 'circle', r: targetR, c: targetC, color: '#f59e0b', targetPart: 'jodi', label: origin.targetVal }],
          annotationMode: 'replace',
          jumpToRow: targetR,
          runOriginAt: { r: targetR, c: targetC }
        };
      }
    }
  }

  // 6. 2-DIGIT JODI + OPEN/CLOSE PANA / CIRCLE / CONNECT / FAMILY
  const jodi2Match = norm.match(/\b(\d{2})\b/);
  if (jodi2Match && (wantsAnyPana || wantsCircle || wantsConnect || wantsAsk || /\bfamily\b/i.test(norm))) {
    const jodi = jodi2Match[1];
    const wantsFamily = /\bfamily\b/i.test(norm);
    const searchSet = new Set(wantsFamily ? getJodiFamilyList(jodi) : [jodi]);

    // If user asked about open pana / close pana for a jodi, scan the Pana chart!
    const scanKey = wantsAnyPana ? (ctx.panaKey || targetChartKey) : targetChartKey;
    const scanGrid = charts?.[scanKey]?.data || [];
    const scanCols = charts?.[scanKey]?.cols || 7;

    const hits = [];
    for (let r = 0; r < scanGrid.length; r++) {
      const row = scanGrid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(scanCols, row.length); c++) {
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

    if (hits.length === 0) {
      return {
        reply: `${scanKey} chart lo "${jodi}"${wantsFamily ? ' family' : ''} ekkada dorakaledu bro.`,
        switchChartKey: scanKey
      };
    }

    const targetPart = wantsOpenPana ? 'openPana' : wantsClosePana ? 'closePana' : 'jodi';
    const annotations = hits.map((h) => ({
      type: 'circle',
      r: h.r,
      c: h.c,
      color: h.val === jodi ? '#ef4444' : '#06b6d4',
      targetPart,
      label: wantsOpenPana ? (h.op || h.val) : wantsClosePana ? (h.cp || h.val) : h.val
    }));

    if (wantsConnect && hits.length >= 2) {
      const tail = hits.slice(-6);
      for (let i = 0; i < tail.length - 1; i++) {
        annotations.push({
          type: 'line',
          from: { r: tail[i].r, c: tail[i].c },
          to: { r: tail[i + 1].r, c: tail[i + 1].c },
          color: '#ef4444'
        });
      }
    }

    const latest = hits.slice(-5).reverse();
    if (wantsAnyPana) {
      const openPanas = latest.map((h) => `${formatCellLoc(h.r, h.c)} → Open: ${h.op || 'N/A'}, Close: ${h.cp || 'N/A'} (${h.val})`);
      const uniqueOpen = Array.from(new Set(hits.map((h) => h.op).filter(Boolean)));
      return {
        reply: `${scanKey} lo ${jodi}${wantsFamily ? ' family' : ''} total ${hits.length} times vachindi bro! ${wantsOpenPana ? 'Open Pana' : 'Pana'} circle chesa.\nOpen Panas (${uniqueOpen.length}): ${uniqueOpen.slice(-8).join(', ') || 'No Pana data'}\nLatest:\n${openPanas.join('\n')}`,
        switchChartKey: scanKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        jumpToRow: hits[hits.length - 1].r
      };
    }

    const summary = latest.map((h) => `${formatCellLoc(h.r, h.c)}: ${h.val}`).join(' | ');
    return {
      reply: `${scanKey} lo ${jodi}${wantsFamily ? ' family' : ''} total ${hits.length} times undi bro! Circle chesa.\nLatest: ${summary}`,
      switchChartKey: scanKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      jumpToRow: hits[hits.length - 1].r
    };
  }

  // 7. RED JODI
  if (/\b(red|red jodi|red pair|erupu|red janta)\b/i.test(norm)) {
    const hits = [];
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(cols, row.length); c++) {
        const val = (row[c]?.val || '').toString().trim();
        if (isRedPair(val)) {
          hits.push({ r, c, val });
        }
      }
    }
    const annotations = hits.map((h) => ({
      type: 'circle',
      r: h.r,
      c: h.c,
      color: '#ef4444',
      targetPart: 'jodi',
      label: h.val
    }));
    const latest = hits.slice(-5).reverse().map((h) => `${formatCellLoc(h.r, h.c)}: ${h.val}`).join(' | ');
    return {
      reply: `${targetChartKey} lo total ${hits.length} Red Jodis unnai bro! Circle chesa.\nLatest: ${latest}`,
      switchChartKey: targetChartKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      jumpToRow: hits.length ? hits[hits.length - 1].r : undefined
    };
  }

  // 8. FALLBACK TO UNIVERSAL RELATIONAL QUERY ENGINE (queryChart)
  // Strip conversational filler words so queryChart parses cleanly
  const cleanedForQuery = norm
    .replace(/\b(bro|yaar|please|pls|chey|chupinchu|pettu|ekkada|ekkadaina|undha|unda|vachinda|circle|mark|ni|lo|ki)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const qRes = queryChart(grid, cleanedForQuery || norm);
  const matches = qRes?.matches || [];

  if (matches.length > 0) {
    const annotations = matches.map((m) => ({
      type: 'circle',
      r: m.r,
      c: m.c,
      color: m.color || '#06b6d4',
      targetPart: 'jodi',
      label: m.val
    }));

    if (wantsConnect && matches.length >= 2) {
      const tail = matches.slice(-6);
      for (let i = 0; i < tail.length - 1; i++) {
        annotations.push({
          type: 'line',
          from: { r: tail[i].r, c: tail[i].c },
          to: { r: tail[i + 1].r, c: tail[i + 1].c },
          color: '#f59e0b'
        });
      }
    }

    const countLabel = matches.some((m) => m.pairId)
      ? `${new Set(matches.map((m) => m.pairId)).size} pattern match(es)`
      : `${matches.length} cell(s)`;
    const sample = matches.slice(-5).reverse().map((m) => `${formatCellLoc(m.r, m.c)}: ${m.val}`).join(' | ');

    return {
      reply: `${targetChartKey} lo "${cleanedForQuery || raw}" ki ${countLabel} dorikai bro! Highlight + circle chesa.\nLatest: ${sample}`,
      switchChartKey: targetChartKey,
      searchQuery: cleanedForQuery || raw,
      botAnnotations: annotations,
      annotationMode: 'replace',
      jumpToRow: matches[matches.length - 1].r
    };
  }

  return {
    reply: `${targetChartKey} lo "${raw}" ki direct match dorakaledu bro. Try: "54 lo open pana circle chey", "twin chupinchu", "03 family", or "148 pana ekkada undi?".`,
    switchChartKey: targetChartKey
  };
};
