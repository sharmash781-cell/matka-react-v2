import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  computePositionStrictJodiPrediction,
  cutDigit,
  calculatePlusTotal
} from '../src/ai/jodiPositionEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(REPO_ROOT, 'src', 'data');
const SNAPSHOT_PATH = path.join(DATA_DIR, 'latest_predictions.json');

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYS_FULL = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const NUM_EMOJIS = ['0️⃣', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];

// Exact 8 Main Games in Morning -> Night serial order
export const MAIN_8_GAMES = [
  {
    rank: 1,
    name: 'KARNATAKA DAY',
    short: 'Karnataka',
    cmd: 'karnatakaday',
    relPath: 'public/extra_charts/karnataka_day.json',
    cols: 7,
    tradingCols: 7,
    openTime: '10:05 AM',
    closeTime: '11:05 AM'
  },
  {
    rank: 2,
    name: 'SRIDEVI',
    short: 'Sridevi',
    cmd: 'sridevi',
    relPath: 'src/data/sridevi_preset.json',
    cols: 7,
    tradingCols: 7,
    openTime: '11:35 AM',
    closeTime: '12:35 PM'
  },
  {
    rank: 3,
    name: 'TIME BAZAR',
    short: 'Time Bazar',
    cmd: 'timebazar',
    relPath: 'src/data/time_bazar_preset.json',
    cols: 7,
    tradingCols: 6,
    openTime: '01:00 PM',
    closeTime: '02:00 PM'
  },
  {
    rank: 4,
    name: 'KALYAN',
    short: 'Kalyan',
    cmd: 'kalyan',
    relPath: 'src/data/kalyan_preset.json',
    cols: 6,
    tradingCols: 6,
    openTime: '03:45 PM',
    closeTime: '05:45 PM'
  },
  {
    rank: 5,
    name: 'SRIDEVI NIGHT',
    short: 'Sridevi N',
    cmd: 'sridevinight',
    relPath: 'src/data/sridevi_night_preset.json',
    cols: 7,
    tradingCols: 7,
    openTime: '07:00 PM',
    closeTime: '08:00 PM'
  },
  {
    rank: 6,
    name: 'KALYAN NIGHT',
    short: 'Kalyan N',
    cmd: 'kalyannight',
    relPath: 'src/data/kalyan_night_preset.json',
    cols: 5,
    tradingCols: 5,
    openTime: '09:25 PM',
    closeTime: '11:30 PM'
  },
  {
    rank: 7,
    name: 'RAJADHANI NIGHT',
    short: 'Rajdhani N',
    cmd: 'rajdhaninight',
    relPath: 'src/data/raja_dhani_night_preset.json',
    cols: 5,
    tradingCols: 5,
    openTime: '09:30 PM',
    closeTime: '11:45 PM'
  },
  {
    rank: 8,
    name: 'MAIN BAZAR',
    short: 'Main Bazar',
    cmd: 'mainbazar',
    relPath: 'src/data/main_bazar_preset.json',
    cols: 5,
    tradingCols: 5,
    openTime: '09:40 PM',
    closeTime: '12:05 AM'
  }
];

const MAIN_8_MAP = new Map(MAIN_8_GAMES.map((g) => [g.name, g]));
const MAIN_ORDER = MAIN_8_GAMES.map((g) => g.name);

const CORE_MARKETS = [
  { name: 'SRIDEVI', relPath: 'src/data/sridevi_preset.json', cols: 7, tradingCols: 7, core: true, major: true },
  { name: 'TIME BAZAR', relPath: 'src/data/time_bazar_preset.json', cols: 7, tradingCols: 6, core: true, major: true },
  { name: 'MILAN DAYY', relPath: 'src/data/milan_dayy_preset.json', cols: 7, tradingCols: 6, core: true, major: true },
  { name: 'KALYAN', relPath: 'src/data/kalyan_preset.json', cols: 6, tradingCols: 6, core: true, major: true },
  { name: 'SRIDEVI NIGHT', relPath: 'src/data/sridevi_night_preset.json', cols: 7, tradingCols: 7, core: true, major: true },
  { name: 'MAIN BAZAR', relPath: 'src/data/main_bazar_preset.json', cols: 5, tradingCols: 5, core: true, major: true },
  { name: 'MILAN NIGHTT', relPath: 'src/data/milan_nightt_preset.json', cols: 6, tradingCols: 6, core: true },
  { name: 'RAJADHANI NIGHT', relPath: 'src/data/raja_dhani_night_preset.json', cols: 5, tradingCols: 5, core: true },
  { name: 'KALYAN NIGHT', relPath: 'src/data/kalyan_night_preset.json', cols: 5, tradingCols: 5, core: true },
  { name: 'NIGHT TIME BAZAAR', relPath: 'src/data/night_time_bazaar_preset.json', cols: 6, tradingCols: 6, core: true },
  { name: 'SITA NIGHT', relPath: 'src/data/sita_night_preset.json', cols: 7, tradingCols: 7, core: true },
  { name: 'STAR TARA MORNING', relPath: 'src/data/star_tara_morning_preset.json', cols: 7, tradingCols: 7, core: true }
];

const EXTRA_MARKETS = [
  { name: 'PUSHPA MORNING', relPath: 'public/extra_charts/pushpa_morning.json', cols: 7 },
  { name: 'RAJA-RANI MORNING', relPath: 'public/extra_charts/raja_rani_morning.json', cols: 7 },
  { name: 'KARNATAKA DAY', relPath: 'public/extra_charts/karnataka_day.json', cols: 7, tradingCols: 7 },
  { name: 'MADHUR DAY', relPath: 'public/extra_charts/madhur_day.json', cols: 7 },
  { name: 'RAJDHANI DAY', relPath: 'public/extra_charts/rajdhani_day.json', cols: 6 },
  { name: 'STAR DAY', relPath: 'public/extra_charts/star_day.json', cols: 7 },
  { name: 'SUPREME DAY', relPath: 'public/extra_charts/supreme_day.json', cols: 7 },
  { name: 'BAHUBALI DAY', relPath: 'public/extra_charts/bahubali_day.json', cols: 7 },
  { name: 'MAHARANI DAY', relPath: 'public/extra_charts/maharani_day.json', cols: 7 },
  { name: 'BAHUBALI NIGHT', relPath: 'public/extra_charts/bahubali_night.json', cols: 7 },
  { name: 'KARNATAKA NIGHT', relPath: 'public/extra_charts/karnataka_night.json', cols: 7 },
  { name: 'STAR NIGHT', relPath: 'public/extra_charts/star_night.json', cols: 7 },
  { name: 'MADHUR NIGHT', relPath: 'public/extra_charts/madhur_night.json', cols: 6 },
  { name: 'SUPREME NIGHT', relPath: 'public/extra_charts/supreme_night.json', cols: 7 },
  { name: 'GANGA NIGHT', relPath: 'public/extra_charts/ganga_night.json', cols: 7 },
  { name: 'GOVINDA NIGHT', relPath: 'public/extra_charts/govinda_night.json', cols: 7 },
  { name: 'RAATRANI', relPath: 'public/extra_charts/raatrani.json', cols: 6 },
  { name: 'MAHARANI NIGHT', relPath: 'public/extra_charts/maharani_night.json', cols: 7 },
  { name: 'PUSHPA NIGHT', relPath: 'public/extra_charts/pushpa_night.json', cols: 7 }
];

