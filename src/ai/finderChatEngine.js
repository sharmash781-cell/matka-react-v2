/**
 * Smart Find Conversational NLP Engine v4 (Tenglish + English, Stateful Multi-Turn, 0ms Client-Side)
 *
 * Capabilities:
 * - Fuzzy mobile typo & Tenglish/Telugu-in-English normalizer
 * - Telugu + English number words (okati/one .. tommidi/nine)
 * - Unlimited multi-step chain parsing in ONE sentence (e.g. "08 family pakkana 3 total taruvatha 5 open")
 * - True multi-turn conversation memory (`session.recipe` + `session.chains`)
 *   -> "I mean next day ney chudu", "kindha week chudu", "gap 1 pettu", "only Mon", "next day em vachindi?"
 * - Smart near-gap check (auto-checks gap 1..3 when gap 0 has 0 matches!)
 * - Exact cell lookup ("R#52 Wed em vachindi?", "latest em vachindi?", "last week chupinchu")
 * - Hot/Cold/Stats queries ("hot numbers", "top open", "most common jodi", "54 taruvatha ekkuva em vachindi?")
 * - Cross-market scan ("anni charts lo 54 latest eppudu vachindi?")
 * - Reverse/Palti ("54 reverse"), Half/Full Cut ("54 cut"), Family, Open/Close, Total, Diff, Twin, Red, 3-digit Pana
 * - Selective & Full Remove ("53 remove chey", "R#448 remove chey", "mon remove chey", "lines remove chey", "remove chey")
 */
import { queryChart, analyzeCellOrigin } from './queryEngine';
import { isRedPair } from '../context/ChartContext';
import {
  cutDigit,
  classifyPana,
  getPanaFamily,
  generateMotorPanas,
  generateCyclePattis,
  computeIntervals,
  findBetweenEntries,
  findRepeatedEntries,
  BUILTIN_MATKA_RULES,
  loadCustomRules,
  saveCustomRule,
  parseArithmeticEquation,
  evaluateArithmeticEquation
} from './matkaRulesEngine';

export { classifyPana, getPanaFamily };

