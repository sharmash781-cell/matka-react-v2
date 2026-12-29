/**
 * Dedicated Matka Domain Knowledge, Rule Registry & Mathematical Operation Engine
 * Covers:
 * - Complete canonical Matka terminology & rule definitions (Berij, Farak, Cut, SP/DP/TP,
 *   Panna Family, Jodi Family, Red Jodi, Motor, Cycle Patti, Half/Full Sangam, Interval, Cross, One Up/Down)
 * - Deterministic mathematical operations:
 *   getPanaFamily, generateMotorPanas, generateCyclePattis, computeIntervals,
 *   findBetweenCells, compareUpperLower, findRepeatedEntries
 * - User-taught custom rules persisted in localStorage (`jwala_custom_rules_v1`)
 */

const CUSTOM_RULES_KEY = 'jwala_custom_rules_v1';

export const cutDigit = (d) => (d + 5) % 10;
export const matkaRank = (d) => (d === 0 ? 10 : d);

export const normalizeMatkaPana = (raw = '') => {
  const s = String(raw || '').trim();
  if (!/^\d{3}$/.test(s)) return '';
  return s
    .split('')
    .map((ch) => parseInt(ch, 10))
    .sort((a, b) => matkaRank(a) - matkaRank(b))
    .join('');
};

export const classifyPana = (panaStr = '') => {
  const s = String(panaStr || '').trim();
  if (!/^\d{3}$/.test(s)) return null;
  const d1 = parseInt(s[0], 10);
  const d2 = parseInt(s[1], 10);
  const d3 = parseInt(s[2], 10);
  const canonical = normalizeMatkaPana(s);
  const ank = (d1 + d2 + d3) % 10;
  let kind = 'SP';
  let fullName = 'Single Panna (SP)';
  if (d1 === d2 && d2 === d3) {
    kind = 'TP';
    fullName = 'Triple Panna (TP)';
  } else if (d1 === d2 || d2 === d3 || d1 === d3) {
    kind = 'DP';
    fullName = 'Double Panna (DP)';
  }
  return { raw: s, canonical, d1, d2, d3, ank, kind, fullName, uniqueCount: new Set([d1, d2, d3]).size };
};

/**
 * Computes all canonical cut-digit Panna Family members (up to 8 Pannas) for a 3-digit Panna.
 * Example: 120 -> [120, 125, 170, 175, 260, 265, 670, 675]
 */
export const getPanaFamily = (panaStr = '') => {
  const norm = normalizeMatkaPana(panaStr);
  if (!norm) return [];
  const d = [parseInt(norm[0], 10), parseInt(norm[1], 10), parseInt(norm[2], 10)];
  const opts = d.map((x) => [x, cutDigit(x)]);
  const out = new Set();
  for (const a of opts[0]) {
    for (const b of opts[1]) {
      for (const c of opts[2]) {
        out.add(normalizeMatkaPana(`${a}${b}${c}`));
      }
    }
  }
  return Array.from(out).sort();
};

/**
 * Generates Motor Pannas (all unique Single Pannas + optional Double Pannas) from 3-7 input digits.
 */
export const generateMotorPanas = (digitsRaw = '') => {
  const uniqueDigits = Array.from(
    new Set(
      String(digitsRaw)
        .replace(/\D/g, '')
        .split('')
        .map((ch) => parseInt(ch, 10))
    )
  ).sort((a, b) => matkaRank(a) - matkaRank(b));

  if (uniqueDigits.length < 3 || uniqueDigits.length > 7) {
    return { digits: uniqueDigits, sp: [], dp: [] };
  }

  const sp = [];
  for (let i = 0; i < uniqueDigits.length; i++) {
    for (let j = i + 1; j < uniqueDigits.length; j++) {
      for (let k = j + 1; k < uniqueDigits.length; k++) {
        sp.push(`${uniqueDigits[i]}${uniqueDigits[j]}${uniqueDigits[k]}`);
      }
    }
  }

  const dp = [];
  for (let i = 0; i < uniqueDigits.length; i++) {
    for (let j = 0; j < uniqueDigits.length; j++) {
      if (i === j) continue;
      dp.push(normalizeMatkaPana(`${uniqueDigits[i]}${uniqueDigits[i]}${uniqueDigits[j]}`));
    }
  }

  return { digits: uniqueDigits, sp, dp: Array.from(new Set(dp)) };
};