const ALL_MARKETS = [...CORE_MARKETS, ...EXTRA_MARKETS];

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

function toBigText(str) {
  let out = '';
  for (const ch of String(str ?? '')) {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) {
      out += String.fromCodePoint(0x1d5d4 + (code - 65));
    } else if (code >= 97 && code <= 122) {
      out += String.fromCodePoint(0x1d5ee + (code - 97));
    } else if (code >= 48 && code <= 57) {
      out += String.fromCodePoint(0x1d7ec + (code - 48));
    } else {
      out += ch;
    }
  }
  return out;
}

function toKeycap(d) {
  const n = Number(d);
  return n >= 0 && n <= 9 ? NUM_EMOJIS[n] : String(d ?? '');
}

function fmtKeycapJodi(val) {
  return String(val ?? '')
    .split('')
    .map((ch) => (/\d/.test(ch) ? toKeycap(ch) : ch))
    .join('');
}

function fmtBigDigits(arr = []) {
  return arr
    .map((x) => {
      const d = typeof x.d === 'number' ? x.d : x.digit;
      return toKeycap(d);
    })
    .join('\u2002 ');
}

function fmtOneLineDigits(arr = []) {
  return arr
    .map((x) => {
      const d = typeof x.d === 'number' ? x.d : x.digit;
      return `<b>${d}</b>`;
    })
    .join(' · ');
}

function compactDigits(arr = []) {
  return arr
    .map((x) => {
      const d = typeof x.d === 'number' ? x.d : x.digit;
      return String(d);
    })
    .join('·');
}

function fmtTop3(arr = []) {
  return arr.map((x) => `<b>${x.digit}</b>`).join(' · ');
}

function fmtTotals(arr = []) {
  return arr
    .slice(0, 2)
    .map((x) => `<b>${typeof x === 'object' ? x.digit : x}</b>`)
    .join(' · ');
}

function fmtJodis(arr = []) {
  return arr
    .slice(0, 10)
    .map((x) => `<b>${typeof x === 'object' ? x.jodi : x}</b>`)
    .join(' · ');
}

function getISTDateInfo(offsetHours = 0) {
  const nowMs = Date.now();
  const ist = new Date(nowMs + (5.5 + offsetHours) * 3600 * 1000);
  const iso = ist.toISOString().slice(0, 10);
  const utcDay = ist.getUTCDay(); // 0=Sun..6=Sat
  const colIdx = (utcDay + 6) % 7; // 0=Mon..6=Sun
  const dayNum = String(ist.getUTCDate()).padStart(2, '0');
  const monShort = MONTHS_SHORT[ist.getUTCMonth()] || '';
  return {
    iso,
    colIdx,
    dayFull: DAYS_FULL[colIdx],
    dayShort: DAYS[colIdx],
    dateLabel: `${dayNum} ${monShort}`,
    nowMs
  };
}

function resolveTodayState(snap, istInfo) {
  const tradingCols = snap.tradingCols || snap.cols || 7;
  if (istInfo.colIdx >= tradingCols) {
    return { status: 'CLOSED' };
  }
  const ageHours = snap.updatedAt ? (Date.now() - Date.parse(snap.updatedAt)) / 3600000 : 999;
  if (snap.next && snap.next.c === istInfo.colIdx && snap.next.liveOpen) {
    return { status: 'LIVE_OPEN' };
  }
  if (snap.latest && snap.latest.c === istInfo.colIdx && snap.latest.val.length === 2 && ageHours < 40) {
    return { status: 'DONE' };
  }
  if (snap.lastHolidayCol && snap.lastHolidayCol.c === istInfo.colIdx && ageHours < 40) {
    return { status: 'HOLIDAY' };
  }
  return { status: 'WAITING' };
}

function pct(hit, total) {
  return total > 0 ? Math.round((hit / total) * 100) : 0;
}

function cloneGrid(grid) {
  return (grid || []).map((row) =>
    Array.isArray(row) ? row.map((c) => (c && typeof c === 'object' ? { ...c } : { val: '' })) : []
  );
}

function expand4(topArr = []) {
  const s = new Set();
  for (const x of topArr) {
    s.add(x.digit);
    s.add(cutDigit(x.digit));
  }
  return s;
}

function packDigits(arr = []) {
  return arr.map((x) => ({ d: x.digit, r: x.role === 'CUT' ? 'C' : 'M' }));
}

function packSideML(side) {
  if (!side || !side.label) return null;
  return {
    g: side.grade,
    s: Boolean(side.strong),
    l: side.label,
    sc: side.score
  };
}

function packMarketML(ci) {
  if (!ci || !ci.label) return null;
  return {
    g: ci.mlGrade,
    s: Boolean(ci.mlStrong),
    l: ci.label,
    sc: ci.mlScore
  };
}

function fmtSideVerdict(ml, compact = false) {
  if (!ml || !ml.l) return '';
  const icon = ml.s
    ? '💎'
    : ml.g === 'PLAY'
    ? '✅'
    : ml.g === 'SKIP'
    ? '⛔'
    : '👀';
  if (compact) return ` <i>(${icon} ${ml.l})</i>`;
  const sc = typeof ml.sc === 'number' ? ` (${ml.sc})` : '';
  return ` • ${icon} <b>${ml.l}</b>${sc}`;
}

function findNextTarget(grid, cols) {
  let lastR = -1;
  let lastC = -1;
  let lastVal = '';
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < Math.min(cols, row.length); c++) {
      const v = (row[c]?.val || '').toString().trim();
      if (v !== '') {
        lastR = r;
        lastC = c;
        lastVal = v;
      }
    }
  }
  if (lastR === -1) return { r: 0, c: 0, rowNum: 1, colNum: 1, val: '' };
  if (/^\d$/.test(lastVal)) return { r: lastR, c: lastC, rowNum: lastR + 1, colNum: lastC + 1, val: lastVal };
  if (lastC >= cols - 1) return { r: lastR + 1, c: 0, rowNum: lastR + 2, colNum: 1, val: '' };
  return { r: lastR, c: lastC + 1, rowNum: lastR + 1, colNum: lastC + 2, val: '' };
}

function findLatestNumericCell(grid, cols) {
  for (let r = grid.length - 1; r >= 0; r--) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = Math.min(cols, row.length) - 1; c >= 0; c--) {
      const v = (row[c]?.val || '').toString().trim();
      if (/^\d{1,2}$/.test(v)) return { r, c, val: v };
    }
  }
  return null;
}

function findLastHolidayCol(grid, cols) {
  for (let r = grid.length - 1; r >= 0; r--) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = Math.min(cols, row.length) - 1; c >= 0; c--) {
      const v = (row[c]?.val || '').toString().trim();
      if (!v) continue;
      if (v === '**') {
        return { row: r + 1, c, day: DAYS[c] || `C${c + 1}` };
      }
      return null;
    }
  }
  return null;
}