export const DAY_NAMES = ['Mo', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const TWIN_SET = new Set(['00', '11', '22', '33', '44', '55', '66', '77', '88', '99']);

const DAY_NAME_REGEX_MAP = [
  { col: 0, name: 'Mon', re: /\b(mon|monday|mo|somavaram|somvar|sombharam)\b/i },
  { col: 1, name: 'Tue', re: /\b(tue|tues|tuesday|tu|mangalavaram|mangalvar|mangal)\b/i },
  { col: 2, name: 'Wed', re: /\b(wed|wednesday|we|budhavaram|budhvar|budha|budh)\b/i },
  { col: 3, name: 'Thu', re: /\b(thu|thur|thurs|thursday|th|guruvaram|gurvar|guru)\b/i },
  { col: 4, name: 'Fri', re: /\b(fri|friday|fr|sukravaram|shukravaram|sukra)\b/i },
  { col: 5, name: 'Sat', re: /\b(sat|saturday|sa|sanivaram|shanivaram|sani)\b/i },
  { col: 6, name: 'Sun', re: /\b(sun|sunday|su|adivaram|aadivaram|aadi)\b/i }
];

const STEP_COLORS = ['#06b6d4', '#f59e0b', '#10b981', '#ec4899', '#a855f7'];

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

export const formatCellLoc = (r, c, dates = null) => {
  const base = `R#${r + 1} ${DAY_NAMES[c] || `C${c + 1}`}`;
  const rawDate = Array.isArray(dates) && dates[r] ? String(dates[r]).split('\n')[0].trim() : '';
  return rawDate ? `${base} (${rawDate})` : base;
};

const USER_GLOSSARY_KEY = 'jwala_user_glossary_v1';

export const loadUserGlossary = () => {
  try {
    const raw = localStorage.getItem(USER_GLOSSARY_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (_) {
    return {};
  }
};

export const saveUserGlossaryEntry = (term, meaning) => {
  const k = (term || '').toLowerCase().trim();
  const v = (meaning || '').toLowerCase().trim();
  if (!k || !v) return loadUserGlossary();
  const cur = loadUserGlossary();
  cur[k] = v;
  try {
    localStorage.setItem(USER_GLOSSARY_KEY, JSON.stringify(cur));
  } catch (_) {}
  return cur;
};

/**
 * Rich Multilingual Normalizer (Telugu Unicode + Tenglish + Hindi/Hinglish + English + Mobile Typos + User Glossary)
 */
const normalizeTenglish = (text = '') => {
  let s = (text || '').toLowerCase().trim();

  // Apply user-taught custom glossary entries first (Self-Learning Domain Glossary!)
  const userGloss = loadUserGlossary();
  for (const [term, meaning] of Object.entries(userGloss)) {
    if (!term || !meaning) continue;
    try {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), meaning);
    } catch (_) {}
  }

  // Telugu Unicode digits & common Telugu Matka words -> canonical Tenglish/English
  const teluguDigits = ['౦', '౧', '౨', '౩', '౪', '౫', '౬', '౭', '౮', '౯'];
  teluguDigits.forEach((td, idx) => {
    s = s.replaceAll(td, String(idx));
  });
  const teluguScriptMap = [
    ['కింద', ' kindha '],
    ['క్రింద', ' kindha '],
    ['పైన', ' paina '],
    ['పక్కన', ' pakkana '],
    ['తరువాత', ' taruvatha '],
    ['తర్వాత', ' taruvatha '],
    ['ముందు', ' mundu '],
    ['పానా', ' pana '],
    ['పన్నా', ' pana '],
    ['జోడీ', ' jodi '],
    ['జంట', ' twin '],
    ['అంకె', ' digit '],
    ['ఎన్ని', ' count '],
    ['ఎక్కడ', ' ekkada '],
    ['వచ్చింది', ' vachindi '],
    ['ఏమి', ' em '],
    ['ఏ', ' em '],
    ['మొత్తం', ' total '],
    ['తీసేయ్', ' remove '],
    ['దీని', ' dani '],
    ['ఈ', ' ee ']
  ];
  for (const [te, rep] of teluguScriptMap) {
    if (s.includes(te)) s = s.replaceAll(te, rep);
  }

  // Hindi / Hinglish Matka equivalents -> canonical tokens
  const hindiMap = [
    [/\b(niche|neeche|neche)\b/g, 'kindha'],
    [/\b(upar|oopar)\b/g, 'paina'],
    [/\b(bagal|baju|baaju)\b/g, 'pakkana'],
    [/\b(pehle|pahle)\b/g, 'mundu'],
    [/\b(baad|bad\s*mein|agla|agle)\b/g, 'taruvatha'],
    [/\b(kya\s*aaya|kya\s*aya|kaun\s*aaya)\b/g, 'em vachindi'],
    [/\b(kitni\s*baar|kitne\s*baar|kitna)\b/g, 'count'],
    [/\b(kahan|kaha)\b/g, 'ekkada'],
    [/\b(anke|ankh|ank)\b/g, 'digit'],
    [/\b(paanalo|panalo)\b/g, 'pana lo'],
    [/\b(padithe|padindhi|padindi|paddadi)\b/g, 'unnaya']
  ];
  for (const [re, rep] of hindiMap) {
    s = s.replace(re, rep);
  }

  // Common fast-typing mobile typos -> canonical tokens
  const typoMap = [
    [/\b(cahart|cahrt|chrt)\b/g, 'chart'],
    [/\b(opne|opn|opeen)\b/g, 'open'],
    [/\b(clsoe|clse|cloes|clos)\b/g, 'close'],
    [/\b(fmaily|fami|famly|faml|faimly|kutumbam)\b/g, 'family'],
    [/\b(totla|toal|tottal|totel|mottam|motham|kudika|berij|bereej)\b/g, 'total'],
    [/\b(pakkna|pakana|pakkane|pakkaney|pakkalo|pakka)\b/g, 'pakkana'],
    [/\b(kidha|kindh|kindhey|kindane|kinda|krinda|krindha)\b/g, 'kindha'],
    [/\b(painey|meedha|medha|meeda|uppar|upar)\b/g, 'paina'],
    [/\b(mundhu|mundhey|mundhe|venaka|venuka)\b/g, 'mundu'],
    [/\b(tarvata|tarwata|tharuwatha|tharvata|tharuvatha|taruvata)\b/g, 'taruvatha'],
    [/\b(remvoe|rmove|reomve|remov|teesey|tesey|tisey|theesey|tiseyy|hatao)\b/g, 'remove'],
    [/\b(cricle|cirle|circl|gundu|round)\b/g, 'circle'],
    [/\b(twim|twinn|twinz|janta)\b/g, 'twin'],
    [/\b(panna|patta|paana|penal|panal)\b/g, 'pana'],
    [/\b(ekada|ekkda|ekkadaina|ekadaina)\b/g, 'ekkada'],
    [/\b(unaya|unai|unnai|undha|undhaa|unda|undaa|vachinda|vachindha|ochinda|ochindha|paddada|padinda|paddaya)\b/g, 'unnaya'],
    [/\b(choodu|chudhu|chupiy|chupettu|chupinchu|chupinchey|choopinchu)\b/g, 'chudu'],
    [/\b(palti|falti|ulta|ultha|tirigi|tiragesi|rev)\b/g, 'reverse'],
    [/\b(theeda|teda|diffrence|differnce|farak|faruk)\b/g, 'diff'],
    [/\b(madhyalo|madhya|madhyana|beech\s*mein|bich\s*me)\b/g, 'between'],
    [/\b(adhe|ade|okate|okatey|samanam|malli)\b/g, 'same'],
    [/\b(repet|repated|reapeted)\b/g, 'repeated'],
    [/\b(erupu|redd)\b/g, 'red'],
    [/\b(crss|diag|diagonal|moola)\b/g, 'cross'],
    [/\b(andhulo|dhanlo|danlo|dhantlo|dantlo)\b/g, 'andulo'],
    [/\b(ekuva|ekkuva|more|most|highest|frequent)\b/g, 'most'],
    [/\b(takkuva|takuva|less|least|rare|cold)\b/g, 'least'],
    [/\b(sari|sarlu|times|count|enni)\b/g, 'count'],
    [/\b(anni\s*charts|all\s*charts|anni\s*games|all\s*games|all\s*markets)\b/g, 'all charts']
  ];
  for (const [re, rep] of typoMap) {
    s = s.replace(re, rep);
  }

  // Spoken single-digit words (Telugu + English) when paired with Matka terms
  const wordDigits = [
    ['zero|sunna', '0'],
    ['one|okati|oka', '1'],
    ['two|rendu', '2'],
    ['three|moodu|mudu', '3'],
    ['four|nalugu|naalugu', '4'],
    ['five|aidu|ayidu', '5'],
    ['six|aaru|aru', '6'],
    ['seven|edu|yedu', '7'],
    ['eight|enimidi|yenimidi', '8'],
    ['nine|tommidi|thommidi', '9']
  ];
  for (const [pat, dig] of wordDigits) {
    s = s.replace(new RegExp(`\\b(?:${pat})\\b(?=\\s*(?:total|open|close|diff|gap|up|down|day|week))`, 'g'), dig);
    s = s.replace(new RegExp(`(?<=\\b(?:total|open|close|diff|gap)\\s*)(?:${pat})\\b`, 'g'), dig);
  }

  // Merge spaced 2-digit numbers like "5 4" when followed by Matka terms
  s = s.replace(
    /\b(\d)\s+(\d)\b(?=\s*(?:lo|ki|ni|ko|open|close|pana|jodi|circle|mark|family|cut|reverse|ekkada|unnaya|scan|connect|line|pakkana|kindha|paina|next|remove|chudu))/g,
    '$1$2'
  );

  return s.replace(/\s+/g, ' ').trim();
};

const getCellInfo = (grid, cols, r, c) => {
  if (r < 0 || r >= grid.length || c < 0 || c >= cols) return null;
  const row = grid[r];
  if (!Array.isArray(row) || c >= row.length) return null;
  const cell = row[c];
  const val = (cell?.val || '').toString().trim();
  if (!/^\d{2}$/.test(val)) return null;
  const o = parseInt(val[0], 10);
  const cl = parseInt(val[1], 10);
  return {
    r,
    c,
    val,
    o,
    cl,
    total: (o + cl) % 10,
    diff: (cl - o + 10) % 10,
    op: (cell?.openPana || '').toString().trim(),
    cp: (cell?.closePana || '').toString().trim()
  };
};

const stepChronological = (grid, cols, r, c, delta) => {
  const idx = r * cols + c + delta;
  if (idx < 0) return null;
  const nr = Math.floor(idx / cols);
  const nc = idx % cols;
  if (nr < 0 || nr >= grid.length || nc < 0 || nc >= cols) return null;
  return { r: nr, c: nc };
};

const getNeighborCandidates = (grid, cols, prevCell, rel, gap = 0) => {
  const step = 1 + Math.max(0, gap);
  const out = [];
  const push = (pos, dirTag) => {
    if (!pos) return;
    const info = getCellInfo(grid, cols, pos.r, pos.c);
    if (info) out.push({ ...info, dirTag });
  };

  if (rel === 'next_day') {
    push(stepChronological(grid, cols, prevCell.r, prevCell.c, step), 'next');
  } else if (rel === 'prev_day') {
    push(stepChronological(grid, cols, prevCell.r, prevCell.c, -step), 'prev');
  } else if (rel === 'adjacent') {
    push(stepChronological(grid, cols, prevCell.r, prevCell.c, step), 'next');
    push(stepChronological(grid, cols, prevCell.r, prevCell.c, -step), 'prev');
  } else if (rel === 'below') {
    push({ r: prevCell.r + step, c: prevCell.c }, 'down');
  } else if (rel === 'above') {
    push({ r: prevCell.r - step, c: prevCell.c }, 'up');
  } else if (rel === 'cross') {
    push({ r: prevCell.r + step, c: prevCell.c - 1 }, 'cross-L');
    push({ r: prevCell.r + step, c: prevCell.c + 1 }, 'cross-R');
  } else if (rel === 'same_week') {
    for (let nc = 0; nc < cols; nc++) {
      if (nc !== prevCell.c) push({ r: prevCell.r, c: nc }, nc > prevCell.c ? 'next' : 'prev');
    }
  }
  return out;
};

const REL_LABELS = {
  next_day: 'Next Day →',
  prev_day: 'Prev Day ←',
  adjacent: 'Pakkana (←/→)',
  below: 'Kindha ↓',
  above: 'Paina ↑',
  cross: 'Cross ↘/↙',
  same_week: 'Same Week'
};

export const resolveChartContext = (charts, activeChartKey, rawText = '') => {
  const keys = Object.keys(charts || {});
  const lower = rawText.toLowerCase();

  let targetBase = stripPanaSuffix(activeChartKey || keys[0] || 'SRIDEVI');
  const explicitPanaWanted = /\b(open\s*pana|close\s*pana|pana|panel)\b/i.test(lower);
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

  return { targetBase, jodiKey, panaKey, preferredKey, explicitPanaWanted };
};

const extractDayFilter = (text) => {
  for (const d of DAY_NAME_REGEX_MAP) {
    if (d.re.test(text)) return d;
  }
  return null;
};

const extractGap = (text) => {
  const m =
    text.match(/\b(\d)\s*(?:day|days|week|weeks|cell|cells)?\s*gap\b/i) ||
    text.match(/\bgap\s*(\d)\b/i);
  if (!m) return 0;
  return Math.max(0, Math.min(6, parseInt(m[1], 10)));
};

const extractLimit = (text) => {
  const m = text.match(/\b(?:last|recent|top)\s*(\d{1,2})\b/i);
  return m ? Math.max(1, Math.min(40, parseInt(m[1], 10))) : null;
};

/**
 * Parses a single clause into a structured Cell Condition object.
 */
const parseConditionClause = (clauseRaw = '') => {
  const s = clauseRaw.trim();
  if (!s) return null;

  const dayObj = extractDayFilter(s);
  const dayCol = dayObj ? dayObj.col : null;
  const dayPrefix = dayObj ? `${dayObj.name} ` : '';

  const wantsOpenPana = /\b(open\s*pana|open\s*panel)\b/i.test(s);
  const wantsClosePana = /\b(close\s*pana|close\s*panel)\b/i.test(s);
  const targetPart = wantsOpenPana ? 'openPana' : wantsClosePana ? 'closePana' : 'jodi';

  // 1. 3-digit Panna Family ("120 family", "148 pana family") OR exact 3-digit Panna
  const p3Fam =
    s.match(/\b(\d{3})\s*(?:pana\s*)?family\b/i) ||
    s.match(/\b(?:pana\s*)?family\s*(\d{3})\b/i);
  if (p3Fam && !/\b(?:row|r#?)\s*\d{3}\b/i.test(s)) {
    const famList = getPanaFamily(p3Fam[1]);
    return {
      type: 'panaFamily',
      pana: p3Fam[1],
      set: new Set(famList),
      part: wantsOpenPana ? 'openPana' : wantsClosePana ? 'closePana' : 'any',
      targetPart: wantsClosePana ? 'closePana' : 'openPana',
      dayCol,
      label: `${dayPrefix}${p3Fam[1]} Pana Family`
    };
  }

  const p3 = s.match(/\b(\d{3})\b/);
  if (p3 && !/\b(?:row|r#?)\s*\d{3}\b/i.test(s)) {
    return {
      type: 'pana3',
      pana: p3[1],
      part: wantsOpenPana ? 'openPana' : wantsClosePana ? 'closePana' : 'any',
      targetPart: wantsOpenPana ? 'openPana' : wantsClosePana ? 'closePana' : 'openPana',
      dayCol,
      label: `${dayPrefix}Pana ${p3[1]}`
    };
  }

  // 2. Family ("08 family", "family 08")
  const famM =
    s.match(/\b(\d{2})\s*family\b/i) ||
    s.match(/\bfamily\s*(\d{2})\b/i);
  if (famM) {
    const j = famM[1];
    return {
      type: 'family',
      jodi: j,
      set: new Set(getJodiFamilyList(j)),
      targetPart,
      dayCol,
      label: `${dayPrefix}${j} family`
    };
  }

  // 3. Reverse / Palti ("54 reverse")
  const revM =
    s.match(/\b(\d{2})\s*reverse\b/i) ||
    s.match(/\breverse\s*(\d{2})\b/i);
  if (revM) {
    const j = revM[1];
    const rj = `${j[1]}${j[0]}`;
    return {
      type: 'cut',
      jodi: j,
      set: new Set([j, rj]),
      targetPart,
      dayCol,
      label: `${dayPrefix}${j}/${rj} reverse`
    };
  }

  // 4. Cut / Opposite Jodi ("08 cut", "54 oppo", "54 open cut", "54 close cut")
  const cutM =
    s.match(/\b(\d{2})\s*(?:open\s*cut|close\s*cut|half\s*cut|full\s*cut|cut|oppo|opposite)\b/i) ||
    s.match(/\b(?:cut|oppo|opposite)\s*(\d{2})\b/i);
  if (cutM) {
    const j = cutM[1];
    const o = parseInt(j[0], 10);
    const c = parseInt(j[1], 10);
    const set = new Set([j]);
    if (/\bopen\s*cut\b/i.test(s)) set.add(`${cutDigit(o)}${c}`);
    else if (/\bclose\s*cut\b/i.test(s)) set.add(`${o}${cutDigit(c)}`);
    else if (/\bhalf\s*cut\b/i.test(s)) {
      set.add(`${cutDigit(o)}${c}`);
      set.add(`${o}${cutDigit(c)}`);
    } else {
      set.add(`${cutDigit(o)}${cutDigit(c)}`);
    }
    return {
      type: 'cut',
      jodi: j,
      set,
      targetPart,
      dayCol,
      label: `${dayPrefix}${Array.from(set).join('/')} cut`
    };
  }

  // 5. Total ("3 total", "total 3", "t3")
  const totM =
    s.match(/\b(\d)\s*total\b/i) ||
    s.match(/\btotal\s*(?:is|=)?\s*(\d)\b/i) ||
    s.match(/\bt\s*=?\s*(\d)\b/i);
  if (totM) {
    const d = parseInt(totM[1], 10);
    return { type: 'total', digit: d, targetPart, dayCol, label: `${dayPrefix}${d} total` };
  }

  // 6. Diff / Minus ("3 diff", "diff 3", "minus 3")
  const diffM =
    s.match(/\b(\d)\s*(?:diff|difference|minus)\b/i) ||
    s.match(/\b(?:diff|difference|minus)\s*(?:is|=)?\s*(\d)\b/i);
  if (diffM) {
    const d = parseInt(diffM[1], 10);
    return { type: 'diff', digit: d, targetPart, dayCol, label: `${dayPrefix}${d} diff` };
  }

  // 7. Open digit ("open 5", "5 open")
  if (!wantsOpenPana) {
    const openM =
      s.match(/\bopen\s*(?:digit|ank|number|is|=)?\s*(\d)\b/i) ||
      s.match(/\b(\d)\s*open\b/i);
    if (openM) {
      const d = parseInt(openM[1], 10);
      return { type: 'open', digit: d, targetPart: 'jodi', dayCol, label: `${dayPrefix}open ${d}` };
    }
  }

  // 8. Close digit ("close 4", "4 close")
  if (!wantsClosePana) {
    const closeM =
      s.match(/\bclose\s*(?:digit|ank|number|is|=)?\s*(\d)\b/i) ||
      s.match(/\b(\d)\s*close\b/i);
    if (closeM) {
      const d = parseInt(closeM[1], 10);
      return { type: 'close', digit: d, targetPart: 'jodi', dayCol, label: `${dayPrefix}close ${d}` };
    }
  }

  // 9. Twin / Double
  if (/\b(twin|twins|double|same\s*digits?)\b/i.test(s) && !/\b(open double|close double)\b/i.test(s)) {
    return { type: 'twin', targetPart, dayCol, label: `${dayPrefix}Twin` };
  }

  // 10. Red Jodi
  if (/\b(red|red\s*jodi|red\s*pair)\b/i.test(s)) {
    return { type: 'red', targetPart, dayCol, label: `${dayPrefix}Red Jodi` };
  }

  // 10b. Panna Type Classification filter ("TP pana", "triple pana", "DP pana", "double pana", "SP pana", "single pana")
  if (/\b(triple\s*pana|tp\s*pana|\btp\b)\b/i.test(s)) {
    return {
      type: 'panaType',
      kind: 'TP',
      part: wantsOpenPana ? 'openPana' : wantsClosePana ? 'closePana' : 'any',
      targetPart: wantsClosePana ? 'closePana' : 'openPana',
      dayCol,
      label: `${dayPrefix}Triple Pana (TP)`
    };
  }
  if (/\b(double\s*pana|dp\s*pana|\bdp\b)\b/i.test(s)) {
    return {
      type: 'panaType',
      kind: 'DP',
      part: wantsOpenPana ? 'openPana' : wantsClosePana ? 'closePana' : 'any',
      targetPart: wantsClosePana ? 'closePana' : 'openPana',
      dayCol,
      label: `${dayPrefix}Double Pana (DP)`
    };
  }
  if (/\b(single\s*pana|sp\s*pana|\bsp\b)\b/i.test(s)) {
    return {
      type: 'panaType',
      kind: 'SP',
      part: wantsOpenPana ? 'openPana' : wantsClosePana ? 'closePana' : 'any',
      targetPart: wantsClosePana ? 'closePana' : 'openPana',
      dayCol,
      label: `${dayPrefix}Single Pana (SP)`
    };
  }

  // 11. Relative match to previous step ("same total", "same open", "same close", "same jodi", "same family", "1 up", "1 down", "cut open", "cut total")
  const sameM = s.match(/\bsame\s*(jodi|open|close|total|family|diff)\b/i);
  if (sameM) {
    const prop = sameM[1].toLowerCase();
    return { type: 'rel_step', mode: 'same', prop, targetPart, dayCol, label: `${dayPrefix}same ${prop}` };
  }
  const cutRelM = s.match(/\bcut\s*(jodi|open|close|total)\b/i);
  if (cutRelM) {
    const prop = cutRelM[1].toLowerCase();
    return { type: 'rel_step', mode: 'cut', prop, targetPart, dayCol, label: `${dayPrefix}cut ${prop}` };
  }
  const stepUpDown = s.match(/\b(\d)\s*(up|down)\b/i);
  if (stepUpDown) {
    const delta = parseInt(stepUpDown[1], 10) * (stepUpDown[2].toLowerCase() === 'down' ? -1 : 1);
    const prop = /\bopen\b/i.test(s) ? 'open' : /\bclose\b/i.test(s) ? 'close' : 'total';
    return {
      type: 'rel_step',
      mode: 'delta',
      prop,
      delta,
      targetPart,
      dayCol,
      label: `${dayPrefix}${prop} ${delta > 0 ? `+${delta}` : delta}`
    };
  }

  // 12. Exact 2-digit Jodi ("54", "08", "16", "03")
  const j2 = s.match(/\b(\d{2})\b/);
  if (j2 && !/\b(?:row|r#?)\s*\d{2}\b/i.test(s)) {
    return {
      type: 'jodi',
      jodi: j2[1],
      targetPart,
      dayCol,
      label: `${dayPrefix}${j2[1]}${wantsOpenPana ? ' Open Pana' : wantsClosePana ? ' Close Pana' : ''}`
    };
  }

  // 13. Day-only filter ("only mon", "fri lo")
  if (dayObj && /\b(only|matrame|lo|vi|day)\b/i.test(s)) {
    return { type: 'day_only', dayCol, targetPart: 'jodi', label: `${dayObj.name} only` };
  }

  return null;
};

const matchesCondition = (cell, cond, prevCell = null) => {
  if (!cell || !cond) return false;
  if (cond.dayCol !== null && cond.dayCol !== undefined && cell.c !== cond.dayCol) return false;

  switch (cond.type) {
    case 'family':
    case 'cut':
      return cond.set.has(cell.val);
    case 'jodi':
      return cell.val === cond.jodi;
    case 'total':
      return cell.total === cond.digit;
    case 'diff':
      return cell.diff === cond.digit;
    case 'open':
      return cell.o === cond.digit;
    case 'close':
      return cell.cl === cond.digit;
    case 'twin':
      return TWIN_SET.has(cell.val);
    case 'red':
      return isRedPair(cell.val);
    case 'pana3':
      if (cond.part === 'openPana') return cell.op === cond.pana;
      if (cond.part === 'closePana') return cell.cp === cond.pana;
      return cell.op === cond.pana || cell.cp === cond.pana;
    case 'panaFamily':
      if (cond.part === 'openPana') return cond.set.has(cell.op);
      if (cond.part === 'closePana') return cond.set.has(cell.cp);
      return cond.set.has(cell.op) || cond.set.has(cell.cp);
    case 'panaType': {
      const opType = classifyPana(cell.op)?.kind;
      const cpType = classifyPana(cell.cp)?.kind;
      if (cond.part === 'openPana') return opType === cond.kind;
      if (cond.part === 'closePana') return cpType === cond.kind;
      return opType === cond.kind || cpType === cond.kind;
    }
    case 'day_only':
      return true;
    case 'rel_step': {
      if (!prevCell) return false;
      const getVal = (n, p) => (p === 'open' ? n.o : p === 'close' ? n.cl : p === 'diff' ? n.diff : n.total);
      if (cond.mode === 'same') {
        if (cond.prop === 'jodi') return cell.val === prevCell.val;
        if (cond.prop === 'family') return new Set(getJodiFamilyList(prevCell.val)).has(cell.val);
        return getVal(cell, cond.prop) === getVal(prevCell, cond.prop);
      }
      if (cond.mode === 'cut') {
        if (cond.prop === 'jodi') {
          return cell.val === `${cutDigit(prevCell.o)}${cutDigit(prevCell.cl)}`;
        }
        return getVal(cell, cond.prop) === cutDigit(getVal(prevCell, cond.prop));
      }
      if (cond.mode === 'delta') {
        return getVal(cell, cond.prop) === (getVal(prevCell, cond.prop) + cond.delta + 10) % 10;
      }
      return false;
    }
    default:
      return false;
  }
};

const REL_SPLIT_REGEX = /\b(next\s*day|prev\s*day|previous\s*day|next\s*week|prev\s*week|previous\s*week|same\s*week|pakkana|beside|adjacent|near|taruvatha|after|before|mundu|kindha|below|paina|above|cross)\b/gi;

const detectRelation = (text = '') => {
  if (/\b(next\s*day|next\s*cell|right\s*side|right\s*lo|taruvatha|after|repu|tomorrow|munduki)\b/i.test(text)) {
    return 'next_day';
  }
  if (/\b(prev\s*day|previous\s*day|left\s*side|left\s*lo|mundu|before)\b/i.test(text)) {
    return 'prev_day';
  }
  if (/\b(pakkana|beside|adjacent|near|both\s*sides)\b/i.test(text)) {
    return 'adjacent';
  }
  if (/\b(kindha|below|down\s*week|next\s*week|bottom|under)\b/i.test(text)) {
    return 'below';
  }
  if (/\b(paina|above|up\s*week|prev\s*week|previous\s*week|top)\b/i.test(text)) {
    return 'above';
  }
  if (/\b(cross)\b/i.test(text)) {
    return 'cross';
  }
  if (/\b(same\s*week|ee\s*week)\b/i.test(text)) {
    return 'same_week';
  }
  return null;
};

/**
 * Splits a multi-step sentence into [{ cond }, { rel, cond }, { rel, cond } ...]
 * Handles 2-step, 3-step, and 4-step chains in one natural sentence!
 */
const parseMultiStepSentence = (norm, defaultGap = 0) => {
  const matches = Array.from(norm.matchAll(REL_SPLIT_REGEX));
  if (matches.length === 0) return null;

  const segments = [];
  let cursor = 0;
  for (const m of matches) {
    segments.push({ text: norm.slice(cursor, m.index).trim(), relBefore: segments.length === 0 ? null : null });
    segments.push({ relToken: m[0], relType: detectRelation(m[0]) || 'next_day' });
    cursor = m.index + m[0].length;
  }
  segments.push({ text: norm.slice(cursor).trim() });

  // First text segment = Step 0
  const cond0 = parseConditionClause(segments[0]?.text || '');
  const steps = [];
  if (cond0) steps.push({ cond: cond0 });

  for (let i = 1; i < segments.length; i += 2) {
    const relSeg = segments[i];
    const nextTextSeg = segments[i + 1];
    if (!relSeg?.relType) continue;
    const condN = parseConditionClause(nextTextSeg?.text || '');
    const segGap = extractGap(nextTextSeg?.text || '') || defaultGap;
    steps.push({
      rel: relSeg.relType,
      gap: segGap,
      cond: condN,
      rawAfter: nextTextSeg?.text || ''
    });
  }

  return { hasLeadingCond: Boolean(cond0), steps };
};

const evaluateRecipe = (grid, cols, recipe) => {
  if (!recipe || !recipe.steps || recipe.steps.length === 0) return [];

  const step0 = recipe.steps[0];
  let chains = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < cols; c++) {
      const info = getCellInfo(grid, cols, r, c);
      if (info && matchesCondition(info, step0.cond, null)) {
        chains.push([{ ...info, stepIdx: 0, targetPart: step0.cond.targetPart || 'jodi' }]);
      }
    }
  }

  for (let sIdx = 1; sIdx < recipe.steps.length; sIdx++) {
    const step = recipe.steps[sIdx];
    const nextChains = [];
    for (const ch of chains) {
      const last = ch[ch.length - 1];
      const candidates = getNeighborCandidates(grid, cols, last, step.rel || 'next_day', step.gap || 0);
      for (const cand of candidates) {
        if (matchesCondition(cand, step.cond, last)) {
          nextChains.push([
            ...ch,
            { ...cand, stepIdx: sIdx, dirTag: cand.dirTag, targetPart: step.cond.targetPart || 'jodi' }
          ]);
        }
      }
    }
    chains = nextChains;
  }

  if (recipe.limit) chains = chains.slice(-recipe.limit);
  return chains;
};

const buildVisualsFromChains = (chains, dates = null, { forceConnect = false } = {}) => {
  const annotations = [];
  const seenCircle = new Set();
  const isMultiStep = chains.some((ch) => ch.length > 1);
  const now = Date.now();

  chains.forEach((ch, ci) => {
    ch.forEach((node, ni) => {
      const ck = `${node.r}_${node.c}`;
      if (!seenCircle.has(ck)) {
        seenCircle.add(ck);
        annotations.push({
          id: `bcirc_${now}_${ci}_${ni}`,
          type: 'circle',
          r: node.r,
          c: node.c,
          color: STEP_COLORS[ni % STEP_COLORS.length],
          targetPart: node.targetPart || 'jodi',
          label: node.val
        });
      }
      if (ni > 0) {
        const prev = ch[ni - 1];
        annotations.push({
          id: `bline_${now}_${ci}_${ni}`,
          type: 'line',
          from: { r: prev.r, c: prev.c },
          to: { r: node.r, c: node.c },
          color: STEP_COLORS[ni % STEP_COLORS.length]
        });
      }
    });
  });

  if (!isMultiStep && forceConnect && chains.length >= 2) {
    const tail = chains.slice(-8);
    for (let i = 0; i < tail.length - 1; i++) {
      annotations.push({
        id: `bline_${now}_seq_${i}`,
        type: 'line',
        from: { r: tail[i][0].r, c: tail[i][0].c },
        to: { r: tail[i + 1][0].r, c: tail[i + 1][0].c },
        color: '#ef4444'
      });
    }
  }

  const matches = chains
    .slice(-8)
    .reverse()
    .map((ch) => {
      const first = ch[0];
      const last = ch[ch.length - 1];
      if (ch.length === 1) {
        return {
          r: first.r,
          c: first.c,
          val: first.val,
          label: `${formatCellLoc(first.r, first.c)}: ${first.val}${first.op ? ` (${first.op})` : ''}`
        };
      }
      const arrow = last.dirTag === 'prev' ? '←' : last.dirTag === 'down' ? '↓' : last.dirTag === 'up' ? '↑' : '→';
      return {
        r: last.r,
        c: last.c,
        val: last.val,
        label: `${formatCellLoc(first.r, first.c)} ${ch.map((x) => x.val).join(` ${arrow} `)}`
      };
    });

  const latestTextLines = chains
    .slice(-4)
    .reverse()
    .map((ch) => {
      const first = ch[0];
      const arrow = ch.length > 1 && ch[1].dirTag === 'prev' ? '←' : ch.length > 1 && ch[1].dirTag === 'down' ? '↓' : ch.length > 1 && ch[1].dirTag === 'up' ? '↑' : '→';
      return `${formatCellLoc(first.r, first.c, dates)}: ${ch.map((x) => x.val).join(` ${arrow} `)}`;
    });

  return { annotations, matches, latestTextLines };
};

export const describeRecipe = (recipe) => {
  if (!recipe || !recipe.steps?.length) return '';
  return recipe.steps
    .map((st, idx) =>
      idx === 0
        ? st.cond?.label || ''
        : `${REL_LABELS[st.rel] || st.rel}${st.gap ? ` (+${st.gap} gap)` : ''} ${st.cond?.label || ''}`
    )
    .join(' ');
};

export const scanDrawnCells = ({ cells = [], grid = [], chartKey = '' }) => {
  const valid = [];
  const seen = new Set();
  const cols = grid?.[0]?.length || 7;
  for (const pos of cells) {
    const key = `${pos.r}_${pos.c}`;
    if (seen.has(key)) continue;
    const info = getCellInfo(grid, cols, pos.r, pos.c);
    if (!info) continue;
    seen.add(key);
    valid.push(info);
  }
  valid.sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));

  if (valid.length === 0) {
    return {
      reply: 'Bro, nuvvu draw chesina area lo valid Jodi cells dorakaledu. Pen/Circle tho numbers meeda draw chesi malli "Scan Drawn" nokku!'
    };
  }

  const lines = valid.map(
    (v) =>
      `• ${formatCellLoc(v.r, v.c)} → ${v.val} (T=${v.total}, D=${v.diff}${v.op ? `, OP ${v.op}` : ''}${v.cp ? `, CP ${v.cp}` : ''})`
  );

  const insights = [];
  if (valid.length >= 2) {
    const totals = valid.map((v) => v.total);
    if (new Set(totals).size === 1) insights.push(`Same Total = ${totals[0]}`);
    const opens = valid.map((v) => v.o);
    if (new Set(opens).size === 1) insights.push(`Same Open = ${opens[0]}`);
    const closes = valid.map((v) => v.cl);
    if (new Set(closes).size === 1) insights.push(`Same Close = ${closes[0]}`);
    const fam0 = new Set(getJodiFamilyList(valid[0].val));
    if (valid.every((v) => fam0.has(v.val))) insights.push(`Same Family (${valid[0].val})`);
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
    matches: valid.slice(-8).reverse().map((v) => ({
      r: v.r,
      c: v.c,
      val: v.val,
      label: `${formatCellLoc(v.r, v.c)}: ${v.val}${v.op ? ` (${v.op})` : ''}`
    })),
    jumpToRow: newest.r,
    runOriginAt: { r: newest.r, c: newest.c },
    followUps: ['Next day em vachindi?', 'Open Pana chudu', 'Remove all']
  };
};