/**
 * Generates Cycle Patti (all 10 canonical Pannas containing a given 2-digit pair, e.g. "12" -> 120, 112, 122, 123..129).
 */
export const generateCyclePattis = (pairStr = '') => {
  const clean = String(pairStr).replace(/\D/g, '');
  if (clean.length !== 2) return [];
  const a = parseInt(clean[0], 10);
  const b = parseInt(clean[1], 10);
  const set = new Set();
  for (let d = 0; d <= 9; d++) {
    set.add(normalizeMatkaPana(`${a}${b}${d}`));
  }
  return Array.from(set).sort();
};

/**
 * Computes exact gap/interval statistics between chronological occurrences of a list of cells.
 */
export const computeIntervals = (cells = [], totalRows = 0, cols = 7) => {
  if (!cells.length) return null;
  const sorted = [...cells].sort((a, b) => a.r * cols + a.c - (b.r * cols + b.c));
  const indices = sorted.map((n) => n.r * cols + n.c);
  const gaps = [];
  for (let i = 1; i < indices.length; i++) {
    gaps.push(indices[i] - indices[i - 1]);
  }
  const latestIdx = Math.max(0, totalRows * cols - 1);
  const daysSinceLast = Math.max(0, latestIdx - indices[indices.length - 1]);
  if (gaps.length === 0) {
    return { count: 1, minGap: null, maxGap: null, avgGap: null, recentGaps: [], daysSinceLast };
  }
  const sum = gaps.reduce((acc, g) => acc + g, 0);
  return {
    count: sorted.length,
    minGap: Math.min(...gaps),
    maxGap: Math.max(...gaps),
    avgGap: Number((sum / gaps.length).toFixed(1)),
    recentGaps: gaps.slice(-6),
    daysSinceLast
  };
};

/**
 * Finds cells strictly BETWEEN two conditions A and B (horizontally within 1..4 cells, or vertically within 1..4 rows).
 */
export const findBetweenEntries = ({ grid, cols, matchA, matchB, getCellInfo, maxSpan = 4 }) => {
  const results = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < cols; c++) {
      const a = getCellInfo(grid, cols, r, c);
      if (!a || !matchA(a)) continue;

      // Horizontal: A at (r, c), B at (r, c + span) where span in 2..maxSpan+1
      for (let span = 2; span <= maxSpan + 1; span++) {
        if (c + span >= cols) break;
        const b = getCellInfo(grid, cols, r, c + span);
        if (b && matchB(b)) {
          const mid = [];
          for (let k = 1; k < span; k++) {
            const m = getCellInfo(grid, cols, r, c + k);
            if (m) mid.push(m);
          }
          if (mid.length > 0) results.push({ axis: 'horizontal', a, mid, b });
          break;
        }
      }

      // Vertical: A at (r, c), B at (r + span, c)
      for (let span = 2; span <= maxSpan + 1; span++) {
        if (r + span >= grid.length) break;
        const b = getCellInfo(grid, cols, r + span, c);
        if (b && matchB(b)) {
          const mid = [];
          for (let k = 1; k < span; k++) {
            const m = getCellInfo(grid, cols, r + k, c);
            if (m) mid.push(m);
          }
          if (mid.length > 0) results.push({ axis: 'vertical', a, mid, b });
          break;
        }
      }
    }
  }
  return results;
};

/**
 * Detects back-to-back repeated Jodis or repeated Panas (horizontal next day OR vertical next week).
 */