function computeRollingStats(grid, cols, marketName, maxWindow = 30) {
  const targets = [];
  for (let r = grid.length - 1; r >= 0 && targets.length < maxWindow; r--) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = Math.min(cols, row.length) - 1; c >= 0 && targets.length < maxWindow; c--) {
      const v = (row[c]?.val || '').toString().trim();
      if (/^\d{2}$/.test(v)) {
        targets.push({ r, c, val: v });
      }
    }
  }

  const s7 = { n: 0, dayPass: 0, openPass: 0, closePass: 0, totPass: 0, jodiPass: 0 };
  const s30 = { n: 0, dayPass: 0, openPass: 0, closePass: 0, totPass: 0, jodiPass: 0 };
  const workGrid = cloneGrid(grid);

  // targets is newest -> oldest; blanking progressively keeps every prior draw strictly leak-free
  for (let i = 0; i < targets.length; i++) {
    const { r, c, val } = targets[i];
    if (workGrid[r] && workGrid[r][c]) {
      workGrid[r][c] = { val: '' };
    }
    const pred = computePositionStrictJodiPrediction({
      grid: workGrid,
      cols,
      chartName: marketName,
      targetRow: r + 1,
      targetCol: c + 1,
      useLiveOpen: false
    });
    if (pred.empty) continue;

    const o = parseInt(val[0], 10);
    const cl = parseInt(val[1], 10);
    const pt = calculatePlusTotal(o, cl);
    const openHit = expand4(pred.topOpens).has(o);
    const closeHit = expand4(pred.topCloses).has(cl);
    const dayHit = openHit || closeHit;
    const totHit = (pred.topPlusTotals || []).slice(0, 2).some((x) => x.digit === pt);
    const jodiHit = (pred.top6 || (pred.top10 || pred.top8 || pred.top3 || []).slice(0, 6)).some((x) => x.jodi === val);

    s30.n++;
    if (dayHit) s30.dayPass++;
    if (openHit) s30.openPass++;
    if (closeHit) s30.closePass++;
    if (totHit) s30.totPass++;
    if (jodiHit) s30.jodiPass++;

    if (i < 7) {
      s7.n++;
      if (dayHit) s7.dayPass++;
      if (openHit) s7.openPass++;
      if (closeHit) s7.closePass++;
      if (totHit) s7.totPass++;
      if (jodiHit) s7.jodiPass++;
    }
  }

  return { stats7d: s7, stats30d: s30 };
}

function computeMarketSnapshot(m) {
  const fullPath = path.join(REPO_ROOT, m.relPath);
  if (!fs.existsSync(fullPath)) return null;
  const chartJson = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const grid = chartJson.data;
  if (!Array.isArray(grid) || grid.length === 0) return null;
  const cols = chartJson.cols || m.cols;
  const mainMeta = MAIN_8_MAP.get(m.name) || null;
  const tradingCols = mainMeta ? mainMeta.tradingCols : m.tradingCols || cols;

  const latestCell = findLatestNumericCell(grid, cols);
  let latest = null;
  if (latestCell) {
    const preGrid = cloneGrid(grid);
    if (!preGrid[latestCell.r]) preGrid[latestCell.r] = [];
    preGrid[latestCell.r][latestCell.c] = { val: '' };
    const pre = computePositionStrictJodiPrediction({
      grid: preGrid,
      cols,
      chartName: m.name,
      targetRow: latestCell.r + 1,
      targetCol: latestCell.c + 1,
      useLiveOpen: false
    });
    const val = latestCell.val;
    if (val.length === 1) {
      const o = parseInt(val, 10);
      latest = {
        row: latestCell.r + 1,
        col: latestCell.c + 1,
        c: latestCell.c,
        day: DAYS[latestCell.c] || `C${latestCell.c + 1}`,
        val,
        preOpens: packDigits(pre.topOpens),
        openHit: expand4(pre.topOpens).has(o),
        preML: packMarketML(pre.confidenceInfo),
        preOpenML: packSideML(pre.confidenceInfo?.openML),
        preCloseML: packSideML(pre.confidenceInfo?.closeML)
      };
    } else {
      const o = parseInt(val[0], 10);
      const cl = parseInt(val[1], 10);
      const pt = calculatePlusTotal(o, cl);
      const preTotals = (pre.topPlusTotals || []).slice(0, 2).map((x) => x.digit);
      const preJodis = (pre.top6 || (pre.top10 || pre.top8 || pre.top3 || []).slice(0, 6)).map((x) => x.jodi);
      latest = {
        row: latestCell.r + 1,
        col: latestCell.c + 1,
        c: latestCell.c,
        day: DAYS[latestCell.c] || `C${latestCell.c + 1}`,
        val,
        preOpens: packDigits(pre.topOpens),
        preCloses: packDigits(pre.topCloses),
        preTotals,
        preJodis,
        openHit: expand4(pre.topOpens).has(o),
        closeHit: expand4(pre.topCloses).has(cl),
        totHit: preTotals.includes(pt),
        jodiHit: preJodis.includes(val),
        jSharp: Boolean(pre.jodiSharpInfo?.isSharp),
        preML: packMarketML(pre.confidenceInfo),
        preOpenML: packSideML(pre.confidenceInfo?.openML),
        preCloseML: packSideML(pre.confidenceInfo?.closeML)
      };
    }
  }

  const nextTarget = findNextTarget(grid, cols);
  const useLiveOpen = /^\d$/.test(nextTarget.val);
  const nextPred = computePositionStrictJodiPrediction({
    grid,
    cols,
    chartName: m.name,
    targetRow: nextTarget.rowNum,
    targetCol: nextTarget.colNum,
    useLiveOpen: false
  });

  const next = nextPred.empty
    ? null
    : {
        row: nextTarget.rowNum,
        col: nextTarget.colNum,
        c: nextTarget.c,
        day: DAYS[nextTarget.c] || `C${nextTarget.colNum}`,
        liveOpen: useLiveOpen ? nextTarget.val : null,
        openHit: useLiveOpen && latest && latest.val.length === 1 ? latest.openHit : null,
        topOpens: packDigits(nextPred.topOpens),
        topCloses: packDigits(nextPred.topCloses),
        topTotals: (nextPred.topPlusTotals || []).slice(0, 2).map((x) => x.digit),
        top3Jodis: (nextPred.top6 || (nextPred.top10 || nextPred.top8 || nextPred.top3 || []).slice(0, 6)).map((x) => x.jodi),
        top6Jodis: (nextPred.top6 || (nextPred.top10 || nextPred.top8 || nextPred.top3 || []).slice(0, 6)).map((x) => x.jodi),
        top8Jodis: (nextPred.top6 || (nextPred.top10 || nextPred.top8 || nextPred.top3 || []).slice(0, 6)).map((x) => x.jodi),
        top10Jodis: (nextPred.top6 || (nextPred.top10 || nextPred.top8 || nextPred.top3 || []).slice(0, 6)).map((x) => x.jodi),
        jSharp: Boolean(nextPred.jodiSharpInfo?.isSharp),
        jMass: nextPred.jodiSharpInfo?.massPct ?? null,
        ml: packMarketML(nextPred.confidenceInfo),
        openML: packSideML(nextPred.confidenceInfo?.openML),
        closeML: packSideML(nextPred.confidenceInfo?.closeML)
      };

  const rolling = mainMeta ? computeRollingStats(grid, cols, m.name, 30) : { stats7d: null, stats30d: null };

  return {
    name: m.name,
    core: Boolean(m.core),
    major: Boolean(mainMeta || m.major),
    mainRank: mainMeta ? mainMeta.rank : null,
    openTime: mainMeta ? mainMeta.openTime : null,
    closeTime: mainMeta ? mainMeta.closeTime : null,
    cols,
    tradingCols,
    updatedAt: chartJson.updatedAt || null,
    lastHolidayCol: findLastHolidayCol(grid, cols),
    latest,
    next,
    stats7d: rolling.stats7d,
    stats30d: rolling.stats30d
  };
}