/**
 * Main Stateful Conversational NLP Handler v4.
 */
export const processFinderChat = ({
  message,
  charts,
  activeChartKey,
  drawnCells = [],
  session = null
}) => {
  const raw = (message || '').trim();
  if (!raw) {
    return {
      reply: 'Cheppu bro! Em pattern check cheyali? Step-by-step Tenglish or English lo cheppu — nenu gurthu pettukoni continue chesta!'
    };
  }

  const norm = normalizeTenglish(raw);
  const ctx = resolveChartContext(charts, activeChartKey, norm);
  const targetChartKey = ctx.preferredKey;
  const targetChartObj = charts?.[targetChartKey];
  const grid = targetChartObj?.data || [];
  const dates = Array.isArray(targetChartObj?.dates) ? targetChartObj.dates : [];
  const cols = targetChartObj?.cols || 7;
  const hasSession = Boolean(session && Array.isArray(session.chains) && session.chains.length > 0);
  const hasRecipe = Boolean(session && session.recipe?.steps?.length >= 2);
  const gap = extractGap(norm);
  const limit = extractLimit(norm);

  // ------------------------------------------------------------------
  // 1. FRIENDLY GREETINGS & ACKNOWLEDGMENTS
  // ------------------------------------------------------------------
  if (/^(hi|hey|hello|bro|hii|yo|namaste|ela unnav|wassup|ok|okay|nice|super|awesome|thanks|thank you|tq|cool|good|done|avunu|ha|haa|hmm|sari|sare|ok bro|nice bro)$/i.test(norm)) {
    if (/^(ok|okay|nice|super|awesome|thanks|thank you|tq|cool|good|done|avunu|ha|haa|hmm|sari|sare|ok bro|nice bro)$/i.test(norm)) {
      return {
        reply: hasSession
          ? `Super bro! Mana active filter lo ${session.chains.length} match(es) unnai (${describeRecipe(session.recipe)}). Next em cheyali — "next day em vachindi?", "only Mon", or "remove chey"?`
          : 'Super bro! Next em check cheyali cheppu — nenu ready ga unna!',
        followUps: hasSession
          ? ['Next day em vachindi?', 'Only Next Day', 'Open Pana chudu', 'Remove all']
          : ['08 family pakkana 3 total chudu', '16 kindha 03 unnaya', 'Hot numbers enti?']
      };
    }
    return {
      reply: `Hey bro! ${targetChartKey} ready ga undi. Nuvvu Tenglish or English lo natural ga edaina adugu:\n• "08 family pakkana 3 total chudu" → then "I mean next day ney chudu"\n• "16 kindha 03 unnaya" / "16 kindha em vachindi?"\n• "hot numbers enti?" / "53 remove chey"`,
      followUps: ['08 family pakkana 3 total chudu', '16 kindha 03 unnaya', 'Hot numbers enti?']
    };
  }

  // ------------------------------------------------------------------
  // 2. HELP
  // ------------------------------------------------------------------
  if (/^(help|commands|em adagochu|\?)$/i.test(norm) || /\b(em em adagochu|how to use)\b/i.test(norm)) {
    return {
      reply: [
        'Bro, natho normal friend laga Tenglish or English lo edaina adagochu:',
        '• Multi-Step: "08 family pakkana 3 total chudu", "16 kindha 03 unnaya", "08 pakkana 3 total taruvatha 5 open"',
        '• Follow-up: "I mean next day ney chudu", "kindha week chudu", "gap 1 pettu", "next day em vachindi?", "only Mon"',
        '• Stats & Lookup: "hot numbers enti?", "latest em vachindi?", "R#52 Wed enti?", "all charts lo 54 ekkada?"',
        '• Remove: "53 remove chey", "R#448 remove chey", "lines remove chey", or "remove chey" (all)'
      ].join('\n'),
      followUps: ['08 family pakkana 3 total chudu', '16 kindha 03 unnaya', 'Hot numbers enti?']
    };
  }

  // ------------------------------------------------------------------
  // 2a. SELF-LEARNING USER GLOSSARY ("teach: patti = pana", "learn: gundu = circle", "my glossary")
  // ------------------------------------------------------------------
  const teachM = raw.match(/^(?:teach|learn|add\s*word)\s*[:\-]?\s*([a-zA-Z0-9_\u0C00-\u0C7F\u0900-\u097F ]+?)\s*(?:=|means|ante|is|->)\s*([a-zA-Z0-9_ ]+)$/i);
  if (teachM) {
    const term = teachM[1].trim();
    const meaning = teachM[2].trim();
    const updated = saveUserGlossaryEntry(term, meaning);
    return {
      reply: `Saved bro! Ippati nunchi "${term}" ante "${meaning}" ani gurthu pettukunta! (Total custom words: ${Object.keys(updated).length})`,
      followUps: ['My glossary', '08 family pakkana 3 total chudu']
    };
  }
  if (/^(my\s*glossary|glossary|custom\s*words|my\s*words)$/i.test(norm)) {
    const gloss = loadUserGlossary();
    const entries = Object.entries(gloss);
    return {
      reply:
        entries.length > 0
          ? `Nuvvu nerpinchina custom words (${entries.length}):\n${entries.map(([k, v]) => `• "${k}" = "${v}"`).join('\n')}`
          : 'Inka custom words levu bro. Add cheyataniki ila type chey: "teach: patti = pana" or "teach: bajulo = pakkana"!'
    };
  }

  // ------------------------------------------------------------------
  // 2a-2. CUSTOM RULES ENGINE ("add rule: myrule = definition", "list rules")
  // ------------------------------------------------------------------
  const addRuleM = raw.match(/^(?:add\s*rule|save\s*rule)\s*[:\-]?\s*([a-zA-Z0-9_ ]+?)\s*(?:=|means|is|:)\s*(.+)$/i);
  if (addRuleM) {
    const saved = saveCustomRule(addRuleM[1], addRuleM[2]);
    return {
      reply: `Rule saved bro! "${addRuleM[1].trim()}" = "${addRuleM[2].trim()}" (Total custom rules: ${saved.length}). Anytime "list rules" ante chupista!`,
      followUps: ['List rules', 'What is berij?', 'What is farak?']
    };
  }
  if (/^(list\s*rules|rules|all\s*rules|my\s*rules)$/i.test(norm)) {
    const custom = loadCustomRules();
    const lines = [
      `Built-in Matka Rules (${BUILTIN_MATKA_RULES.length}): ${BUILTIN_MATKA_RULES.map((r) => r.name).join(', ')}`,
      custom.length
        ? `User Rules (${custom.length}):\n${custom.map((r) => `• ${r.name}: ${r.definition}`).join('\n')}`
        : 'Custom Rules: None yet. Add one with: "add rule: myrule = description"'
    ];
    return { reply: lines.join('\n'), followUps: ['What is farak?', 'Motor 1234', 'Cycle patti 12'] };
  }

  // ------------------------------------------------------------------
  // 2a-3. MOTOR PATTI & CYCLE PATTI GENERATORS ("motor 1234", "cycle patti 12")
  // ------------------------------------------------------------------
  const motorM = raw.match(/\bmotor\s*(?:patti|pana)?\s*[:\-]?\s*([\d,\s-]{3,15})\b/i);
  if (motorM) {
    const res = generateMotorPanas(motorM[1]);
    if (res.digits.length < 3) {
      return { reply: 'Bro, Motor Patti ki 3 to 7 unique digits ivvu (e.g. "motor 1234" or "motor 12345")!' };
    }
    return {
      reply: [
        `Motor Patti for digits [${res.digits.join(', ')}]:`,
        `• Single Panas (${res.sp.length}): ${res.sp.join(', ')}`,
        `• Double Panas (${res.dp.length}): ${res.dp.slice(0, 16).join(', ')}${res.dp.length > 16 ? '...' : ''}`
      ].join('\n'),
      followUps: ['Cycle patti 12', '120 pana family chudu', 'TP pana chudu']
    };
  }

  const cycleM = raw.match(/\bcycle\s*(?:patti|pana)?\s*[:\-]?\s*(\d{2})\b/i);
  if (cycleM) {
    const list = generateCyclePattis(cycleM[1]);
    const panaKey = ctx.panaKey || targetChartKey;
    const pGrid = charts?.[panaKey]?.data || [];
    const pSet = new Set(list);
    let hits = 0;
    for (const row of pGrid) {
      if (!Array.isArray(row)) continue;
      for (const cell of row) {
        if (pSet.has((cell?.openPana || '').trim()) || pSet.has((cell?.closePana || '').trim())) hits++;
      }
    }
    return {
      reply: [
        `Cycle Patti for pair ${cycleM[1]} (10 Canonical Pannas):`,
        `• ${list.join(', ')}`,
        `• Historical hits in ${panaKey}: ${hits} cell(s)`
      ].join('\n'),
      followUps: ['Motor 1234', 'What is cycle patti?']
    };
  }

  // ------------------------------------------------------------------
  // 2a-3b. 2-CELL & 3-CELL ARITHMETIC EQUATIONS
  //        e.g. "tuesday open plus friday close becomes 8",
  //             "tuesday open friday close kalipithey 8 ayyindha",
  //             "mon open + tue close = wed open", "tue open minus fri close = 3"
  // ------------------------------------------------------------------
  const arithEq = parseArithmeticEquation(raw) || parseArithmeticEquation(norm);
  if (arithEq) {
    const hits = evaluateArithmeticEquation({ grid, cols, eq: arithEq, getCellInfo });
    const limitedHits = limit ? hits.slice(-limit) : hits;

    if (limitedHits.length === 0) {
      return {
        reply: `${targetChartKey} lo "${arithEq.label}" ekkada match kaledu bro (0 weeks).${!arithEq.rhs.allowCut && arithEq.rhs.kind !== 'inspect' ? ' Cut kuda include cheyali ante "or cut" add chesi adugu!' : ''}`,
        switchChartKey: targetChartKey,
        botAnnotations: [],
        annotationMode: 'replace',
        followUps: [`${raw} or cut`, 'Remove all']
      };
    }

    if (arithEq.rhs.kind === 'inspect') {
      const recent = limitedHits.slice(-6).reverse();
      const freq = {};
      limitedHits.forEach((h) => { freq[h.computed] = (freq[h.computed] || 0) + 1; });
      const topSums = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} (${v}x)`).join(', ');
      const chains = recent.map((h) => h.nodes.map((n, idx) => ({ ...n, stepIdx: idx, dirTag: 'next', targetPart: 'jodi' })));
      const { annotations, matches } = buildVisualsFromChains(chains, dates);
      const recentLines = recent.map((h) => `• R#${h.weekRow + 1}: ${h.nodes.map((n) => `${DAY_NAMES[n.c]} ${n.val}`).join(` ${arithEq.op} `)} -> ${h.proof}`);
      return {
        reply: [
          `${targetChartKey} lo "${arithEq.label}" (${limitedHits.length} weeks analyzed):`,
          `• Most Frequent Results: ${topSums}`,
          ...recentLines
        ].join('\n'),
        switchChartKey: targetChartKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: recent[0].weekRow,
        nextSession: { chartKey: targetChartKey, recipe: { steps: [{ cond: { type: 'day_only', label: arithEq.label } }] }, chains },
        followUps: [`${arithEq.label} = 8`, 'Remove all']
      };
    }

    const chains = limitedHits.map((h) =>
      h.nodes.map((n, idx) => ({ ...n, stepIdx: idx, dirTag: 'next', targetPart: 'jodi' }))
    );
    const { annotations, matches } = buildVisualsFromChains(chains, dates);
    const proofLines = limitedHits
      .slice(-5)
      .reverse()
      .map((h) => {
        const dtStr = dates[h.weekRow] ? ` (${String(dates[h.weekRow]).split('\n')[0].trim()})` : '';
        return `• R#${h.weekRow + 1}${dtStr}: ${h.nodes.map((n) => `${DAY_NAMES[n.c]} ${n.val}`).join(` ${arithEq.op} `)} [${h.proof}]`;
      });

    return {
      reply: [
        `${targetChartKey} lo "${arithEq.label}" -> total ${limitedHits.length} week(s) lo pass ayyindi bro! Circle + line connect chesa:`,
        ...proofLines
      ].join('\n'),
      switchChartKey: targetChartKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches,
      jumpToRow: limitedHits[limitedHits.length - 1].weekRow,
      nextSession: {
        chartKey: targetChartKey,
        recipe: { steps: [{ cond: { type: 'day_only', label: arithEq.label } }] },
        chains
      },
      followUps: ['Next day em vachindi?', 'Check one down', 'Interval enti?', 'Remove all']
    };
  }

  // ------------------------------------------------------------------
  // 2a-4. BETWEEN TWO ENTRIES ("between 08 and 54", "08 ki 54 madhyalo em undi?", "what appeared between 16 and 03")
  // ------------------------------------------------------------------
  const betweenM =
    norm.match(/\bbetween\s+([a-z0-9 ]+?)\s+(?:and|to|&)\s+([a-z0-9 ]+?)(?:\s*(?:chudu|em|undi|unnai|unnaya|\?|$))/i) ||
    norm.match(/^([a-z0-9 ]+?)\s+(?:ki|and|to)\s+([a-z0-9 ]+?)\s+between\b/i);
  if (betweenM) {
    const condA = parseConditionClause(betweenM[1]);
    const condB = parseConditionClause(betweenM[2]);
    if (condA && condB) {
      const found = findBetweenEntries({
        grid,
        cols,
        getCellInfo,
        matchA: (n) => matchesCondition(n, condA),
        matchB: (n) => matchesCondition(n, condB),
        maxSpan: 4
      });
      if (found.length === 0) {
        return {
          reply: `${targetChartKey} lo "${condA.label}" and "${condB.label}" madhyalo (within 4 cells horizontal/vertical) direct matches dorakaledu bro.`,
          switchChartKey: targetChartKey
        };
      }
      const chains = found.map((f) => [
        { ...f.a, stepIdx: 0, targetPart: 'jodi' },
        ...f.mid.map((m) => ({ ...m, stepIdx: 1, dirTag: f.axis === 'vertical' ? 'down' : 'next', targetPart: 'jodi' })),
        { ...f.b, stepIdx: 2, dirTag: f.axis === 'vertical' ? 'down' : 'next', targetPart: 'jodi' }
      ]);
      const { annotations, matches, latestTextLines } = buildVisualsFromChains(chains, dates);
      const midVals = found.slice(-6).reverse().map((f) => `${formatCellLoc(f.a.r, f.a.c, dates)}: [${f.a.val}] -> (${f.mid.map((m) => m.val).join(', ')}) -> [${f.b.val}]`);
      return {
        reply: [
          `${targetChartKey} lo "${condA.label}" & "${condB.label}" madhyalo ${found.length} occurrence(s) dorikai bro! Circle + connect chesa:`,
          ...midVals.slice(0, 4)
        ].join('\n'),
        switchChartKey: targetChartKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: found[found.length - 1].a.r,
        nextSession: { chartKey: targetChartKey, recipe: { steps: [{ cond: { type: 'day_only', label: `Between ${condA.label} & ${condB.label}` } }] }, chains },
        followUps: ['Remove all', 'Compare upper and lower']
      };
    }
  }

  // ------------------------------------------------------------------
  // 2a-5. INTERVAL / GAP HISTORY ("check interval", "54 interval", "interval enti?")
  // ------------------------------------------------------------------
  if (/\b(interval|intervals|gap\s*history|how\s*often)\b/i.test(norm)) {
    const cond = parseConditionClause(norm.replace(/\b(interval|intervals|check|the|gap\s*history|enti|how\s*often)\b/gi, ' '));
    let targetCells = [];
    let label = '';
    if (cond) {
      const scanKey = ctx.explicitPanaWanted || cond.type === 'pana3' || cond.type === 'panaFamily' ? (ctx.panaKey || targetChartKey) : targetChartKey;
      const g = charts?.[scanKey]?.data || grid;
      const cc = charts?.[scanKey]?.cols || cols;
      const chs = evaluateRecipe(g, cc, { steps: [{ cond }] });
      targetCells = chs.map((ch) => ch[0]);
      label = `${scanKey} "${cond.label}"`;
    } else if (hasSession) {
      targetCells = session.chains.map((ch) => ch[ch.length - 1]);
      label = `${session.chartKey} "${describeRecipe(session.recipe)}"`;
    }
    if (targetCells.length > 0) {
      const stats = computeIntervals(targetCells, grid.length, cols);
      return {
        reply: [
          `Interval Analysis for ${label} (${stats.count} occurrences):`,
          stats.count >= 2
            ? `• Min Gap: ${stats.minGap} days | Max Gap: ${stats.maxGap} days | Avg Interval: ${stats.avgGap} days`
            : '• Only 1 occurrence found (need >=2 for interval average).',
          ...(stats.recentGaps.length ? [`• Recent Gaps (days): ${stats.recentGaps.join(', ')}`] : []),
          `• Days since last appearance: ${stats.daysSinceLast} trading day(s)`
        ].join('\n'),
        nextSession: session,
        followUps: ['Next day em vachindi?', 'Compare upper and lower', 'Remove all']
      };
    }
  }

  // ------------------------------------------------------------------
  // 2a-6. COMPARE UPPER AND LOWER ENTRIES ("compare upper and lower", "paina kindha compare chey")
  // ------------------------------------------------------------------
  if (/\b(compare\s*(?:upper|above|paina)|upper\s*and\s*lower|paina\s*kindha\s*compare)\b/i.test(norm)) {
    let refNode = null;
    const g = (hasSession ? charts?.[session.chartKey]?.data : grid) || grid;
    const dts = (hasSession ? charts?.[session.chartKey]?.dates : dates) || dates;
    const cc = (hasSession ? charts?.[session.chartKey]?.cols : cols) || cols;

    if (hasSession) {
      const lastChain = session.chains[session.chains.length - 1];
      refNode = lastChain[lastChain.length - 1];
    } else {
      for (let r = g.length - 2; r >= 1 && !refNode; r--) {
        for (let c = cc - 1; c >= 0; c--) {
          const cand = getCellInfo(g, cc, r, c);
          if (cand) { refNode = cand; break; }
        }
      }
    }
    if (refNode) {
      const up = getCellInfo(g, cc, refNode.r - 1, refNode.c);
      const down = getCellInfo(g, cc, refNode.r + 1, refNode.c);
      const chain = [up, refNode, down].filter(Boolean).map((n, idx) => ({ ...n, stepIdx: idx, dirTag: 'down', targetPart: 'jodi' }));
      const { annotations, matches } = buildVisualsFromChains([chain], dts);
      const shared = [];
      if (up && down) {
        if (up.total === down.total) shared.push(`Same Berij/Total (${up.total})`);
        if (up.diff === down.diff) shared.push(`Same Farak/Diff (${up.diff})`);
        if (up.o === down.o) shared.push(`Same Open (${up.o})`);
        if (up.cl === down.cl) shared.push(`Same Close (${up.cl})`);
        if (cutDigit(up.o) === down.o) shared.push(`Cut Open (${up.o}<->${down.o})`);
      }
      return {
        reply: [
          `Upper vs Lower Comparison around ${formatCellLoc(refNode.r, refNode.c, dts)} (${refNode.val}):`,
          `• Upper (R#${refNode.r}): ${up ? `${up.val} (Berij ${up.total}, Farak ${up.diff}${up.op ? `, OP ${up.op}` : ''})` : 'N/A'}`,
          `• Center (R#${refNode.r + 1}): ${refNode.val} (Berij ${refNode.total}, Farak ${refNode.diff}${refNode.op ? `, OP ${refNode.op}` : ''})`,
          `• Lower (R#${refNode.r + 2}): ${down ? `${down.val} (Berij ${down.total}, Farak ${down.diff}${down.op ? `, OP ${down.op}` : ''})` : 'N/A'}`,
          ...(shared.length ? [`• Shared Link: ${shared.join(' | ')}`] : [])
        ].join('\n'),
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: refNode.r,
        followUps: ['Check one up', 'Check one down', 'Remove all']
      };
    }
  }

  // ------------------------------------------------------------------
  // 2a-7. REPEATED FIGURE / REPEATED PANNA DETECTION ("repeated pana", "repeat jodi", "repeated figure")
  // ------------------------------------------------------------------
  if (
    /\b(repeat|repeated|consecutive|back\s*to\s*back)\s*(?:pana|jodi|figure|number|entry|entries)\b/i.test(norm) ||
    /\b(?:pana|jodi|figure)\s*(?:repeat|repeated)\b/i.test(norm)
  ) {
    const isPanaRep = /\bpana\b/i.test(norm);
    const scanKey = isPanaRep ? (ctx.panaKey || targetChartKey) : targetChartKey;
    const sObj = charts?.[scanKey];
    const sGrid = sObj?.data || grid;
    const sDates = Array.isArray(sObj?.dates) ? sObj.dates : dates;
    const sCols = sObj?.cols || cols;
    const reps = findRepeatedEntries({ grid: sGrid, cols: sCols, getCellInfo, mode: isPanaRep ? 'pana' : 'jodi' });
    if (reps.length === 0) {
      return { reply: `${scanKey} lo consecutive repeated ${isPanaRep ? 'Panas' : 'Jodis'} dorakaledu bro.`, switchChartKey: scanKey };
    }
    const chains = reps.map((x) => [
      { ...x.first, stepIdx: 0, targetPart: isPanaRep ? 'openPana' : 'jodi' },
      { ...x.second, stepIdx: 1, targetPart: isPanaRep ? 'openPana' : 'jodi' }
    ]);
    const { annotations, matches, latestTextLines } = buildVisualsFromChains(chains, sDates);
    return {
      reply: [
        `${scanKey} lo consecutive repeated ${isPanaRep ? 'Panas' : 'Jodis'} total ${reps.length} pair(s) unnai bro! Circle + connect chesa:`,
        `Latest: ${latestTextLines.join(' | ')}`
      ].join('\n'),
      switchChartKey: scanKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches,
      jumpToRow: reps[reps.length - 1].second.r,
      nextSession: { chartKey: scanKey, recipe: { steps: [{ cond: { type: 'day_only', label: `Repeated ${isPanaRep ? 'Pana' : 'Jodi'}` } }] }, chains },
      followUps: ['Interval enti?', 'Next day em vachindi?', 'Remove all']
    };
  }

  // ------------------------------------------------------------------
  // 2a-8. CHECK ONE UP / ONE DOWN / GO N STEPS UP OR DOWN ("check one up", "go 2 steps down")
  // ------------------------------------------------------------------
  const stepShiftM = norm.match(/\b(?:check|go|move|shift|look)?\s*(\d)\s*(?:step|steps|row|rows|week|weeks)?\s*(up|down|above|below|paina|kindha)\b/i);
  if (stepShiftM && hasSession && !/\b(total|open|close|diff)\b/i.test(norm)) {
    const stepsN = Math.max(1, Math.min(10, parseInt(stepShiftM[1], 10)));
    const isUp = /\b(up|above|paina)\b/i.test(stepShiftM[2]);
    const rel = isUp ? 'above' : 'below';
    const shiftGap = stepsN - 1;
    const sObj = charts?.[session.chartKey];
    const sGrid = sObj?.data || grid;
    const sDates = Array.isArray(sObj?.dates) ? sObj.dates : dates;
    const sCols = sObj?.cols || cols;
    const shifted = [];
    const openC = {}, closeC = {}, totC = {};
    for (const ch of session.chains) {
      const last = ch[ch.length - 1];
      const cands = getNeighborCandidates(sGrid, sCols, last, rel, shiftGap);
      if (cands.length > 0) {
        shifted.push([...ch, { ...cands[0], stepIdx: ch.length, dirTag: cands[0].dirTag, targetPart: 'jodi' }]);
        openC[cands[0].o] = (openC[cands[0].o] || 0) + 1;
        closeC[cands[0].cl] = (closeC[cands[0].cl] || 0) + 1;
        totC[cands[0].total] = (totC[cands[0].total] || 0) + 1;
      }
    }
    if (shifted.length > 0) {
      const topK = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} (${v}x)`).join(', ');
      const { annotations, matches, latestTextLines } = buildVisualsFromChains(shifted, sDates);
      return {
        reply: [
          `Checked ${stepsN} step(s) ${isUp ? 'UP (Paina ↑)' : 'DOWN (Kindha ↓)'} from active matches (${shifted.length} found):`,
          `• Top Open: ${topK(openC)} | Top Close: ${topK(closeC)} | Top Berij: ${topK(totC)}`,
          `• Latest: ${latestTextLines.join(' | ')}`
        ].join('\n'),
        switchChartKey: session.chartKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: shifted[shifted.length - 1][shifted[shifted.length - 1].length - 1].r,
        nextSession: { ...session, chains: shifted },
        followUps: ['Compare upper and lower', 'Interval enti?', 'Remove all']
      };
    }
  }

  // ------------------------------------------------------------------
  // 2b. MATKA DOMAIN KNOWLEDGE, NUMBER STRUCTURE EXPLAINER & PRONOUN FOLLOW-UPS
  //     e.g. "explain 123" -> "what is its second digit?", "explain 54", "DP ante enti?", "what is triple pana?"
  // ------------------------------------------------------------------
  const lastEntity = session?.lastExplained || null;
  if (
    lastEntity &&
    /\b(its|dani|dhani|daani|first\s*digit|second\s*digit|third\s*digit|middle\s*digit|last\s*digit|1st\s*digit|2nd\s*digit|3rd\s*digit|ank|sum|classification|type|family|cut|reverse)\b/i.test(norm) &&
    !/\b\d{2,3}\b/.test(norm) &&
    !hasSession
  ) {
    if (lastEntity.kind === 'pana3') {
      const p = lastEntity.info;
      if (/\b(first|1st)\b/i.test(norm)) return { reply: `${p.raw} lo 1st digit = ${p.d1} bro!`, nextSession: session };
      if (/\b(second|2nd|middle)\b/i.test(norm)) return { reply: `${p.raw} lo 2nd (middle) digit = ${p.d2} bro!`, nextSession: session };
      if (/\b(third|3rd|last)\b/i.test(norm)) return { reply: `${p.raw} lo 3rd (last) digit = ${p.d3} bro!`, nextSession: session };
      if (/\b(ank|sum|total)\b/i.test(norm)) return { reply: `${p.raw} Ank = (${p.d1}+${p.d2}+${p.d3}) % 10 = ${p.ank} bro!`, nextSession: session };
      if (/\b(type|class|sp|dp|tp)\b/i.test(norm)) return { reply: `${p.raw} is a ${p.fullName} (canonical order: ${p.canonical}) bro!`, nextSession: session };
    } else if (lastEntity.kind === 'jodi') {
      const j = lastEntity.jodi;
      const o = parseInt(j[0], 10);
      const cl = parseInt(j[1], 10);
      if (/\b(first|1st|open)\b/i.test(norm)) return { reply: `Jodi ${j} lo Open (1st) digit = ${o} bro!`, nextSession: session };
      if (/\b(second|2nd|close|last)\b/i.test(norm)) return { reply: `Jodi ${j} lo Close (2nd) digit = ${cl} bro!`, nextSession: session };
      if (/\bfamily\b/i.test(norm)) return { reply: `Jodi ${j} Family (8): ${getJodiFamilyList(j).join(', ')}`, nextSession: session };
      if (/\bcut\b/i.test(norm)) return { reply: `Jodi ${j} Full Cut = ${cutDigit(o)}${cutDigit(cl)}, Open Cut = ${cutDigit(o)}${cl}, Close Cut = ${o}${cutDigit(cl)}`, nextSession: session };
      if (/\breverse\b/i.test(norm)) return { reply: `Jodi ${j} Reverse (Palti) = ${cl}${o} bro!`, nextSession: session };
    }
  }

  // "explain 123", "123 structure", "classify 339", "explain 54", "54 details"
  const explainM = norm.match(/\b(?:explain|classify|structure|details|about|meaning|breakdown)\s*(?:of\s*)?(\d{2,3})\b/i) ||
    norm.match(/\b(\d{2,3})\s*(?:explain|structure|ante\s*enti|enti|details|classify)\b/i);
  if (explainM) {
    const numStr = explainM[1];
    if (numStr.length === 3) {
      const info = classifyPana(numStr);
      const panaKey = ctx.panaKey || targetChartKey;
      const pGrid = charts?.[panaKey]?.data || [];
      let opCnt = 0, cpCnt = 0;
      for (const row of pGrid) {
        if (!Array.isArray(row)) continue;
        for (const c of row) {
          if ((c?.openPana || '').trim() === info.canonical) opCnt++;
          if ((c?.closePana || '').trim() === info.canonical) cpCnt++;
        }
      }
      return {
        reply: [
          `Panna ${info.raw} Breakdown:`,
          `• Digits: 1st=${info.d1}, 2nd=${info.d2}, 3rd=${info.d3} (${info.uniqueCount} unique digits)`,
          `• Type: ${info.fullName} | Canonical Order: ${info.canonical}`,
          `• Ank (Sum mod 10): (${info.d1}+${info.d2}+${info.d3}) % 10 = ${info.ank}`,
          `• History in ${panaKey}: Open ${opCnt}x, Close ${cpCnt}x`,
          `Follow-up: "what is its second digit?" or "${info.canonical} pana ekkada vachindi?"`
        ].join('\n'),
        nextSession: { chartKey: panaKey, chains: [], recipe: null, lastExplained: { kind: 'pana3', info } },
        followUps: ['What is its second digit?', `${info.canonical} pana ekkada vachindi?`, 'TP pana chudu']
      };
    }
    if (numStr.length === 2) {
      const o = parseInt(numStr[0], 10);
      const cl = parseInt(numStr[1], 10);
      const tot = (o + cl) % 10;
      const diff = (cl - o + 10) % 10;
      const fam = getJodiFamilyList(numStr);
      return {
        reply: [
          `Jodi ${numStr} Breakdown:`,
          `• Open Ank = ${o} | Close Ank = ${cl} | ${isRedPair(numStr) ? 'Red Jodi' : 'Normal Jodi'}${TWIN_SET.has(numStr) ? ' (Twin)' : ''}`,
          `• Plus Total = ${tot} | Diff = ${diff} | Reverse = ${cl}${o} | Cut = ${cutDigit(o)}${cutDigit(cl)}`,
          `• Full Family (${fam.length}): ${fam.join(', ')}`
        ].join('\n'),
        nextSession: { chartKey: targetChartKey, chains: [], recipe: null, lastExplained: { kind: 'jodi', jodi: numStr } },
        followUps: [`${numStr} family chudu`, `${numStr} lo open pana circle chey`, 'What is its cut?']
      };
    }
  }

  // Terminology & Structured Rule Q&A ("what is berij?", "farak ante enti?", "what is motor?", "DP ante enti?")
  if (/\b(what\s*is|ante\s*enti|meaning\s*of|define|explain)\b/i.test(norm) && !/\b\d{2,3}\b/.test(norm)) {
    const customRules = loadCustomRules();
    for (const cr of customRules) {
      if (norm.includes(cr.name.toLowerCase())) {
        return { reply: `Custom Rule "${cr.name}": ${cr.definition}`, followUps: ['List rules'] };
      }
    }
    for (const rule of BUILTIN_MATKA_RULES) {
      if (rule.aliases.test(raw) || rule.aliases.test(norm)) {
        return {
          reply: [
            `${rule.name}:`,
            `• Definition: ${rule.definition}`,
            `• Formula: ${rule.formula}`,
            `• Example: ${rule.example}`,
            `(Educational chart reference only — historical data cannot guarantee future random outcomes.)`
          ].join('\n'),
          followUps: ['Explain 123', 'Motor 1234', 'Cycle patti 12', 'List rules']
        };
      }
    }
  }

  // ------------------------------------------------------------------
  // 3. UNDO / REDO
  // ------------------------------------------------------------------
  if (/^(undo|venakki|back)\b/i.test(norm) || /\b(undo chey)\b/i.test(norm)) {
    return { reply: 'Last step undo chesa bro!', annotationMode: 'undo' };
  }
  if (/^(redo)\b/i.test(norm)) {
    return { reply: 'Redo chesa bro!', annotationMode: 'redo' };
  }

  // ------------------------------------------------------------------
  // 3b. CONTEXTUAL STYLE / COLOR CHANGE ("make it blue", "green color pettu", "change its colour to red")
  // ------------------------------------------------------------------
  const COLOR_MAP = {
    red: '#ef4444',
    blue: '#3b82f6',
    cyan: '#06b6d4',
    green: '#10b981',
    yellow: '#eab308',
    amber: '#f59e0b',
    orange: '#f97316',
    pink: '#ec4899',
    purple: '#a855f7',
    white: '#ffffff',
    black: '#0f172a'
  };
  const colorWordM = norm.match(/\b(red|blue|cyan|green|yellow|amber|orange|pink|purple|white|black)\b/i);
  if (
    colorWordM &&
    /\b(color|colour|make it|change|pettu|marchu|convert|turn|paint)\b/i.test(norm) &&
    !/\b(red\s*jodi|red\s*pair)\b/i.test(norm)
  ) {
    const cName = colorWordM[1].toLowerCase();
    const hex = COLOR_MAP[cName];
    return {
      reply: `Done bro! Current circles & lines color ni ${cName.toUpperCase()} ki change chesa!`,
      annotationMode: 'recolor',
      recolorHex: hex,
      followUps: ['Next day em vachindi?', 'Remove all']
    };
  }

  // ------------------------------------------------------------------
  // 4. SMART SELECTIVE & FULL REMOVE COMMANDS
  // ------------------------------------------------------------------
  if (/\b(remove|delete|erase|clear|reset|clean|vaddu|oddu|cancel)\b/i.test(norm)) {
    if (/\b(line|lines|arrow|arrows)\b/i.test(norm)) {
      return {
        reply: 'Done bro! Connecting lines matrame remove chesa — circles alage unnai.',
        annotationMode: 'remove_lines',
        followUps: ['Remove all', 'Next day em vachindi?']
      };
    }
    if (/\b(my draw|drawing|drawings|pen|naa draw)\b/i.test(norm)) {
      return {
        reply: 'Done bro! Nuvvu hand-draw chesina strokes matrame remove chesa.',
        annotationMode: 'remove_user_drawings'
      };
    }
    if (/\b(circle|circles|bot)\b/i.test(norm) && !/\b(all|anni)\b/i.test(norm) && !/\d{2}/.test(norm)) {
      return {
        reply: 'Done bro! Bot circles anni remove chesa (nee hand drawings safe ga unnai).',
        annotationMode: 'remove_bot_only',
        nextSession: null
      };
    }

    if (hasSession && !/\b(all|anni|everything|full|reset|clear all)\b/i.test(norm)) {
      const activeDates = charts?.[session.chartKey]?.dates || [];
      const rowRm = norm.match(/\b(?:r#?|row)\s*(\d{1,4})\b/i);
      if (rowRm) {
        const targetRowNum = parseInt(rowRm[1], 10);
        const filtered = session.chains.filter((ch) => !ch.some((n) => n.r + 1 === targetRowNum));
        const removedCnt = session.chains.length - filtered.length;
        const { annotations, matches } = buildVisualsFromChains(filtered, activeDates);
        return {
          reply:
            removedCnt > 0
              ? `Done bro! Row #${targetRowNum} (${removedCnt} match) remove chesa. Ippudu ${filtered.length} match(es) migilai.`
              : `Bro, active matches lo Row #${targetRowNum} ledu — remaining ${filtered.length} alage unnai.`,
          botAnnotations: annotations,
          annotationMode: 'replace',
          matches,
          nextSession: filtered.length ? { ...session, chains: filtered } : null,
          followUps: filtered.length ? ['Next day em vachindi?', 'Remove all'] : ['08 family pakkana 3 total chudu']
        };
      }

      if (/\b(last|latest)\b/i.test(norm)) {
        const filtered = session.chains.slice(0, -1);
        const { annotations, matches } = buildVisualsFromChains(filtered, activeDates);
        return {
          reply: `Done bro! Last match remove chesa. Ippudu ${filtered.length} match(es) migilai.`,
          botAnnotations: annotations,
          annotationMode: 'replace',
          matches,
          nextSession: filtered.length ? { ...session, chains: filtered } : null
        };
      }

      const rmCond = parseConditionClause(norm.replace(/\b(remove|delete|erase|chey|ni|vi|lo|bro)\b/gi, ' '));
      if (rmCond) {
        const filtered = session.chains.filter((ch) => !ch.some((n) => matchesCondition(n, rmCond)));
        const removedCnt = session.chains.length - filtered.length;
        const { annotations, matches } = buildVisualsFromChains(filtered, activeDates);
        return {
          reply:
            removedCnt > 0
              ? `Done bro! "${rmCond.label}" unna ${removedCnt} match(es) remove chesa! Ippudu ${filtered.length} clean match(es) migilai.`
              : `Active matches lo "${rmCond.label}" em dorakaledu bro (${filtered.length} matches alage unnai).`,
          botAnnotations: annotations,
          annotationMode: 'replace',
          matches,
          nextSession: filtered.length ? { ...session, chains: filtered } : null,
          followUps: filtered.length ? ['Next day em vachindi?', 'Open Pana chudu', 'Remove all'] : []
        };
      }
    }

    return {
      reply: 'Done bro! Anni circles, lines, drawings, and active filter clear chesa. Fresh ga next pattern cheppu!',
      annotationMode: 'clear',
      searchQuery: '',
      nextSession: null,
      followUps: ['08 family pakkana 3 total chudu', '16 kindha 03 unnaya', 'Hot numbers enti?']
    };
  }

  // ------------------------------------------------------------------
  // 5. SCAN USER DRAWING
  // ------------------------------------------------------------------
  if (/\b(my draw|drawn|nenu draw|nenu circle|chesina|scan draw)\b/i.test(norm)) {
    return scanDrawnCells({ cells: drawnCells, grid, chartKey: targetChartKey });
  }

  // ------------------------------------------------------------------
  // 6. CROSS-MARKET QUICK SCAN ("all charts lo 54 ekkada?" / "anni games lo 16")
  // ------------------------------------------------------------------
  if (/\ball charts\b/i.test(norm)) {
    const cond = parseConditionClause(norm.replace(/\ball charts\b/gi, ' '));
    if (cond) {
      const summaries = [];
      for (const k of Object.keys(charts || {})) {
        if (/\(PANA\)$/i.test(k) && !ctx.explicitPanaWanted) continue;
        const cObj = charts[k];
        const g = cObj?.data || [];
        const cc = cObj?.cols || 7;
        let lastHit = null;
        let cnt = 0;
        for (let r = 0; r < g.length; r++) {
          for (let c = 0; c < cc; c++) {
            const info = getCellInfo(g, cc, r, c);
            if (info && matchesCondition(info, cond)) {
              cnt++;
              lastHit = info;
            }
          }
        }
        if (lastHit) {
          summaries.push(`• ${k}: ${cnt}x (Latest ${formatCellLoc(lastHit.r, lastHit.c)}: ${lastHit.val})`);
        }
      }
      return {
        reply:
          summaries.length > 0
            ? `Anni charts lo "${cond.label}" check chesa bro:\n${summaries.slice(0, 10).join('\n')}`
            : `Anni charts lo "${cond.label}" ekkada dorakaledu bro.`
      };
    }
  }

  // ------------------------------------------------------------------
  // 7. HOT / COLD / STATS QUESTIONS ("hot numbers", "top open", "most common jodi")
  // ------------------------------------------------------------------
  if (/\b(hot|most\s*common|top\s*open|top\s*close|top\s*jodi|top\s*total|stats|statistics|least|cold\s*numbers?)\b/i.test(norm)) {
    const recentRows = Math.min(grid.length, /\b(all|full)\b/i.test(norm) ? grid.length : 50);
    const startR = Math.max(0, grid.length - recentRows);
    const jodiC = {}, openC = {}, closeC = {}, totC = {};
    let totalDraws = 0;
    for (let r = startR; r < grid.length; r++) {
      for (let c = 0; c < cols; c++) {
        const info = getCellInfo(grid, cols, r, c);
        if (!info) continue;
        totalDraws++;
        jodiC[info.val] = (jodiC[info.val] || 0) + 1;
        openC[info.o] = (openC[info.o] || 0) + 1;
        closeC[info.cl] = (closeC[info.cl] || 0) + 1;
        totC[info.total] = (totC[info.total] || 0) + 1;
      }
    }
    const isCold = /\b(least|cold)\b/i.test(norm);
    const rank = (obj, n = 4) =>
      Object.entries(obj)
        .sort((a, b) => (isCold ? a[1] - b[1] : b[1] - a[1]))
        .slice(0, n)
        .map(([k, v]) => `${k} (${v}x)`)
        .join(', ');

    return {
      reply: [
        `${targetChartKey} last ${recentRows} weeks (${totalDraws} draws) ${isCold ? 'Cold / Least' : 'Hot / Top'} Stats bro:`,
        `• Open Digits: ${rank(openC, 4)}`,
        `• Close Digits: ${rank(closeC, 4)}`,
        `• Totals: ${rank(totC, 4)}`,
        `• Jodis: ${rank(jodiC, 5)}`
      ].join('\n'),
      switchChartKey: targetChartKey,
      followUps: ['08 family pakkana 3 total chudu', 'Twin chupinchu', 'Latest em vachindi?']
    };
  }

  // ------------------------------------------------------------------
  // 8. DIRECT CELL / LATEST LOOKUP ("latest em vachindi?", "last week chudu", "R#52 Wed enti?")
  // ------------------------------------------------------------------
  const explicitRowLookup = norm.match(/\b(?:r#?|row)\s*(\d{1,4})\b/i);
  if (
    (explicitRowLookup && !/\b(scan|origin|remove)\b/i.test(norm)) ||
    /\b(latest\s*em|last\s*jodi|last\s*result|last\s*week|eppudu\s*em\s*vachindi|eroju\s*em|today\s*em)\b/i.test(norm)
  ) {
    const dayObj = extractDayFilter(norm);
    let r = explicitRowLookup ? Math.min(grid.length - 1, Math.max(0, parseInt(explicitRowLookup[1], 10) - 1)) : grid.length - 1;
    let info = null;
    if (dayObj) {
      info = getCellInfo(grid, cols, r, dayObj.col);
    } else {
      for (let rr = r; rr >= 0 && !info; rr--) {
        for (let cc = cols - 1; cc >= 0; cc--) {
          const cand = getCellInfo(grid, cols, rr, cc);
          if (cand) {
            info = cand;
            break;
          }
        }
      }
    }

    if (info) {
      const chains = [[{ ...info, stepIdx: 0, targetPart: 'jodi' }]];
      const { annotations, matches } = buildVisualsFromChains(chains, dates);
      const weekSummary = (grid[info.r] || [])
        .slice(0, cols)
        .map((cell, ci) => `${DAY_NAMES[ci]}:${cell?.val || '--'}`)
        .join(' | ');
      return {
        reply: [
          `${targetChartKey} ${formatCellLoc(info.r, info.c, dates)} -> ${info.val} (Total ${info.total}, Diff ${info.diff}${info.op ? `, OpenPana ${info.op}` : ''}${info.cp ? `, ClosePana ${info.cp}` : ''})`,
          `Full Week R#${info.r + 1}: ${weekSummary}`
        ].join('\n'),
        switchChartKey: targetChartKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: info.r,
        nextSession: { chartKey: targetChartKey, recipe: { steps: [{ cond: { type: 'jodi', jodi: info.val, label: info.val } }] }, chains },
        followUps: [`${info.val} family chudu`, 'Last cell scan chey', 'Remove all']
      };
    }
  }

  // ------------------------------------------------------------------
  // 9. FOLLOW-UP / CONTINUATION ON ACTIVE SESSION ("step by step continue")
  // ------------------------------------------------------------------
  if (hasSession || hasRecipe) {
    const activeChartObjSess = charts?.[session.chartKey] || targetChartObj;
    const activeGrid = activeChartObjSess?.data || grid;
    const activeDates = Array.isArray(activeChartObjSess?.dates) ? activeChartObjSess.dates : dates;
    const activeCols = activeChartObjSess?.cols || cols;
    const relMentioned = detectRelation(norm);
    const hasGapChange = /\b(?:gap\s*\d|\d\s*(?:day|days|week|weeks|cell|cells)?\s*gap)\b/i.test(norm);

    // 9a-0. Follow-up Count question ("how many times?", "enni sarlu?", "count?")
    if (
      hasSession &&
      /\b(how\s*many|count)\b/i.test(norm) &&
      !parseConditionClause(norm) &&
      !relMentioned
    ) {
      const { latestTextLines } = buildVisualsFromChains(session.chains, activeDates);
      return {
        reply: `${session.chartKey} lo "${describeRecipe(session.recipe)}" total ${session.chains.length} times vachindi bro!\nLatest: ${latestTextLines.join(' | ')}`,
        nextSession: session,
        followUps: ['Next day em vachindi?', 'Kindha em vachindi?', 'Remove all']
      };
    }

    // 9a. "Next day em vachindi?" / "taruvatha em vachindi?" / "kindha em pana vachindi?"
    if (
      hasSession &&
      (
        /\b(em\s*(?:pana|jodi|number|ank|digit)?\s*vachindi|em\s*ochindi|what\s*came|what\s*next|next\s*em|taruvatha\s*em|after\s*that|next\s*result|em\s*undi|em\s*unnai)\b/i.test(norm) ||
        (relMentioned && /\b(vachindi|came|em|what)\b/i.test(norm))
      ) &&
      !parseConditionClause(norm)
    ) {
      const forwardRel = relMentioned || 'next_day';
      const extended = [];
      const openCounts = {}, closeCounts = {}, totCounts = {};

      for (const ch of session.chains) {
        const last = ch[ch.length - 1];
        const nexts = getNeighborCandidates(activeGrid, activeCols, last, forwardRel, gap);
        if (nexts.length > 0) {
          const nxt = nexts[0];
          extended.push([...ch, { ...nxt, stepIdx: ch.length, dirTag: nxt.dirTag, targetPart: ctx.explicitPanaWanted ? 'openPana' : 'jodi' }]);
          openCounts[nxt.o] = (openCounts[nxt.o] || 0) + 1;
          closeCounts[nxt.cl] = (closeCounts[nxt.cl] || 0) + 1;
          totCounts[nxt.total] = (totCounts[nxt.total] || 0) + 1;
        }
      }

      if (extended.length === 0) {
        return { reply: `Bro, ee matches ki ${REL_LABELS[forwardRel]} lo valid next cells levu.`, followUps: ['Remove all'] };
      }

      const topK = (obj) =>
        Object.entries(obj)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([k, v]) => `${k} (${v}x)`)
          .join(', ');

      const belowPanas = ctx.explicitPanaWanted
        ? Array.from(new Set(extended.map((ch) => ch[ch.length - 1].op).filter(Boolean))).slice(-10)
        : [];
      const { annotations, matches } = buildVisualsFromChains(extended, activeDates);
      const nextRecipe = session.recipe
        ? {
            ...session.recipe,
            steps: [...session.recipe.steps, { rel: forwardRel, gap, cond: { type: 'day_only', label: ctx.explicitPanaWanted ? 'Pana' : 'Next' } }]
          }
        : null;
      return {
        reply: [
          `Super question bro! Ee ${extended.length} matches ${REL_LABELS[forwardRel]} lo em ${ctx.explicitPanaWanted ? 'Pana ' : ''}vachindo check chesa:`,
          ...(belowPanas.length ? [`• Open Panas (${REL_LABELS[forwardRel]}): ${belowPanas.join(', ')}`] : []),
          `• Top Open: ${topK(openCounts)} | Top Close: ${topK(closeCounts)}`,
          `• Top Totals: ${topK(totCounts)}`,
          `Kindha chips lo click chesi direct chart lo chudu!`
        ].join('\n'),
        switchChartKey: session.chartKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: extended[extended.length - 1][extended[extended.length - 1].length - 1].r,
        nextSession: { ...session, recipe: nextRecipe || session.recipe, chains: extended },
        followUps: ['Open Pana chudu', 'Only Mon', 'Remove all']
      };
    }

    // 9b. "dani open pana chudu" (no new number and no directional shift -> use CURRENT session cells!)
    if (hasSession && !relMentioned && ctx.explicitPanaWanted && !/\b\d{2,3}\b/.test(norm)) {
      const panaKey = ctx.panaKey || session.chartKey;
      const pObj = charts?.[panaKey];
      const pGrid = pObj?.data || activeGrid;
      const pDates = Array.isArray(pObj?.dates) ? pObj.dates : activeDates;
      const pCols = pObj?.cols || activeCols;
      const wantsCloseP = /\bclose\s*pana\b/i.test(norm);
      const tPart = wantsCloseP ? 'closePana' : 'openPana';

      const mapped = [];
      for (const ch of session.chains) {
        const last = ch[ch.length - 1];
        const info = getCellInfo(pGrid, pCols, last.r, last.c);
        if (info) mapped.push([{ ...info, stepIdx: 0, targetPart: tPart }]);
      }
      const uniquePanas = Array.from(
        new Set(mapped.map((ch) => (wantsCloseP ? ch[0].cp : ch[0].op)).filter(Boolean))
      );
      const { annotations, matches } = buildVisualsFromChains(mapped, pDates);

      return {
        reply: `${panaKey} lo mana current ${mapped.length} match(es) ki ${wantsCloseP ? 'Close Pana' : 'Open Pana'} circle chesa bro!\n• ${wantsCloseP ? 'Close' : 'Open'} Panas (${uniquePanas.length}): ${uniquePanas.slice(-10).join(', ') || 'No Pana data'}`,
        switchChartKey: panaKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: mapped.length ? mapped[mapped.length - 1][0].r : undefined,
        nextSession: { ...session, chartKey: panaKey, chains: mapped },
        followUps: ['Remove all']
      };
    }

    // 9c. REFINEMENT of the last relational step ("I mean next day ney chudu", "kindha week chudu", "gap 1 pettu")
    const isRefinement =
      hasGapChange ||
      /\b(i mean|mean|only|matrame|ney|ne|kadu|kaadu|not|instead|correct|change|just)\b/i.test(norm) ||
      (relMentioned && !parseConditionClause(norm));

    if (isRefinement && (relMentioned || hasGapChange) && session.recipe?.steps?.length >= 2) {
      const updatedSteps = session.recipe.steps.map((st, idx) =>
        idx === session.recipe.steps.length - 1
          ? { ...st, rel: relMentioned || st.rel, gap: hasGapChange ? gap : (st.gap || 0) }
          : st
      );
      const updatedRecipe = { ...session.recipe, steps: updatedSteps, limit: limit || session.recipe.limit };
      const chains = evaluateRecipe(activeGrid, activeCols, updatedRecipe);
      const { annotations, matches, latestTextLines } = buildVisualsFromChains(chains, activeDates);

      if (chains.length === 0) {
        return {
          reply: `Got it bro! Strictly "${describeRecipe(updatedRecipe)}" check chesa — kani ${session.chartKey} lo 0 exact matches unnai. "gap 1 pettu" or "kindha week chudu" try cheyama?`,
          switchChartKey: session.chartKey,
          botAnnotations: [],
          annotationMode: 'replace',
          nextSession: { ...session, recipe: updatedRecipe, chains: [] },
          followUps: ['Gap 1 pettu', 'Kindha week chudu', 'Remove all']
        };
      }

      return {
        reply: `Got it bro! Strictly "${describeRecipe(updatedRecipe)}" matrame filter chesa — total ${chains.length} exact match(es) unnai! Circle + line connect chesa:\n${latestTextLines.join(' | ')}`,
        switchChartKey: session.chartKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: chains[chains.length - 1][chains[chains.length - 1].length - 1].r,
        nextSession: { chartKey: session.chartKey, recipe: updatedRecipe, chains },
        followUps: ['Next day em vachindi?', 'Only Mon', 'Open Pana chudu', 'Remove all']
      };
    }

    // 9d. STEP-BY-STEP CHAIN EXTENSION ("dani pakkana 3 total chudu", "kindha 03 unnaya")
    if (hasSession && relMentioned) {
      const parsed = parseMultiStepSentence(norm, gap);
      if (parsed && !parsed.hasLeadingCond && parsed.steps.some((st) => st.cond)) {
        const addedSteps = parsed.steps.filter((st) => st.cond).map((st) => ({
          rel: st.rel,
          gap: st.gap || 0,
          cond: st.cond
        }));
        const nextRecipe = {
          ...session.recipe,
          steps: [...(session.recipe?.steps || []), ...addedSteps]
        };
        const chains = evaluateRecipe(activeGrid, activeCols, nextRecipe);
        const { annotations, matches, latestTextLines } = buildVisualsFromChains(chains, activeDates);

        if (chains.length === 0) {
          return {
            reply: `Bro, mana previous matches ki "${describeRecipe(nextRecipe)}" check chesa — 0 exact matches unnai. "gap 1 pettu" or vere direction try cheyama?`,
            switchChartKey: session.chartKey,
            botAnnotations: [],
            annotationMode: 'replace',
            nextSession: { chartKey: session.chartKey, recipe: nextRecipe, chains: [] },
            followUps: ['Gap 1 pettu', 'Kindha week chudu', 'Undo']
          };
        }

        return {
          reply: `Continued bro! "${describeRecipe(nextRecipe)}" → total ${chains.length} exact match(es)! Circle + connect chesa:\n${latestTextLines.join(' | ')}`,
          switchChartKey: session.chartKey,
          botAnnotations: annotations,
          annotationMode: 'replace',
          matches,
          jumpToRow: chains[chains.length - 1][chains[chains.length - 1].length - 1].r,
          nextSession: { chartKey: session.chartKey, recipe: nextRecipe, chains },
          followUps: ['I mean next day ney chudu', 'Next day em vachindi?', 'Remove all']
        };
      }
    }

    // 9e. IN-PLACE FILTER ON ACTIVE SESSION ("andulo only Mon", "only open 5", "last 5 chudu")
    if (hasSession && /\b(andulo|only|matrame|filter|last\s*\d+)\b/i.test(norm)) {
      let filtered = session.chains;
      const filterCond = parseConditionClause(norm);
      if (filterCond) {
        filtered = filtered.filter((ch) => matchesCondition(ch[ch.length - 1], filterCond));
      }
      if (limit) filtered = filtered.slice(-limit);
      if (filterCond || limit) {
        const { annotations, matches } = buildVisualsFromChains(filtered, activeDates);
        return {
          reply:
            filtered.length > 0
              ? `Filtered bro! Active matches lo ${filterCond ? `"${filterCond.label}"` : ''}${limit ? ` (last ${limit})` : ''} → ${filtered.length} match(es) unnai:`
              : `Bro, active matches lo "${filterCond?.label || norm}" ki 0 matches unnai. "Undo" chesi back velochu!`,
          switchChartKey: session.chartKey,
          botAnnotations: annotations,
          annotationMode: 'replace',
          matches,
          jumpToRow: filtered.length ? filtered[filtered.length - 1][filtered[filtered.length - 1].length - 1].r : undefined,
          nextSession: filtered.length ? { ...session, chains: filtered } : session,
          followUps: filtered.length ? ['Next day em vachindi?', 'Remove all'] : ['Undo', 'Remove all']
        };
      }
    }
  }

  // ------------------------------------------------------------------
  // 10. MULTI-STEP RELATIONAL SENTENCE (2-step, 3-step, 4-step chains in one shot!)
  //     e.g. "08 family pakkana 3 total chudu", "eppudu 16 kindha 03 unnaya", "16 kindha em vachindi?"
  // ------------------------------------------------------------------
  const multiParsed = parseMultiStepSentence(norm, gap);
  if (multiParsed && multiParsed.hasLeadingCond && multiParsed.steps.length >= 2) {
    const cond0 = multiParsed.steps[0].cond;
    const step1 = multiParsed.steps[1];

    // 10a. Single-turn "<COND> <REL> em vachindi?" (e.g. "16 kindha em vachindi?", "54 taruvatha ekkuva em vachindi?")
    if (!step1.cond && /\b(em\s*vachindi|em\s*ochindi|what\s*came|em\s*undi|em\s*unnai|most|chudu)\b/i.test(step1.rawAfter || norm)) {
      const forwardRel = step1.rel === 'adjacent' ? 'next_day' : step1.rel;
      const baseChains = evaluateRecipe(grid, cols, { steps: [{ cond: cond0 }] });
      const extended = [];
      const openC = {}, closeC = {}, totC = {};
      for (const ch of baseChains) {
        const nexts = getNeighborCandidates(grid, cols, ch[0], forwardRel, step1.gap || gap);
        if (nexts.length > 0) {
          const nxt = nexts[0];
          extended.push([...ch, { ...nxt, stepIdx: 1, dirTag: nxt.dirTag, targetPart: 'jodi' }]);
          openC[nxt.o] = (openC[nxt.o] || 0) + 1;
          closeC[nxt.cl] = (closeC[nxt.cl] || 0) + 1;
          totC[nxt.total] = (totC[nxt.total] || 0) + 1;
        }
      }
      if (extended.length > 0) {
        const topK = (obj) =>
          Object.entries(obj)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([k, v]) => `${k} (${v}x)`)
            .join(', ');
        const { annotations, matches } = buildVisualsFromChains(extended, dates);
        return {
          reply: [
            `${targetChartKey} lo "${cond0.label}" ${REL_LABELS[forwardRel]} em vachindo check chesa (${extended.length} times):`,
            `• Top Open: ${topK(openC)} | Top Close: ${topK(closeC)}`,
            `• Top Totals: ${topK(totC)}`,
            `Kindha chips click chesi exact rows chart lo chudu!`
          ].join('\n'),
          switchChartKey: targetChartKey,
          botAnnotations: annotations,
          annotationMode: 'replace',
          matches,
          jumpToRow: extended[extended.length - 1][1].r,
          nextSession: {
            chartKey: targetChartKey,
            recipe: { steps: [{ cond: cond0 }, { rel: forwardRel, gap: step1.gap || gap, cond: { type: 'day_only', label: 'Any' } }] },
            chains: extended
          },
          followUps: ['Only Mon', 'Open Pana chudu', 'Remove all']
        };
      }
    }

    // 10b. Full Multi-Step Chain Evaluation (e.g. "16 kindha 03 unnaya", "08 family pakkana 3 total chudu")
    const validSteps = multiParsed.steps.filter((st, idx) => idx === 0 || Boolean(st.cond));
    if (validSteps.length >= 2) {
      const recipe = { steps: validSteps, limit };
      const chains = evaluateRecipe(grid, cols, recipe);
      const { annotations, matches, latestTextLines } = buildVisualsFromChains(chains, dates);

      if (chains.length === 0) {
        // Auto-check near gaps (1..3) AND family fallback so user ALWAYS gets a smart human answer!
        const hints = [];
        if (gap === 0 && validSteps.length === 2) {
          for (let g = 1; g <= 3; g++) {
            const nearChains = evaluateRecipe(grid, cols, {
              steps: [validSteps[0], { ...validSteps[1], gap: g }]
            });
            if (nearChains.length > 0) {
              const ex = nearChains.slice(-3).reverse().map((ch) => `${formatCellLoc(ch[0].r, ch[0].c, dates)}: ${ch[0].val} → ${ch[1].val}`).join(' | ');
              hints.push(`• Gap ${g} (${g + 1} steps) lo ${nearChains.length} match(es) unnai: ${ex} ("gap ${g} pettu" anu!)`);
              break;
            }
          }
          // Also check if target jodi's FAMILY matched directly!
          if (validSteps[1].cond?.type === 'jodi') {
            const famSet = new Set(getJodiFamilyList(validSteps[1].cond.jodi));
            const famChains = evaluateRecipe(grid, cols, {
              steps: [validSteps[0], { ...validSteps[1], cond: { type: 'family', jodi: validSteps[1].cond.jodi, set: famSet, label: `${validSteps[1].cond.jodi} family` } }]
            });
            if (famChains.length > 0) {
              const ex = famChains.slice(-3).reverse().map((ch) => `${formatCellLoc(ch[0].r, ch[0].c, dates)}: ${ch[0].val} → ${ch[1].val}`).join(' | ');
              hints.push(`• Exact ${validSteps[1].cond.jodi} kadu kani ${validSteps[1].cond.jodi} family direct ga ${famChains.length} times undi: ${ex}`);
            }
          }
        }

        return {
          reply: [
            `${targetChartKey} lo direct "${describeRecipe(recipe)}" ekkada ledu bro (0 exact matches).`,
            ...hints
          ].join('\n'),
          switchChartKey: targetChartKey,
          botAnnotations: [],
          annotationMode: 'replace',
          nextSession: { chartKey: targetChartKey, recipe, chains: [] },
          followUps: ['Gap 1 pettu', 'Gap 2 pettu', 'Kindha week chudu', 'Remove all']
        };
      }

      const lastStepRel = validSteps[validSteps.length - 1].rel;
      const dirBreakdown =
        lastStepRel === 'adjacent'
          ? (() => {
              const nxtCnt = chains.filter((ch) => ch[ch.length - 1].dirTag === 'next').length;
              const prvCnt = chains.filter((ch) => ch[ch.length - 1].dirTag === 'prev').length;
              return `\n• Next Day (→): ${nxtCnt} | Prev Day (←): ${prvCnt} — only next day kavali ante "I mean next day ney chudu" anu!`;
            })()
          : '';

      return {
        reply: [
          `${targetChartKey} lo "${describeRecipe(recipe)}" → total ${chains.length} exact match(es) unnai bro! Circle + connect chesa:`,
          `Latest: ${latestTextLines.join(' | ')}${dirBreakdown}`
        ].join('\n'),
        switchChartKey: targetChartKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: chains[chains.length - 1][chains[chains.length - 1].length - 1].r,
        nextSession: { chartKey: targetChartKey, recipe, chains },
        followUps:
          lastStepRel === 'adjacent'
            ? ['I mean next day ney chudu', 'Next day em vachindi?', 'Kindha week chudu', 'Remove all']
            : ['Next day em vachindi?', 'Open Pana chudu', 'Only Mon', 'Remove all']
      };
    }
  }

  // ------------------------------------------------------------------
  // 11. CELL ORIGIN SCAN ("last cell scan chey", "R#12 Tue scan", "scan 54")
  // ------------------------------------------------------------------
  if (/\b(scan|origin|ela vachindi|analyze|analysis|breakdown)\b/i.test(norm) && !/\b(sequence|master)\b/i.test(norm)) {
    let targetR = -1;
    let targetC = -1;
    const rowMatch = norm.match(/\b(?:r#?|row)\s*(\d{1,4})\b/i);
    const jodiMatch = norm.match(/\b(\d{2})\b/);
    const dayObj = extractDayFilter(norm);

    if (rowMatch) {
      const rCand = parseInt(rowMatch[1], 10) - 1;
      if (rCand >= 0 && rCand < grid.length) {
        targetR = rCand;
        targetC = dayObj ? Math.min(cols - 1, dayObj.col) : 0;
      }
    } else if (jodiMatch) {
      for (let r = grid.length - 1; r >= 0 && targetR === -1; r--) {
        for (let c = cols - 1; c >= 0; c--) {
          if (dayObj && c !== dayObj.col) continue;
          if ((grid[r]?.[c]?.val || '').toString().trim() === jodiMatch[1]) {
            targetR = r;
            targetC = c;
            break;
          }
        }
      }
    }

    if (targetR === -1) {
      for (let r = grid.length - 1; r >= 0 && targetR === -1; r--) {
        for (let c = cols - 1; c >= 0; c--) {
          if (dayObj && c !== dayObj.col) continue;
          if (/^\d{2}$/.test((grid[r]?.[c]?.val || '').toString().trim())) {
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
        const info = getCellInfo(grid, cols, targetR, targetC);
        const chains = info ? [[{ ...info, stepIdx: 0, targetPart: 'jodi' }]] : [];
        const { annotations, matches } = buildVisualsFromChains(chains, dates);
        return {
          reply: `${targetChartKey} ${formatCellLoc(targetR, targetC, dates)} (${origin.targetVal}) scan chesa bro!\n• Open ${origin.openDigit}: ${origin.openOrigins?.length || 0} rule(s) (${origin.openOrigins?.[0]?.title || 'None'})\n• Close ${origin.closeDigit}: ${origin.closeOrigins?.length || 0} rule(s) (${origin.closeOrigins?.[0]?.title || 'None'})\nKindha full Origin Breakdown open chesa.`,
          switchChartKey: targetChartKey,
          botAnnotations: annotations,
          annotationMode: 'replace',
          matches,
          jumpToRow: targetR,
          runOriginAt: { r: targetR, c: targetC },
          nextSession: { chartKey: targetChartKey, recipe: { steps: [{ cond: { type: 'jodi', jodi: origin.targetVal, label: origin.targetVal } }] }, chains },
          followUps: ['Next day em vachindi?', 'Open Pana chudu', 'Remove all']
        };
      }
    }
  }

  // ------------------------------------------------------------------
  // 12. SINGLE-STEP CONDITION QUERY (Jodi, Family, Reverse, Cut, Total, Diff, Open, Close, Twin, Red, 3-digit Pana)
  // ------------------------------------------------------------------
  const singleCond = parseConditionClause(norm);
  if (singleCond && !/\b(sequence|master|to\s+open|to\s+close)\b/i.test(norm)) {
    const scanKey =
      ctx.explicitPanaWanted || singleCond.type === 'pana3' || singleCond.type === 'panaType' || singleCond.type === 'panaFamily'
        ? (ctx.panaKey || targetChartKey)
        : targetChartKey;
    const scanObj = charts?.[scanKey];
    const scanGrid = scanObj?.data || [];
    const scanDates = Array.isArray(scanObj?.dates) ? scanObj.dates : [];
    const scanCols = scanObj?.cols || 7;

    const recipe = { steps: [{ cond: singleCond }], limit };
    const chains = evaluateRecipe(scanGrid, scanCols, recipe);

    if (chains.length === 0) {
      return {
        reply: `${scanKey} chart lo "${singleCond.label}" ekkada dorakaledu bro.`,
        switchChartKey: scanKey
      };
    }

    const wantsConnect = /\b(connect|line|kalupu|jodu|link|arrow)\b/i.test(norm);
    const { annotations, matches, latestTextLines } = buildVisualsFromChains(chains, scanDates, { forceConnect: wantsConnect });

    let extraLine = '';
    if (ctx.explicitPanaWanted) {
      const uniqueOpen = Array.from(new Set(chains.map((ch) => ch[0].op).filter(Boolean)));
      const uniqueClose = Array.from(new Set(chains.map((ch) => ch[0].cp).filter(Boolean)));
      extraLine = `\n• Open Panas (${uniqueOpen.length}): ${uniqueOpen.slice(-10).join(', ') || 'N/A'}\n• Close Panas (${uniqueClose.length}): ${uniqueClose.slice(-10).join(', ') || 'N/A'}`;
    } else {
      extraLine = `\nLatest: ${latestTextLines.join(' | ')}\nContinue cheyachu bro — e.g. "dani pakkana 3 total chudu", "kindha em vachindi?", or "only Mon".`;
    }

    return {
      reply: `${scanKey} lo "${singleCond.label}" total ${chains.length} times vachindi bro! Circle chesa.${extraLine}`,
      switchChartKey: scanKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches,
      jumpToRow: chains[chains.length - 1][0].r,
      nextSession: { chartKey: scanKey, recipe, chains },
      followUps: ['Next day em vachindi?', 'Pakkana 3 total chudu', 'Only Mon', 'Remove all']
    };
  }

  // ------------------------------------------------------------------
  // 13. FALLBACK TO UNIVERSAL RELATIONAL QUERY ENGINE (queryChart)
  // ------------------------------------------------------------------
  const cleanedForQuery = norm
    .replace(/\b(bro|yaar|please|pls|chey|chudu|pettu|ekkada|unnaya|circle|mark|ni|lo|ki)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const qRes = queryChart(grid, cleanedForQuery || norm);
  const qMatches = qRes?.matches || [];

  if (qMatches.length > 0) {
    const chains = qMatches
      .map((m) => getCellInfo(grid, cols, m.r, m.c))
      .filter(Boolean)
      .map((info) => [{ ...info, stepIdx: 0, targetPart: 'jodi' }]);
    const { annotations, matches } = buildVisualsFromChains(chains, dates);

    const countLabel = qMatches.some((m) => m.pairId)
      ? `${new Set(qMatches.map((m) => m.pairId)).size} pattern match(es)`
      : `${qMatches.length} cell(s)`;

    return {
      reply: `${targetChartKey} lo "${cleanedForQuery || raw}" ki ${countLabel} dorikai bro! Highlight + circle chesa:`,
      switchChartKey: targetChartKey,
      searchQuery: cleanedForQuery || raw,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches,
      jumpToRow: qMatches[qMatches.length - 1].r,
      nextSession: {
        chartKey: targetChartKey,
        recipe: { steps: [{ cond: { type: 'day_only', label: cleanedForQuery || raw } }] },
        chains
      },
      followUps: ['Next day em vachindi?', 'Remove all']
    };
  }

  return {
    reply: hasSession
      ? `Bro, "${raw}" sarigga clear kaledu — kani nee active filter (${describeRecipe(session.recipe)}, ${session.chains.length} matches) hold lo undi! Try:\n• "I mean next day ney chudu" / "kindha week chudu"\n• "next day em vachindi?" / "only Mon"\n• "53 remove chey" or "remove chey"`
      : `Bro, "${raw}" direct pattern laga match kaledu. Simple ga ila adigi chudu:\n• "08 family pakkana 3 total chudu"\n• "16 kindha 03 unnaya" / "16 kindha em vachindi?"\n• "hot numbers enti?" / "54 lo open pana circle chey"`,
    switchChartKey: targetChartKey,
    followUps: hasSession
      ? ['I mean next day ney chudu', 'Next day em vachindi?', 'Remove all']
      : ['08 family pakkana 3 total chudu', '16 kindha 03 unnaya', 'Hot numbers enti?']
  };
};

/**
 * Deterministic Tool Executor for LLM-generated Structured Action Plans.
 * The LLM understands ANY natural Telugu / Hindi / English / Voice sentence and outputs
 * a clean JSON action plan; this executor runs it against the real chart with 100% math accuracy!
 */
export const executeStructuredPlan = ({
  plan,
  charts,
  activeChartKey,
  session = null
}) => {
  if (!plan || typeof plan !== 'object') return null;

  const action = (plan.action || '').toLowerCase();
  const ctx = resolveChartContext(charts, activeChartKey, plan.market || (plan.usePana ? 'pana' : ''));
  const targetChartKey =
    plan.market || plan.usePana
      ? ctx.preferredKey
      : session?.chartKey && ['refine_step', 'extend_next', 'filter_session', 'remove_selective', 'recolor'].includes(action)
      ? session.chartKey
      : activeChartKey;

  const chartObj = charts?.[targetChartKey];
  const grid = chartObj?.data || [];
  const dates = Array.isArray(chartObj?.dates) ? chartObj.dates : [];
  const cols = chartObj?.cols || 7;
  const followUps = Array.isArray(plan.followUps) ? plan.followUps.slice(0, 4) : [];

  const hydrateCond = (c) => {
    if (!c || typeof c !== 'object') return null;
    const type = (c.type || '').toLowerCase();
    const dayCol = typeof c.dayCol === 'number' && c.dayCol >= 0 && c.dayCol <= 6 ? c.dayCol : null;
    const targetPart = ['openPana', 'closePana', 'jodi'].includes(c.targetPart) ? c.targetPart : 'jodi';
    if (type === 'family' && /^\d{2}$/.test(String(c.jodi || ''))) {
      const j = String(c.jodi);
      return { type: 'family', jodi: j, set: new Set(getJodiFamilyList(j)), targetPart, dayCol, label: `${j} family` };
    }
    if (type === 'jodi' && /^\d{2}$/.test(String(c.jodi || ''))) {
      const j = String(c.jodi);
      return { type: 'jodi', jodi: j, targetPart, dayCol, label: j };
    }
    if (type === 'cut' && /^\d{2}$/.test(String(c.jodi || ''))) {
      const j = String(c.jodi);
      const cj = `${cutDigit(parseInt(j[0], 10))}${cutDigit(parseInt(j[1], 10))}`;
      return { type: 'cut', jodi: j, set: new Set([j, cj]), targetPart, dayCol, label: `${j}/${cj} cut` };
    }
    if (type === 'reverse' && /^\d{2}$/.test(String(c.jodi || ''))) {
      const j = String(c.jodi);
      return { type: 'cut', jodi: j, set: new Set([j, `${j[1]}${j[0]}`]), targetPart, dayCol, label: `${j}/${j[1]}${j[0]} rev` };
    }
    if (['total', 'diff', 'open', 'close'].includes(type) && c.digit !== undefined && c.digit !== null) {
      const d = ((parseInt(c.digit, 10) % 10) + 10) % 10;
      return { type, digit: d, targetPart, dayCol, label: `${type} ${d}` };
    }
    if (type === 'twin') return { type: 'twin', targetPart, dayCol, label: 'Twin' };
    if (type === 'red') return { type: 'red', targetPart, dayCol, label: 'Red Jodi' };
    if (type === 'pana3' && /^\d{3}$/.test(String(c.pana || ''))) {
      return { type: 'pana3', pana: String(c.pana), part: targetPart === 'jodi' ? 'any' : targetPart, targetPart: 'openPana', dayCol, label: `Pana ${c.pana}` };
    }
    if (type === 'panaFamily' && /^\d{3}$/.test(String(c.pana || ''))) {
      const fam = getPanaFamily(String(c.pana));
      return { type: 'panaFamily', pana: String(c.pana), set: new Set(fam), part: targetPart === 'jodi' ? 'any' : targetPart, targetPart: 'openPana', dayCol, label: `${c.pana} Pana Family` };
    }
    if (type === 'panaType' && ['SP', 'DP', 'TP'].includes(String(c.kind || '').toUpperCase())) {
      const k = String(c.kind).toUpperCase();
      return { type: 'panaType', kind: k, part: targetPart === 'jodi' ? 'any' : targetPart, targetPart: 'openPana', dayCol, label: `${k} Pana` };
    }
    if (type === 'day_only' && dayCol !== null) {
      return { type: 'day_only', dayCol, targetPart: 'jodi', label: `${DAY_NAMES[dayCol]} only` };
    }
    return null;
  };

  if (action === 'clear') {
    return {
      reply: plan.reply || 'Done bro! Anni circles, lines, and filters clear chesa.',
      annotationMode: 'clear',
      searchQuery: '',
      nextSession: null,
      followUps
    };
  }

  if (action === 'undo') return { reply: plan.reply || 'Undo chesa bro!', annotationMode: 'undo' };
  if (action === 'redo') return { reply: plan.reply || 'Redo chesa bro!', annotationMode: 'redo' };

  if (action === 'recolor' && plan.colorHex) {
    return {
      reply: plan.reply || 'Color change chesa bro!',
      annotationMode: 'recolor',
      recolorHex: plan.colorHex,
      followUps
    };
  }

  if (action === 'remove_lines') {
    return { reply: plan.reply || 'Lines remove chesa bro!', annotationMode: 'remove_lines', followUps };
  }

  if (action === 'remove_selective' && session?.chains?.length) {
    let filtered = session.chains;
    if (typeof plan.removeRowNum === 'number') {
      filtered = filtered.filter((ch) => !ch.some((n) => n.r + 1 === plan.removeRowNum));
    } else if (plan.removeCondition) {
      const cond = hydrateCond(plan.removeCondition);
      if (cond) filtered = filtered.filter((ch) => !ch.some((n) => matchesCondition(n, cond)));
    }
    const removed = session.chains.length - filtered.length;
    const { annotations, matches } = buildVisualsFromChains(filtered, dates);
    return {
      reply: `${plan.reply || `Removed ${removed} match(es) bro!`} (${filtered.length} remaining)`,
      switchChartKey: targetChartKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches,
      nextSession: filtered.length ? { ...session, chains: filtered } : null,
      followUps: followUps.length ? followUps : ['Next day em vachindi?', 'Remove all']
    };
  }

  if (action === 'arithmetic_eq' && plan.equationText) {
    const eq = parseArithmeticEquation(plan.equationText);
    if (eq) {
      const hits = evaluateArithmeticEquation({ grid, cols, eq, getCellInfo });
      const chains = hits.map((h) => h.nodes.map((n, idx) => ({ ...n, stepIdx: idx, dirTag: 'next', targetPart: 'jodi' })));
      const { annotations, matches } = buildVisualsFromChains(chains, dates);
      const proofLines = hits.slice(-4).reverse().map((h) => `• R#${h.weekRow + 1}: ${h.nodes.map((n) => `${DAY_NAMES[n.c]} ${n.val}`).join(` ${eq.op} `)} [${h.proof}]`);
      return {
        reply: hits.length
          ? [`${plan.reply ? `${plan.reply}\n` : ''}${targetChartKey} lo "${eq.label}" -> ${hits.length} week(s) match ayyayi!`, ...proofLines].join('\n')
          : `${targetChartKey} lo "${eq.label}" ki 0 matches unnai bro.`,
        switchChartKey: targetChartKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: hits.length ? hits[hits.length - 1].weekRow : undefined,
        nextSession: hits.length ? { chartKey: targetChartKey, recipe: { steps: [{ cond: { type: 'day_only', label: eq.label } }] }, chains } : null,
        followUps: followUps.length ? followUps : ['Next day em vachindi?', 'Interval enti?', 'Remove all']
      };
    }
  }

  if (action === 'search_chain' && Array.isArray(plan.steps) && plan.steps.length > 0) {
    const steps = [];
    for (let i = 0; i < plan.steps.length; i++) {
      const rawSt = plan.steps[i];
      const cond = hydrateCond(rawSt.cond || rawSt);
      if (!cond) continue;
      steps.push(i === 0 ? { cond } : { rel: rawSt.rel || 'next_day', gap: Math.max(0, parseInt(rawSt.gap || 0, 10)), cond });
    }
    if (steps.length > 0) {
      const recipe = { steps, limit: plan.limit || null };
      const chains = evaluateRecipe(grid, cols, recipe);
      const { annotations, matches, latestTextLines } = buildVisualsFromChains(chains, dates, { forceConnect: Boolean(plan.connectLines) });
      if (chains.length === 0) {
        return {
          reply: `${plan.reply ? `${plan.reply}\n` : ''}${targetChartKey} lo "${describeRecipe(recipe)}" ki 0 exact matches unnai bro.`,
          switchChartKey: targetChartKey,
          botAnnotations: [],
          annotationMode: 'replace',
          nextSession: { chartKey: targetChartKey, recipe, chains: [] },
          followUps: ['Gap 1 pettu', 'Kindha week chudu', 'Remove all']
        };
      }
      return {
        reply: `${plan.reply ? `${plan.reply}\n` : ''}${targetChartKey} lo "${describeRecipe(recipe)}" -> ${chains.length} exact match(es) dorikai!\nLatest: ${latestTextLines.join(' | ')}`,
        switchChartKey: targetChartKey,
        botAnnotations: annotations,
        annotationMode: 'replace',
        matches,
        jumpToRow: chains[chains.length - 1][chains[chains.length - 1].length - 1].r,
        nextSession: { chartKey: targetChartKey, recipe, chains },
        followUps: followUps.length ? followUps : ['Next day em vachindi?', 'Open Pana chudu', 'Remove all']
      };
    }
  }

  if (action === 'extend_next' && session?.chains?.length) {
    const rel = plan.rel || 'next_day';
    const gapVal = Math.max(0, parseInt(plan.gap || 0, 10));
    const extended = [];
    const openC = {}, closeC = {}, totC = {};
    for (const ch of session.chains) {
      const last = ch[ch.length - 1];
      const nexts = getNeighborCandidates(grid, cols, last, rel, gapVal);
      if (nexts.length > 0) {
        const nxt = nexts[0];
        extended.push([...ch, { ...nxt, stepIdx: ch.length, dirTag: nxt.dirTag, targetPart: 'jodi' }]);
        openC[nxt.o] = (openC[nxt.o] || 0) + 1;
        closeC[nxt.cl] = (closeC[nxt.cl] || 0) + 1;
        totC[nxt.total] = (totC[nxt.total] || 0) + 1;
      }
    }
    const topK = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} (${v}x)`).join(', ');
    const { annotations, matches } = buildVisualsFromChains(extended, dates);
    return {
      reply: [
        plan.reply || `Ee ${extended.length} matches ${REL_LABELS[rel] || rel} lo em vachindo check chesa bro:`,
        `• Top Open: ${topK(openC)} | Top Close: ${topK(closeC)}`,
        `• Top Totals: ${topK(totC)}`
      ].join('\n'),
      switchChartKey: targetChartKey,
      botAnnotations: annotations,
      annotationMode: 'replace',
      matches,
      jumpToRow: extended.length ? extended[extended.length - 1][extended[extended.length - 1].length - 1].r : undefined,
      nextSession: extended.length ? { ...session, chains: extended } : session,
      followUps: followUps.length ? followUps : ['Open Pana chudu', 'Remove all']
    };
  }

  // Conversational answer or fallback to local engine if plan didn't map to an executable tool
  if (plan.reply) {
    return { reply: plan.reply, followUps };
  }
  return null;
};