export const findRepeatedEntries = ({ grid, cols, getCellInfo, mode = 'jodi' }) => {
  const hits = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < cols; c++) {
      const cur = getCellInfo(grid, cols, r, c);
      if (!cur) continue;

      const checkPair = (nxt, dirTag) => {
        if (!nxt) return;
        if (mode === 'pana') {
          const matchOpen = cur.op && nxt.op && cur.op === nxt.op;
          const matchClose = cur.cp && nxt.cp && cur.cp === nxt.cp;
          const matchCross = (cur.op && nxt.cp && cur.op === nxt.cp) || (cur.cp && nxt.op && cur.cp === nxt.op);
          if (matchOpen || matchClose || matchCross) {
            const matchedPana = matchOpen ? cur.op : matchClose ? cur.cp : cur.op === nxt.cp ? cur.op : cur.cp;
            hits.push({ first: cur, second: { ...nxt, dirTag }, label: matchedPana });
          }
        } else if (cur.val === nxt.val) {
          hits.push({ first: cur, second: { ...nxt, dirTag }, label: cur.val });
        }
      };

      // Horizontal next cell
      if (c + 1 < cols) checkPair(getCellInfo(grid, cols, r, c + 1), 'next');
      // Vertical next week
      if (r + 1 < grid.length) checkPair(getCellInfo(grid, cols, r + 1, c), 'down');
    }
  }
  return hits;
};

/**
 * Structured Matka Domain Rule Registry
 */
export const BUILTIN_MATKA_RULES = [
  {
    id: 'berij',
    name: 'Berij (Plus Total)',
    aliases: /\b(berij|plus\s*total|jodi\s*total)\b/i,
    definition: 'Sum of Open digit and Close digit modulo 10.',
    formula: '(Open + Close) % 10',
    example: 'Jodi 54 -> (5 + 4) % 10 = 9 Berij (Total 9).'
  },
  {
    id: 'farak',
    name: 'Farak (Difference / Diff)',
    aliases: /\b(farak|faruk|difference|diff)\b/i,
    definition: 'Circular forward step from Open digit to Close digit modulo 10.',
    formula: '(Close - Open + 10) % 10',
    example: 'Jodi 54 -> (4 - 5 + 10) % 10 = 9 Farak; Jodi 27 -> (7 - 2) = 5 Farak.'
  },
  {
    id: 'cut',
    name: 'Cut / Opposite Digit',
    aliases: /\b(cut|opposite|oppo)\b/i,
    definition: 'Opposite digit adding 5 modulo 10: 0<->5, 1<->6, 2<->7, 3<->8, 4<->9.',
    formula: '(Digit + 5) % 10',
    example: 'Cut of 1 is 6; Full Cut of Jodi 54 is 09.'
  },
  {
    id: 'sp',
    name: 'Single Panna (SP)',
    aliases: /\b(single\s*pana|sp)\b/i,
    definition: '3-digit Panna where all 3 digits are unique in canonical order (1..9,0). 120 SPs total (12 per Ank).',
    formula: 'd1 != d2 != d3, Ank = (d1+d2+d3) % 10',
    example: '123 (Ank 6), 148 (Ank 3), 250 (Ank 7).'
  },
  {
    id: 'dp',
    name: 'Double Panna (DP)',
    aliases: /\b(double\s*pana|dp)\b/i,
    definition: '3-digit Panna where exactly 2 digits are identical. 90 DPs total (9 per Ank).',
    formula: '2 repeated digits + 1 distinct digit',
    example: '112 (Ank 4), 339 (Ank 5), 500 (Ank 5).'
  },
  {
    id: 'tp',
    name: 'Triple Panna (TP)',
    aliases: /\b(triple\s*pana|tp)\b/i,
    definition: '3-digit Panna where all 3 digits are identical. 10 TPs total (000..999).',
    formula: 'd1 == d2 == d3',
    example: '111 (Ank 3), 555 (Ank 5), 000 (Ank 0).'
  },
  {
    id: 'pana_family',
    name: 'Panna Family (8-Panna Cut Group)',
    aliases: /\b(pana\s*family|panel\s*family|patti\s*family)\b/i,
    definition: 'Up to 8 canonical Pannas formed by replacing any subset of the 3 digits with their Cut (+5 mod 10).',
    formula: 'All combinations of {d1, cut(d1)} x {d2, cut(d2)} x {d3, cut(d3)} sorted in Matka order',
    example: '120 family -> 120, 125, 157, 170, 256, 260, 567, 670.'
  },
  {
    id: 'motor',
    name: 'Motor Patti',
    aliases: /\b(motor|motor\s*patti)\b/i,
    definition: 'Generating every possible Single Panna (and Double Panna) combination from a chosen set of 4-7 digits.',
    formula: 'nC3 unique combinations from chosen digits',
    example: 'Motor 1234 -> 4 SPs: 123, 124, 134, 234.'
  },
  {
    id: 'cycle_patti',
    name: 'Cycle Patti (CP)',
    aliases: /\b(cycle\s*patti|cycle)\b/i,
    definition: 'All 10 canonical Pannas that contain a specific 2-digit pair (e.g. 12 + any 3rd digit 0..9).',
    formula: 'normalize(a, b, d) for d in 0..9',
    example: 'Cycle Patti 12 -> 112, 120, 122, 123, 124, 125, 126, 127, 128, 129.'
  },
  {
    id: 'red_jodi',
    name: 'Red Jodi / Red Bracket',
    aliases: /\b(red\s*jodi|red\s*number|red\s*bracket|red\s*pair)\b/i,
    definition: 'Jodi where Open == Close (Twin: 00, 11..99) OR Open & Close are Cuts (05, 50, 16, 61, 27, 72, 38, 83, 49, 94).',
    formula: 'Open == Close OR (Open + 5) % 10 == Close',
    example: '05, 16, 22, 55, 72, 94 are Red Jodis (20 total out of 100).'
  },
  {
    id: 'half_sangam',
    name: 'Half Sangam',
    aliases: /\b(half\s*sangam)\b/i,
    definition: 'Pairing Open Panna + Close Ank (Type A) OR Open Ank + Close Panna (Type B).',
    formula: '(OpenPana, CloseDigit) or (OpenDigit, ClosePana)',
    example: '148 + Close 7, or Open 3 + 250.'
  },
  {
    id: 'full_sangam',
    name: 'Full Sangam',
    aliases: /\b(full\s*sangam|sangam)\b/i,
    definition: 'Matching BOTH the exact Open Panna and exact Close Panna in a single draw.',
    formula: '(OpenPana, ClosePana)',
    example: '148 - 37 - 250.'
  }
];