function buildSnapshotObject() {
  const markets = {};
  let count = 0;
  for (const m of ALL_MARKETS) {
    const snap = computeMarketSnapshot(m);
    if (snap) {
      markets[m.name] = snap;
      count++;
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    count,
    mainOrder: MAIN_ORDER,
    markets
  };
}

function writeSnapshot() {
  const t0 = Date.now();
  const payload = buildSnapshotObject();
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(payload) + '\n', 'utf8');
  const kb = (fs.statSync(SNAPSHOT_PATH).size / 1024).toFixed(1);
  const secs = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`[telegram_notify] Snapshot written: ${SNAPSHOT_PATH} (${payload.count} markets, ${kb} KB, ${secs}s).`);
  return payload;
}

function buildMainKeyboard(refreshRef = 'ref:today') {
  return {
    inline_keyboard: [
      [
        { text: '🔄 Refresh', callback_data: refreshRef },
        { text: '📈 Score', callback_data: 'act:score' },
        { text: '📉 Stats', callback_data: 'act:stats' }
      ],
      [
        { text: 'Karnataka Day', callback_data: 'mkt:KARNATAKA DAY' },
        { text: 'Sridevi', callback_data: 'mkt:SRIDEVI' }
      ],
      [
        { text: 'Time Bazar', callback_data: 'mkt:TIME BAZAR' },
        { text: 'Kalyan', callback_data: 'mkt:KALYAN' }
      ],
      [
        { text: 'Sridevi Night', callback_data: 'mkt:SRIDEVI NIGHT' },
        { text: 'Kalyan Night', callback_data: 'mkt:KALYAN NIGHT' }
      ],
      [
        { text: 'Rajdhani Night', callback_data: 'mkt:RAJADHANI NIGHT' },
        { text: 'Main Bazar', callback_data: 'mkt:MAIN BAZAR' }
      ]
    ]
  };
}

function buildTodayMasterMessage(snapshot, istInfo) {
  const header = [
    `☀️ <b>${toBigText('JWALA TODAY')}</b>`,
    `📅 <b>${toBigText(`${istInfo.dayFull} • ${istInfo.dateLabel}`)}</b>`,
    '<i>Main 8 Markets (Morning → Night)</i>'
  ].join('\n');

  const activeBlocks = [];
  const closedNames = [];
  let passed = 0;
  let completed = 0;
  let waiting = 0;

  for (const g of MAIN_8_GAMES) {
    const snap = snapshot.markets[g.name];
    if (!snap) continue;
    const state = resolveTodayState(snap, istInfo);
    const num = toKeycap(g.rank);
    const bigName = toBigText(g.name);

    if (state.status === 'CLOSED') {
      closedNames.push(g.name);
      continue;
    }

    if (state.status === 'HOLIDAY') {
      activeBlocks.push(`<blockquote><b>${num} ${bigName}</b>\n⭐ <b>HOLIDAY (**)</b></blockquote>`);
      continue;
    }

    if (state.status === 'DONE' && snap.latest) {
      const l = snap.latest;
      completed++;
      const dayHit = Boolean(l.openHit || l.closeHit);
      if (dayHit) passed++;
      const badge = l.openHit && l.closeHit ? '🔥🔥 BOTH' : dayHit ? '🔥 PASS' : '❌ FAIL';
      activeBlocks.push(
        [
          `<blockquote><b>${num} ${bigName}</b>`,
          `✅ <b>${fmtKeycapJodi(l.val)}</b>  •  <b>${badge}</b>`,
          '',
          `🟢 <b>Open:</b> ${fmtOneLineDigits(l.preOpens)} ${l.openHit ? '🔥' : '❌'}${fmtSideVerdict(l.preOpenML, true)}`,
          `🔵 <b>Close:</b> ${fmtOneLineDigits(l.preCloses)} ${l.closeHit ? '🔥' : '❌'}${fmtSideVerdict(l.preCloseML, true)}`,
          '',
          `🟡 <b>Total:</b> <b>${l.preTotals.join(' · ')}</b> ${l.totHit ? '🔥' : '❌'}`,
          `🎯 <b>Jodi (Top 6):</b> <b>${l.preJodis.join(' · ')}</b> ${l.jodiHit ? '🔥🔥' : '❌'}</blockquote>`
        ].join('\n')
      );
      continue;
    }

    if (state.status === 'LIVE_OPEN' && snap.next) {
      waiting++;
      const n = snap.next;
      const openHit =
        typeof n.openHit === 'boolean'
          ? n.openHit
          : snap.latest && snap.latest.val.length === 1
          ? snap.latest.openHit
          : null;
      const openBadge = openHit === null ? '' : openHit ? ' (🔥 PASS)' : ' (❌ Miss)';
      const origOpenLine =
        Array.isArray(n.topOpens) && n.topOpens.length > 0 && openHit !== null
          ? [`🟢 <b>Open:</b> ${fmtOneLineDigits(n.topOpens)} ${openHit ? '🔥' : '❌'}${fmtSideVerdict(n.openML || snap.latest?.preOpenML, true)}`]
          : [];
      activeBlocks.push(
        [
          `<blockquote><b>${num} ${bigName}</b>`,
          `🔓 <b>OPEN: ${toKeycap(n.liveOpen)}</b>${openBadge}`,
          ...origOpenLine,
          '⏳ <b>WAITING FOR CLOSE</b>',
          '',
          `🔵 <b>${toBigText('CLOSE')}</b>${fmtSideVerdict(n.closeML || snap.latest?.preCloseML)}`,
          fmtBigDigits(n.topCloses),
          '',
          `🟡 <b>Total:</b> <b>${n.topTotals.join(' · ')}</b>`,
          `🎯 <b>Jodi (Top 6)${n.jSharp ? ' • 🔥 SHARP' : ''}:</b> <b>${(n.top6Jodis || n.top10Jodis || n.top8Jodis || n.top3Jodis || []).join(' · ')}</b></blockquote>`
        ].join('\n')
      );
      continue;
    }

    // WAITING
    waiting++;
    const n = snap.next;
    if (n) {
      activeBlocks.push(
        [
          `<blockquote><b>${num} ${bigName}</b>`,
          `<i>${g.openTime} • ⏳ WAITING</i>${fmtSideVerdict(n.ml, true)}`,
          '',
          `🟢 <b>${toBigText('OPEN')}</b>${fmtSideVerdict(n.openML)}`,
          fmtBigDigits(n.topOpens),
          '',
          `🔵 <b>${toBigText('CLOSE')}</b>${fmtSideVerdict(n.closeML)}`,
          fmtBigDigits(n.topCloses),
          '',
          `🟡 <b>Total:</b> <b>${n.topTotals.join(' · ')}</b>`,
          `🎯 <b>Jodi (Top 6)${n.jSharp ? ' • 🔥 SHARP' : ''}:</b> <b>${(n.top6Jodis || n.top10Jodis || n.top8Jodis || n.top3Jodis || []).join(' · ')}</b></blockquote>`
        ].join('\n')
      );
    } else {
      activeBlocks.push(`<blockquote><b>${num} ${bigName}</b>\n<i>${g.openTime} • ⏳ WAITING</i></blockquote>`);
    }
  }

  const parts = [header, ...activeBlocks];
  if (closedNames.length > 0) {
    parts.push(
      `🔴 <b>${toBigText('CLOSED TODAY')} (${istInfo.dayFull})</b>\n• ${closedNames.join(' · ')} <i>(Next: Mon)</i>`
    );
  }
  const closedCount = closedNames.length;
  parts.push(
    `📊 <b>Progress:</b> ${passed}/${completed} Pass • ⏳ ${waiting} Wait${closedCount ? ` • 🔴 ${closedCount} Closed` : ''}`
  );
  return parts.join('\n\n');
}

function buildScoreboardMessage(snapshot, istInfo, isNightRecap = false) {
  const title = isNightRecap ? 'NIGHT RECAP' : 'LIVE SCOREBOARD';
  const lines = [
    `${isNightRecap ? '🌙' : '📈'} <b>${toBigText(title)} • ${toBigText(`${istInfo.dayFull}, ${istInfo.dateLabel}`)}</b>`,
    ''
  ];

  let passed = 0;
  let completed = 0;
  let openHits = 0;
  let closeHits = 0;
  let totHits = 0;
  let jodiHits = 0;
  let waiting = 0;
  let closed = 0;

  for (const g of MAIN_8_GAMES) {
    const snap = snapshot.markets[g.name];
    if (!snap) continue;
    const state = resolveTodayState(snap, istInfo);
    const num = toKeycap(g.rank);
    const name = `<b>${esc(g.name)}</b>`;

    if (state.status === 'CLOSED') {
      closed++;
      lines.push(`${num} ${name} — 🔴 Closed`);
      continue;
    }
    if (state.status === 'HOLIDAY') {
      lines.push(`${num} ${name} — ⭐ Holiday (**)`);
      continue;
    }
    if (state.status === 'DONE' && snap.latest) {
      const l = snap.latest;
      completed++;
      const dayHit = Boolean(l.openHit || l.closeHit);
      if (dayHit) passed++;
      if (l.openHit) openHits++;
      if (l.closeHit) closeHits++;
      if (l.totHit) totHits++;
      if (l.jodiHit) jodiHits++;
      const tag = l.openHit && l.closeHit ? '🔥🔥 BOTH' : dayHit ? '🔥 PASS' : '❌ FAIL';
      lines.push(
        `${num} ${name} — <b>${l.val}</b> • ${tag}\n` +
          `  <i>Open:${l.openHit ? '🔥' : '❌'}  Close:${l.closeHit ? '🔥' : '❌'}</i>\n` +
          `  <i>Total:${l.totHit ? '🔥' : '❌'}  Jodi:${l.jodiHit ? '🔥' : '❌'}</i>`
      );
      continue;
    }
    if (state.status === 'LIVE_OPEN' && snap.next) {
      waiting++;
      const openHit = snap.latest && snap.latest.val.length === 1 ? snap.latest.openHit : null;
      const oBadge = openHit === null ? '' : openHit ? '🔥' : '❌';
      lines.push(`${num} ${name} — 🔓 Open <b>${snap.next.liveOpen}</b> ${oBadge} • ⏳ Close`);
      continue;
    }
    waiting++;
    lines.push(`${num} ${name} — ⏳ Waiting <i>(${g.openTime})</i>`);
  }

  lines.push('');
  lines.push(
    `<blockquote>📊 <b>${toBigText('SUMMARY')}</b>\n` +
      `Day Pass: <b>${passed}/${completed}</b> (${pct(passed, completed)}%)\n` +
      `Open: <b>${openHits}/${completed}</b>  |  Close: <b>${closeHits}/${completed}</b>\n` +
      `Totals: <b>${totHits}/${completed}</b>  |  Jodi: <b>${jodiHits}/${completed}</b>\n` +
      `⏳ Waiting: <b>${waiting}</b>  |  🔴 Closed: <b>${closed}</b></blockquote>`
  );
  return lines.join('\n');
}

function buildCompactScoreBlock(snapshot, istInfo) {
  const rows = [];
  let passed = 0;
  let completed = 0;
  let waiting = 0;

  for (const g of MAIN_8_GAMES) {
    const snap = snapshot.markets[g.name];
    if (!snap) continue;
    const state = resolveTodayState(snap, istInfo);
    if (state.status === 'CLOSED') {
      rows.push(`🔴 ${g.short}: Closed`);
    } else if (state.status === 'HOLIDAY') {
      rows.push(`⭐ ${g.short}: **`);
    } else if (state.status === 'DONE' && snap.latest) {
      completed++;
      const hit = Boolean(snap.latest.openHit || snap.latest.closeHit);
      if (hit) passed++;
      rows.push(`${hit ? '🔥' : '❌'} ${g.short}: <b>${snap.latest.val}</b>`);
    } else if (state.status === 'LIVE_OPEN' && snap.next) {
      waiting++;
      rows.push(`🔓 ${g.short}: Open ${snap.next.liveOpen}`);
    } else {
      waiting++;
      rows.push(`⏳ ${g.short}: ${g.openTime}`);
    }
  }

  return [
    `<blockquote>📊 <b>${toBigText('TODAY SCOREBOARD')}</b>  <i>(${passed}/${completed} Passed • ${waiting} Waiting)</i>`,
    ...rows,
    '</blockquote>'
  ].join('\n');
}