export const loadCustomRules = () => {
  try {
    const raw = localStorage.getItem(CUSTOM_RULES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
};

export const saveCustomRule = (name, definition) => {
  const cleanName = (name || '').trim();
  const cleanDef = (definition || '').trim();
  if (!cleanName || !cleanDef) return loadCustomRules();
  const cur = loadCustomRules().filter((r) => r.name.toLowerCase() !== cleanName.toLowerCase());
  cur.push({ name: cleanName, definition: cleanDef, savedAt: new Date().toISOString() });
  try {
    localStorage.setItem(CUSTOM_RULES_KEY, JSON.stringify(cur));
  } catch (_) {}
  return cur;
};

const ARITH_DAY_MAP = {
  mon: 0, monday: 0, mo: 0, somavaram: 0, somvar: 0, sombharam: 0,
  tue: 1, tues: 1, tuesday: 1, tu: 1, mangalavaram: 1, mangalvar: 1, mangal: 1,
  wed: 2, wednesday: 2, we: 2, budhavaram: 2, budhvar: 2, budha: 2, budh: 2,
  thu: 3, thur: 3, thurs: 3, thursday: 3, th: 3, guruvaram: 3, gurvar: 3, guru: 3,
  fri: 4, friday: 4, fr: 4, sukravaram: 4, shukravaram: 4, sukra: 4,
  sat: 5, saturday: 5, sa: 5, sanivaram: 5, shanivaram: 5, sani: 5,
  sun: 6, sunday: 6, su: 6, adivaram: 6, aadivaram: 6, aadi: 6
};

const ARITH_DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ARITH_PROP_LABELS = { open: 'Open', close: 'Close', total: 'Total', diff: 'Diff' };

const getPropVal = (cellInfo, prop) => {
  if (!cellInfo) return null;
  if (prop === 'open') return cellInfo.o;
  if (prop === 'close') return cellInfo.cl;
  if (prop === 'total') return cellInfo.total;
  if (prop === 'diff') return cellInfo.diff;
  return null;
};

/**
 * Parses SVO (English) and SOV (Telugu) 2-cell & 3-cell Matka Arithmetic Equations:
 * - "tuesday open plus friday close becomes 8"
 * - "tuesday open friday close kalipithey 8 ayyindha"
 * - "mon close + thu open = 5 or cut"
 * - "tue open minus fri close = 3"
 * - "tue open + fri close = sat open"
 * - "mon open + fri close = next week mon open"
 */
export const parseArithmeticEquation = (rawText = '') => {
  let s = String(rawText || '').toLowerCase().trim();
  if (!s) return null;

  // Normalize arithmetic typos & Telugu/Hindi/English operators
  s = s
    .replace(/\b(plsu|pluss|plus|add|added|adding|kalipithey|kalipithe|kalipite|kalipi|jod|jodne)\b/g, ' + ')
    .replace(/\b(minsu|minus|sub|subtract|theesthe|teesthe|tisthe)\b/g, ' - ')
    .replace(/\b(becomes|become|becme|equals|equal|ayyindha|ayyinda|ayinda|ayindha|avuthunda|avtunda|avutunda|avudhi|avtundi|osthe|vasthe|vachindha|vachinda|padindha|padinda)\b/g, ' = ')
    .replace(/\b(opne|opn)\b/g, 'open')
    .replace(/\b(clsoe|clse)\b/g, 'close')
    .replace(/\b(berij|mottam|motham|totla|toal)\b/g, 'total')
    .replace(/\b(farak|faruk|difference)\b/g, 'diff')
    .replace(/\s+/g, ' ')
    .trim();

  // Must contain an arithmetic operator (+ or -)
  const hasPlus = s.includes('+');
  const hasMinus = /(?:^|\s)-(?:\s|$)/.test(s);
  if (!hasPlus && !hasMinus) return null;

  const op = hasMinus && !hasPlus ? '-' : '+';

  // Extract all (optional week-offset) + Day + Prop terms in order
  const dayNamesPat = Object.keys(ARITH_DAY_MAP).join('|');
  const termRe = new RegExp(
    `(?:\\b(next\\s*week|kindha\\s*week|kindha|down\\s*week|below|prev\\s*week|previous\\s*week|paina\\s*week|paina|above|up\\s*week)\\s+)?\\b(${dayNamesPat})\\b\\s*(?:lo|ki|ni)?\\s*\\b(open|close|total|diff)\\b`,
    'gi'
  );

  const terms = [];
  let m;
  while ((m = termRe.exec(s)) !== null) {
    const offsetRaw = (m[1] || '').toLowerCase();
    let rowOffset = 0;
    if (/(next|kindha|down|below)/.test(offsetRaw)) rowOffset = 1;
    else if (/(prev|paina|above|up)/.test(offsetRaw)) rowOffset = -1;
    const dayCol = ARITH_DAY_MAP[m[2].toLowerCase()];
    const prop = m[3].toLowerCase();
    terms.push({
      dayCol,
      prop,
      rowOffset,
      start: m.index,
      end: m.index + m[0].length,
      label: `${rowOffset === 1 ? 'NextWk ' : rowOffset === -1 ? 'PrevWk ' : ''}${ARITH_DAY_LABELS[dayCol]} ${ARITH_PROP_LABELS[prop]}`
    });
  }

  if (terms.length < 2) return null;

  const t1 = terms[0];
  const t2 = terms[1];
  const allowCut = /\b(or\s*cut|cut|oppo|opposite)\b/i.test(s);

  // Case 1: 3-cell equation (Term1 +/- Term2 = Term3)
  if (terms.length >= 3) {
    const t3 = terms[2];
    return {
      t1,
      t2,
      op,
      rhs: { kind: 'term', term: t3, allowCut },
      label: `${t1.label} ${op} ${t2.label} = ${t3.label}${allowCut ? ' (or Cut)' : ''}`
    };
  }

  // Case 2: 2-cell equation with target digit (Term1 +/- Term2 = Digit)
  // Look strictly AFTER the end of Term 2 for the target single digit 0..9
  const afterT2 = s.slice(t2.end);
  const digitM = afterT2.match(/(?:=|is|total|digit|\+|\s)\s*(\d)\b/);
  if (digitM) {
    const targetDigit = parseInt(digitM[1], 10);
    return {
      t1,
      t2,
      op,
      rhs: { kind: 'digit', digit: targetDigit, allowCut },
      label: `${t1.label} ${op} ${t2.label} = ${targetDigit}${allowCut ? `/${cutDigit(targetDigit)}` : ''}`
    };
  }

  // Case 3: Open-ended sum query ("tue open + fri close entha?" -> report recent values!)
  if (/\b(entha|em|what|check|show|chudu|\?)\b/i.test(afterT2)) {
    return {
      t1,
      t2,
      op,
      rhs: { kind: 'inspect' },
      label: `${t1.label} ${op} ${t2.label}`
    };
  }

  return null;
};

/**
 * Evaluates a parsed 2-cell or 3-cell arithmetic equation across every week of the chart.
 */
export const evaluateArithmeticEquation = ({ grid, cols, eq, getCellInfo }) => {
  if (!eq || !grid?.length) return [];
  const hits = [];

  for (let r = 0; r < grid.length; r++) {
    const r1 = r + (eq.t1.rowOffset || 0);
    const r2 = r + (eq.t2.rowOffset || 0);
    if (eq.t1.dayCol >= cols || eq.t2.dayCol >= cols) continue;

    const c1 = getCellInfo(grid, cols, r1, eq.t1.dayCol);
    const c2 = getCellInfo(grid, cols, r2, eq.t2.dayCol);
    if (!c1 || !c2) continue;

    const v1 = getPropVal(c1, eq.t1.prop);
    const v2 = getPropVal(c2, eq.t2.prop);
    if (v1 === null || v2 === null) continue;

    const computed = eq.op === '-' ? (v1 - v2 + 10) % 10 : (v1 + v2) % 10;

    if (eq.rhs.kind === 'digit') {
      const ok =
        computed === eq.rhs.digit ||
        (eq.rhs.allowCut && computed === cutDigit(eq.rhs.digit));
      if (ok) {
        hits.push({
          weekRow: r,
          nodes: [c1, c2],
          v1,
          v2,
          computed,
          proof: `${v1}${eq.op}${v2}=${computed}`
        });
      }
    } else if (eq.rhs.kind === 'term') {
      const t3 = eq.rhs.term;
      if (t3.dayCol >= cols) continue;
      const r3 = r + (t3.rowOffset || 0);
      const c3 = getCellInfo(grid, cols, r3, t3.dayCol);
      if (!c3) continue;
      const v3 = getPropVal(c3, t3.prop);
      const ok =
        v3 === computed ||
        (eq.rhs.allowCut && v3 === cutDigit(computed));
      if (ok) {
        hits.push({
          weekRow: r,
          nodes: [c1, c2, c3],
          v1,
          v2,
          v3,
          computed,
          proof: `${v1}${eq.op}${v2}=${computed}${v3 !== computed ? `(cut ${v3})` : ''}`
        });
      }
    } else if (eq.rhs.kind === 'inspect') {
      hits.push({
        weekRow: r,
        nodes: [c1, c2],
        v1,
        v2,
        computed,
        proof: `${v1}${eq.op}${v2}=${computed}`
      });
    }
  }

  return hits;
};