function buildSingleMarketCard(snap, istInfo) {
  const state = resolveTodayState(snap, istInfo);
  const timeRange = snap.openTime && snap.closeTime ? `<i>${snap.openTime} – ${snap.closeTime}</i>` : '';
  const blocks = [];

  const headerLines = [
    `<b>📌 ${toBigText(snap.name)}</b>`,
    `<b>📅 ${toBigText(`${istInfo.dayFull} • ${istInfo.dateLabel}`)}</b>`,
    ...(timeRange ? [timeRange] : [])
  ];

  const l = snap.latest;
  const n = snap.next;

  if (state.status === 'WAITING' && n) {
    blocks.push(
      [
        '<blockquote>' + headerLines.join('\n'),
        `⏳ <b>WAITING FOR RESULT</b>${fmtSideVerdict(n.ml)}`,
        '',
        `🟢 <b>${toBigText('OPEN')}</b>${fmtSideVerdict(n.openML)}`,
        fmtBigDigits(n.topOpens),
        '',
        `🔵 <b>${toBigText('CLOSE')}</b>${fmtSideVerdict(n.closeML)}`,
        fmtBigDigits(n.topCloses),
        '',
        `🟡 <b>Total:</b> <b>${n.topTotals.join(' · ')}</b>`,
        `🎯 <b>Jodi (Top 6)${n.jSharp ? ' • 🔥 SHARP' : ''}:</b> <b>${(n.top6Jodis || n.top10Jodis || n.top8Jodis || n.top3Jodis || []).join(' · ')}</b></blockquote>`
      ].join('\n')
    );
  } else if (state.status === 'LIVE_OPEN' && n) {
    const openHit =
      typeof n.openHit === 'boolean' ? n.openHit : l && l.val.length === 1 ? l.openHit : null;
    const oBadge = openHit === null ? '' : openHit ? ' (🔥 PASS)' : ' (❌ Miss)';
    const origOpenLine =
      Array.isArray(n.topOpens) && n.topOpens.length > 0 && openHit !== null
        ? [`🟢 <b>Open:</b> ${fmtOneLineDigits(n.topOpens)} ${openHit ? '🔥' : '❌'}${fmtSideVerdict(n.openML || l?.preOpenML, true)}`]
        : [];
    blocks.push(
      [
        '<blockquote>' + headerLines.join('\n'),
        `🔓 <b>OPEN: ${toKeycap(n.liveOpen)}</b>${oBadge}`,
        ...origOpenLine,
        '⏳ <b>WAITING FOR CLOSE</b>',
        '',
        `🔵 <b>${toBigText('CLOSE')}</b>${fmtSideVerdict(n.closeML || l?.preCloseML)}`,
        fmtBigDigits(n.topCloses),
        '',
        `🟡 <b>Total:</b> <b>${n.topTotals.join(' · ')}</b>`,
        `🎯 <b>Jodi (Top 6)${n.jSharp ? ' • 🔥 SHARP' : ''}:</b> <b>${(n.top6Jodis || n.top10Jodis || n.top8Jodis || n.top3Jodis || []).join(' · ')}</b></blockquote>`
      ].join('\n')
    );
  } else if (state.status === 'DONE' && l) {
    const o = l.val[0];
    const cl = l.val[1];
    const pt = (Number(o) + Number(cl)) % 10;
    const badge = l.openHit && l.closeHit ? '🔥🔥 BOTH' : l.openHit || l.closeHit ? '🔥 PASS' : '❌ FAIL';
    blocks.push(
      [
        '<blockquote>' + headerLines.join('\n'),
        `✅ <b>${fmtKeycapJodi(l.val)}</b>  •  <b>${badge}</b>`,
        `<i>Open ${o} · Close ${cl} · Total ${pt}</i>`,
        '',
        `🟢 <b>Open:</b> ${fmtOneLineDigits(l.preOpens)} ${l.openHit ? '🔥' : '❌'}${fmtSideVerdict(l.preOpenML, true)}`,
        `🔵 <b>Close:</b> ${fmtOneLineDigits(l.preCloses)} ${l.closeHit ? '🔥' : '❌'}${fmtSideVerdict(l.preCloseML, true)}`,
        '',
        `🟡 <b>Total:</b> <b>${l.preTotals.join(' · ')}</b> ${l.totHit ? '🔥' : '❌'}`,
        `🎯 <b>Jodi (Top 6):</b> <b>${l.preJodis.join(' · ')}</b> ${l.jodiHit ? '🔥🔥' : '❌'}</blockquote>`
      ].join('\n')
    );
    if (n) {
      blocks.push(
        [
          `<blockquote>⏭ <b>${toBigText(`NEXT ${n.day.toUpperCase()}`)}</b>${fmtSideVerdict(n.ml, true)}`,
          '',
          `🟢 <b>${toBigText('OPEN')}</b>${fmtSideVerdict(n.openML)}`,
          fmtBigDigits(n.topOpens),
          '',
          `🔵 <b>${toBigText('CLOSE')}</b>${fmtSideVerdict(n.closeML)}`,
          fmtBigDigits(n.topCloses),
          '',
          `🟡 <b>Total:</b> <b>${n.topTotals.join(' · ')}</b>`,
          `🎯 <b>Jodi (Top 6)${n.jSharp ? ' • 🔥 SHARP' : ''}:</b> <b>${(n.top6Jodis || n.top10Jodis || n.top8Jodis || n.top3Jodis || []).join(' · ')}</b></blockquote>`
        ].join('\n')
      );
    }
  } else if (state.status === 'CLOSED') {
    blocks.push(
      [
        '<blockquote>' + headerLines.join('\n'),
        `🔴 <b>${toBigText('CLOSED TODAY')} (${istInfo.dayFull})</b>`,
        ...(n
          ? [
              '',
              `⏭ <b>${toBigText(`NEXT ${n.day.toUpperCase()}`)}</b>${fmtSideVerdict(n.ml, true)}`,
              '',
              `🟢 <b>${toBigText('OPEN')}</b>${fmtSideVerdict(n.openML)}`,
              fmtBigDigits(n.topOpens),
              '',
              `🔵 <b>${toBigText('CLOSE')}</b>${fmtSideVerdict(n.closeML)}`,
              fmtBigDigits(n.topCloses),
              '',
              `🟡 <b>Total:</b> <b>${n.topTotals.join(' · ')}</b>`,
              `🎯 <b>Jodi (Top 6)${n.jSharp ? ' • 🔥 SHARP' : ''}:</b> <b>${(n.top6Jodis || n.top10Jodis || n.top8Jodis || n.top3Jodis || []).join(' · ')}</b>`
            ]
          : []),
        '</blockquote>'
      ].join('\n')
    );
  } else {
    blocks.push(`<blockquote>${headerLines.join('\n')}\n⭐ <b>HOLIDAY TODAY (**)</b></blockquote>`);
  }

  // Compact previous result footnote when not already shown as today's result
  if (l && state.status !== 'DONE') {
    const prevTxt =
      l.val.length === 1
        ? `Open ${l.openHit ? '🔥' : '❌'}`
        : `Open ${l.openHit ? '🔥' : '❌'} / Close ${l.closeHit ? '🔥' : '❌'}`;
    blocks.push(`🕘 <i>Prev ${l.day}: <b>${l.val}</b> • ${prevTxt}</i>`);
  }

  if (snap.stats7d && snap.stats7d.n > 0 && snap.stats30d && snap.stats30d.n > 0) {
    const s7 = snap.stats7d;
    const s30 = snap.stats30d;
    blocks.push(
      `📈 <i>Recent: 7d ${s7.dayPass}/${s7.n} (${pct(s7.dayPass, s7.n)}%) • 30d ${s30.dayPass}/${s30.n} (${pct(s30.dayPass, s30.n)}%)</i>`
    );
  }

  return blocks.join('\n\n');
}

function buildUpdateMessage(marketName, grid, cols, r, c, val, prevVal = '', snapshot = null, istInfo = null) {
  const day = DAYS[c] || `Col ${c + 1}`;
  const info = istInfo || getISTDateInfo(0);

  const preGrid = cloneGrid(grid);
  if (!preGrid[r]) preGrid[r] = [];
  preGrid[r][c] = { val: '' };

  const prePred = computePositionStrictJodiPrediction({
    grid: preGrid,
    cols,
    chartName: marketName,
    targetRow: r + 1,
    targetCol: c + 1,
    useLiveOpen: false
  });

  const blocks = [];
  const head = [
    `<b>📌 ${toBigText(marketName)}</b>`,
    `<b>📅 ${toBigText(`${info.dayFull} • ${info.dateLabel}`)}</b>`,
    `<i>Wk #${r + 1} ${day}</i>`
  ];

  const preOpenML = packSideML(prePred.confidenceInfo?.openML);
  const preCloseML = packSideML(prePred.confidenceInfo?.closeML);

  if (val.length === 1) {
    const openDigit = parseInt(val, 10);
    const openHit = expand4(prePred.topOpens).has(openDigit);
    const lines = [
      '<blockquote>' + head.join('\n'),
      `🔓 <b>OPEN: ${toKeycap(val)}</b> ${openHit ? '(🔥 PASS)' : '(❌ Miss)'}`,
      `🟢 <b>Open:</b> ${fmtOneLineDigits(packDigits(prePred.topOpens))} ${openHit ? '🔥' : '❌'}${fmtSideVerdict(preOpenML, true)}`,
      '⏳ <b>WAITING FOR CLOSE</b>'
    ];
    if (!prePred.empty) {
      lines.push('');
      lines.push(`🔵 <b>${toBigText('CLOSE')}</b>${fmtSideVerdict(preCloseML)}`);
      lines.push(fmtBigDigits(prePred.topCloses));
      lines.push('');
      lines.push(`🟡 <b>Total:</b> ${fmtTotals(prePred.topPlusTotals)}`);
      lines.push(`🎯 <b>Jodi (Top 6)${prePred.jodiSharpInfo?.isSharp ? ' • 🔥 SHARP' : ''}:</b> ${fmtJodis(prePred.top6 || (prePred.top10 || prePred.top8 || prePred.top3 || []).slice(0, 6))}`);
    }
    lines.push('</blockquote>');
    blocks.push(lines.join('\n'));
  } else {
    const o = parseInt(val[0], 10);
    const cl = parseInt(val[1], 10);
    const pt = calculatePlusTotal(o, cl);
    const openHit = expand4(prePred.topOpens).has(o);
    const closeHit = expand4(prePred.topCloses).has(cl);
    const top2Totals = (prePred.topPlusTotals || []).slice(0, 2).map((x) => x.digit);
    const totHit = top2Totals.includes(pt);
    const top6Jodis = (prePred.top6 || (prePred.top10 || prePred.top8 || prePred.top3 || []).slice(0, 6)).map((x) => x.jodi);
    const jodiHit = top6Jodis.includes(val);
    const statusTxt =
      openHit && closeHit ? '🔥🔥 BOTH' : openHit || closeHit ? '🔥 PASS' : '❌ FAIL';

    const lines = [
      '<blockquote>' + head.join('\n'),
      `✅ <b>${fmtKeycapJodi(val)}</b>  •  <b>${statusTxt}</b>`,
      `<i>O:${o} C:${cl} • +T:${pt}</i>`,
      '',
      `🟢 <b>Open:</b> ${fmtOneLineDigits(packDigits(prePred.topOpens))} ${openHit ? '🔥' : '❌'}${fmtSideVerdict(preOpenML, true)}`,
      `🔵 <b>Close:</b> ${fmtOneLineDigits(packDigits(prePred.topCloses))} ${closeHit ? '🔥' : '❌'}${fmtSideVerdict(preCloseML, true)}`,
      '',
      `🟡 <b>Total:</b> ${fmtTotals(prePred.topPlusTotals)} ${totHit ? '🔥' : '❌'}`,
      `🎯 <b>Jodi (Top 6):</b> ${fmtJodis(prePred.top6 || (prePred.top10 || prePred.top8 || prePred.top3 || []).slice(0, 6))} ${jodiHit ? '🔥🔥' : '❌'}</blockquote>`
    ];
    blocks.push(lines.join('\n'));

    const next = findNextTarget(grid, cols);
    const nextPred = computePositionStrictJodiPrediction({
      grid,
      cols,
      chartName: marketName,
      targetRow: next.rowNum,
      targetCol: next.colNum,
      useLiveOpen: /^\d$/.test(next.val)
    });
    if (!nextPred.empty) {
      const nextDay = DAYS[next.c] || `Col ${next.colNum}`;
      const nextML = packMarketML(nextPred.confidenceInfo);
      const nextOpenML = packSideML(nextPred.confidenceInfo?.openML);
      const nextCloseML = packSideML(nextPred.confidenceInfo?.closeML);
      blocks.push(
        [
          `<blockquote>⏭ <b>${toBigText(`NEXT ${nextDay.toUpperCase()}`)}</b>${fmtSideVerdict(nextML, true)}`,
          ...(!next.val ? ['', `🟢 <b>${toBigText('OPEN')}</b>${fmtSideVerdict(nextOpenML)}`, fmtBigDigits(nextPred.topOpens)] : []),
          '',
          `🔵 <b>${toBigText('CLOSE')}</b>${fmtSideVerdict(nextCloseML)}`,
          fmtBigDigits(nextPred.topCloses),
          '',
          `🟡 <b>Total:</b> ${fmtTotals(nextPred.topPlusTotals)}`,
          `🎯 <b>Jodi (Top 6)${nextPred.jodiSharpInfo?.isSharp ? ' • 🔥 SHARP' : ''}:</b> ${fmtJodis(nextPred.top6 || (nextPred.top10 || nextPred.top8 || nextPred.top3 || []).slice(0, 6))}</blockquote>`
        ].join('\n')
      );
    }
  }

  if (snapshot) {
    blocks.push(buildCompactScoreBlock(snapshot, info));
  }

  return blocks.join('\n\n');
}

function loadHeadJson(relPath) {
  try {
    const raw = execFileSync('git', ['show', `HEAD:${relPath}`], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function sendTelegram(token, chatId, htmlText, replyMarkup = null) {
  const body = {
    chat_id: chatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true
  };
  if (replyMarkup) body.reply_markup = replyMarkup;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const json = await res.json();
  if (!res.ok || !json.ok) {
    throw new Error(`Telegram sendMessage failed: ${json.description || res.status}`);
  }
  return json.result;
}

async function setupCommands(token) {
  const commands = [
    { command: 'today', description: 'Today Main 8 markets (Morning to Night)' },
    { command: 'score', description: 'Live today pass/fail scoreboard' },
    { command: 'stats', description: '7-day & 30-day accuracy stats (Main 8)' },
    { command: 'karnatakaday', description: 'Karnataka Day card (10:05 AM)' },
    { command: 'sridevi', description: 'Sridevi card (11:35 AM)' },
    { command: 'timebazar', description: 'Time Bazar card (01:00 PM)' },
    { command: 'kalyan', description: 'Kalyan card (03:45 PM)' },
    { command: 'sridevinight', description: 'Sridevi Night card (07:00 PM)' },
    { command: 'kalyannight', description: 'Kalyan Night card (09:25 PM)' },
    { command: 'rajdhaninight', description: 'Rajadhani Night card (09:30 PM)' },
    { command: 'mainbazar', description: 'Main Bazar card (09:40 PM)' },
    { command: 'charts', description: 'List all 31 supported charts' }
  ];
  const res = await fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ commands })
  });
  const json = await res.json();
  if (!res.ok || !json.ok) {
    throw new Error(`Telegram setMyCommands failed: ${json.description || res.status}`);
  }
  console.log(`[telegram_notify] Registered ${commands.length} bot slash commands.`);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');

  // Snapshot-only mode (no Telegram token required)
  if (args.includes('--write-snapshot')) {
    writeSnapshot();
    return;
  }

  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();

  if (args.includes('--setup-commands')) {
    if (!token) {
      console.log('[telegram_notify] Missing TELEGRAM_BOT_TOKEN for --setup-commands.');
      return;
    }
    await setupCommands(token);
    return;
  }

  if (args.includes('--morning')) {
    const snap = buildSnapshotObject();
    const msg = buildTodayMasterMessage(snap, getISTDateInfo(0));
    if (dryRun) {
      console.log(`[DRY-RUN morning] length=${msg.length}`);
      console.log(msg);
      return;
    }
    if (!token || !chatId) {
      console.log('[telegram_notify] Missing token/chatId for --morning.');
      return;
    }
    await sendTelegram(token, chatId, msg, buildMainKeyboard());
    console.log(`[telegram_notify] Morning Master Card sent (${msg.length} chars).`);
    return;
  }

  if (args.includes('--recap') || args.includes('--score')) {
    const isRecap = args.includes('--recap');
    const snap = buildSnapshotObject();
    const istInfo = getISTDateInfo(isRecap ? -4 : 0);
    const msg = buildScoreboardMessage(snap, istInfo, isRecap);
    if (dryRun) {
      console.log(`[DRY-RUN ${isRecap ? 'recap' : 'score'}] length=${msg.length}`);
      console.log(msg);
      return;
    }
    if (!token || !chatId) {
      console.log(`[telegram_notify] Missing token/chatId for --${isRecap ? 'recap' : 'score'}.`);
      return;
    }
    await sendTelegram(token, chatId, msg, buildMainKeyboard());
    console.log(`[telegram_notify] ${isRecap ? 'Night Recap' : 'Live Scoreboard'} sent (${msg.length} chars).`);
    return;
  }

  if (args.includes('--welcome')) {
    if (!token || !chatId) {
      console.log('[telegram_notify] Missing token/chatId for --welcome.');
      return;
    }
    const msg = [
      `🔥 <b>${toBigText('JWALA LIVE BOT READY')}</b>`,
      '',
      'Works <b>24/7 even when your PC &amp; phone are offline</b>.',
      '• <b>9:15 AM IST</b> — Morning Master Card (Main 8 games, serial order)',
      '• <b>Live Results</b> — Auto-posts Open/Close/Jodi + running scoreboard',
      '• <b>12:15 AM IST</b> — Night Final Recap',
      '',
      '<code>/today</code> • <code>/score</code> • <code>/stats</code> • <code>/charts</code>'
    ].join('\n');
    await sendTelegram(token, chatId, msg, buildMainKeyboard());
    console.log('[telegram_notify] Welcome message sent.');
    return;
  }

  const chartFlagIdx = args.indexOf('--chart');
  if (chartFlagIdx !== -1 && args[chartFlagIdx + 1]) {
    const reqName = args[chartFlagIdx + 1].trim().toUpperCase();
    const m = ALL_MARKETS.find((x) => x.name === reqName);
    if (!m) {
      console.error(`[telegram_notify] Unknown chart: ${reqName}`);
      process.exit(1);
    }
    const snap = buildSnapshotObject();
    const mSnap = snap.markets[m.name];
    if (!mSnap) {
      console.error(`[telegram_notify] Snapshot missing for ${m.name}`);
      process.exit(1);
    }
    const msg = buildSingleMarketCard(mSnap, getISTDateInfo(0));
    if (dryRun) {
      console.log(`[DRY-RUN chart ${m.name}] length=${msg.length}`);
      console.log(msg);
      return;
    }
    if (!token || !chatId) {
      console.log('[telegram_notify] Missing token/chatId for --chart.');
      return;
    }
    await sendTelegram(token, chatId, msg, buildMainKeyboard());
    console.log(`[telegram_notify] Sent big-font card for ${m.name} (${msg.length} chars).`);
    return;
  }

  // Default: Auto-Sync Mode — ALWAYS refresh latest_predictions.json for all 31 markets,
  // then broadcast live diffs ONLY for the 8 Main Games.
  const snapshot = writeSnapshot();

  if (!token || !chatId) {
    console.log('[telegram_notify] TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set — snapshot saved, skipping alerts.');
    return;
  }

  const istInfo = getISTDateInfo(0);
  let sentCount = 0;
  for (const m of MAIN_8_GAMES) {
    const filePath = path.join(REPO_ROOT, m.relPath);
    if (!fs.existsSync(filePath)) continue;
    const prevJson = loadHeadJson(m.relPath);
    if (!prevJson || !Array.isArray(prevJson.data)) continue;
    const curJson = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(curJson.data)) continue;

    const cols = curJson.cols || m.cols;
    const startR = Math.max(0, prevJson.data.length - 2);
    const changes = [];

    for (let r = startR; r < curJson.data.length; r++) {
      const curRow = curJson.data[r] || [];
      const oldRow = prevJson.data[r] || [];
      for (let c = 0; c < Math.min(m.tradingCols, curRow.length); c++) {
        const curV = (curRow[c]?.val || '').toString().trim();
        const oldV = (oldRow[c]?.val || '').toString().trim();
        if (curV !== oldV && /^\d{1,2}$/.test(curV)) {
          changes.push({ r, c, val: curV, prevVal: oldV });
        }
      }
    }

    for (const ch of changes) {
      const msg = buildUpdateMessage(m.name, curJson.data, cols, ch.r, ch.c, ch.val, ch.prevVal, snapshot, istInfo);
      await sendTelegram(token, chatId, msg, buildMainKeyboard());
      sentCount++;
      console.log(`[telegram_notify] Broadcasted ${m.name} Wk #${ch.r + 1} C${ch.c + 1} (${ch.prevVal || 'empty'} -> ${ch.val}).`);
    }
  }
  console.log(`[telegram_notify] Done. Messages sent: ${sentCount}.`);
}

main().catch((err) => {
  console.error('[telegram_notify] Error:', err.message);
  process.exit(1);
});
