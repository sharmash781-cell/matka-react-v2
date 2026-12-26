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
  { name: 'KARNATAKA DAY', relPath: 'public/extra_charts/karnataka_day.json', cols: 7 },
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

function fmtTop3(arr = []) {
  return arr
    .map((x) => (x.role === 'CUT' ? `<b>${x.digit}</b><i>(c)</i>` : `<b>${x.digit}</b>`))
    .join(' · ');
}

function fmtTotals(arr = []) {
  return arr
    .slice(0, 2)
    .map((x) => `<b>${x.digit}</b>`)
    .join(' · ');
}

function fmtJodis(arr = []) {
  return arr
    .slice(0, 3)
    .map((x) => `<b>${x.jodi}</b>`)
    .join(' · ');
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

function computeMarketSnapshot(m) {
  const fullPath = path.join(REPO_ROOT, m.relPath);
  if (!fs.existsSync(fullPath)) return null;
  const chartJson = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const grid = chartJson.data;
  if (!Array.isArray(grid) || grid.length === 0) return null;
  const cols = chartJson.cols || m.cols;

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
        day: DAYS[latestCell.c] || `C${latestCell.c + 1}`,
        val,
        preOpens: packDigits(pre.topOpens),
        openHit: expand4(pre.topOpens).has(o)
      };
    } else {
      const o = parseInt(val[0], 10);
      const cl = parseInt(val[1], 10);
      const pt = calculatePlusTotal(o, cl);
      const preTotals = (pre.topPlusTotals || []).slice(0, 2).map((x) => x.digit);
      const preJodis = (pre.top3 || []).map((x) => x.jodi);
      latest = {
        row: latestCell.r + 1,
        col: latestCell.c + 1,
        day: DAYS[latestCell.c] || `C${latestCell.c + 1}`,
        val,
        preOpens: packDigits(pre.topOpens),
        preCloses: packDigits(pre.topCloses),
        preTotals,
        preJodis,
        openHit: expand4(pre.topOpens).has(o),
        closeHit: expand4(pre.topCloses).has(cl),
        totHit: preTotals.includes(pt),
        jodiHit: preJodis.includes(val)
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
    useLiveOpen
  });
  const next = nextPred.empty
    ? null
    : {
        row: nextTarget.rowNum,
        col: nextTarget.colNum,
        day: DAYS[nextTarget.c] || `C${nextTarget.colNum}`,
        liveOpen: useLiveOpen ? nextTarget.val : null,
        topOpens: useLiveOpen ? [] : packDigits(nextPred.topOpens),
        topCloses: packDigits(nextPred.topCloses),
        topTotals: (nextPred.topPlusTotals || []).slice(0, 2).map((x) => x.digit),
        top3Jodis: (nextPred.top3 || []).map((x) => x.jodi)
      };

  return {
    name: m.name,
    core: Boolean(m.core),
    major: Boolean(m.major),
    updatedAt: chartJson.updatedAt || null,
    latest,
    next
  };
}

function writeSnapshot() {
  const markets = {};
  let count = 0;
  for (const m of ALL_MARKETS) {
    const snap = computeMarketSnapshot(m);
    if (snap) {
      markets[m.name] = snap;
      count++;
    }
  }
  const payload = {
    generatedAt: new Date().toISOString(),
    count,
    markets
  };
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(payload) + '\n', 'utf8');
  const kb = (fs.statSync(SNAPSHOT_PATH).size / 1024).toFixed(1);
  console.log(`[telegram_notify] Snapshot written: ${SNAPSHOT_PATH} (${count} markets, ${kb} KB).`);
}

function buildUpdateMessage(marketName, grid, cols, r, c, val, prevVal = '') {
  const day = DAYS[c] || `Col ${c + 1}`;
  const isCloseUpgrade = /^\d$/.test(prevVal) && /^\d{2}$/.test(val);

  const preGrid = cloneGrid(grid);
  if (!preGrid[r]) preGrid[r] = [];
  preGrid[r][c] = isCloseUpgrade ? { val: prevVal } : { val: '' };

  const prePred = computePositionStrictJodiPrediction({
    grid: preGrid,
    cols,
    chartName: marketName,
    targetRow: r + 1,
    targetCol: c + 1,
    useLiveOpen: isCloseUpgrade
  });

  const lines = [];
  lines.push(`<b>📊 ${esc(marketName)}</b> — Wk #${r + 1} ${day}`);

  if (val.length === 1) {
    const openDigit = parseInt(val, 10);
    const openHit = expand4(prePred.topOpens).has(openDigit);
    lines.push(`LIVE OPEN: <b>${val}</b>`);
    lines.push(
      openHit
        ? `Open (4d): ${fmtTop3(prePred.topOpens)} → 🔥 <b>OPEN PASS!</b>`
        : `Open (4d): ${fmtTop3(prePred.topOpens)} → ❌ Miss`
    );

    const lockedPred = computePositionStrictJodiPrediction({
      grid,
      cols,
      chartName: marketName,
      targetRow: r + 1,
      targetCol: c + 1,
      useLiveOpen: true
    });
    if (!lockedPred.empty) {
      lines.push('');
      lines.push(`🔒 <b>Close Readout (Open ${val} Locked)</b>`);
      lines.push(`Close (Top 3): ${fmtTop3(lockedPred.topCloses)}`);
      lines.push(`Top 2 Totals: ${fmtTotals(lockedPred.topPlusTotals)}`);
      lines.push(`Top 3 Jodis: ${fmtJodis(lockedPred.top3)}`);
    }
    return lines.join('\n');
  }

  const o = parseInt(val[0], 10);
  const cl = parseInt(val[1], 10);
  const pt = calculatePlusTotal(o, cl);
  const openHit = isCloseUpgrade ? null : expand4(prePred.topOpens).has(o);
  const closeHit = expand4(prePred.topCloses).has(cl);
  const top2Totals = (prePred.topPlusTotals || []).slice(0, 2).map((x) => x.digit);
  const totHit = top2Totals.includes(pt);
  const top3Jodis = (prePred.top3 || []).map((x) => x.jodi);
  const jodiHit = top3Jodis.includes(val);

  lines.push(`RESULT: <b>${val}</b> (O:${o} C:${cl} • +T:${pt})`);
  if (!isCloseUpgrade) {
    lines.push(`Open (4d): ${fmtTop3(prePred.topOpens)} → ${openHit ? '🔥 <b>PASS</b>' : '❌ Miss'}`);
  } else {
    lines.push(`Open: <b>${o}</b> <i>(locked live)</i>`);
  }
  lines.push(`Close (4d): ${fmtTop3(prePred.topCloses)} → ${closeHit ? '🔥 <b>PASS</b>' : '❌ Miss'}`);
  lines.push(`Totals (Top 2): ${fmtTotals(prePred.topPlusTotals)} → ${totHit ? '🔥 <b>PASS</b>' : '❌ Miss'}`);
  lines.push(`Jodis (Top 3): ${fmtJodis(prePred.top3)} → ${jodiHit ? '🔥🔥 <b>EXACT JODI PASS!</b>' : '❌ Miss'}`);

  if (openHit && closeHit) {
    lines.push('Status: <b>🔥🔥 BOTH PASS!</b>');
  } else if (openHit || closeHit) {
    lines.push('Status: <b>🔥 PASS!</b>');
  } else {
    lines.push('Status: <b>❌ FAIL</b>');
  }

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
    lines.push('');
    lines.push(`⏭ <b>Next: Wk #${next.rowNum} ${nextDay}${next.val ? ` (Open ${next.val} Locked)` : ''}</b>`);
    if (!next.val) lines.push(`Open (Top 3): ${fmtTop3(nextPred.topOpens)}`);
    lines.push(`Close (Top 3): ${fmtTop3(nextPred.topCloses)}`);
    lines.push(`Top 2 Totals: ${fmtTotals(nextPred.topPlusTotals)}`);
    lines.push(`Top 3 Jodis: ${fmtJodis(nextPred.top3)}`);
  }

  return lines.join('\n');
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

async function sendTelegram(token, chatId, htmlText) {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    })
  });
  const json = await res.json();
  if (!res.ok || !json.ok) {
    throw new Error(`Telegram sendMessage failed: ${json.description || res.status}`);
  }
  return json.result;
}

async function main() {
  const args = process.argv.slice(2);

  // Snapshot-only mode (no Telegram token required)
  if (args.includes('--write-snapshot')) {
    writeSnapshot();
    return;
  }

  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();

  if (args.includes('--welcome')) {
    if (!token || !chatId) {
      console.log('[telegram_notify] Missing token/chatId for --welcome.');
      return;
    }
    const msg = [
      '🔥 <b>Jwala Live Bot is Connected!</b>',
      '',
      'Works <b>24/7 even when your PC &amp; phone are offline</b>.',
      '• Auto-posts every newly synced live Open/Close/Jodi result with honest Pass/Fail checks.',
      '• Type any chart name or command anytime for instant replies:',
      '',
      '<code>/today</code> — All 6 major markets snapshot',
      '<code>/sridevi</code> • <code>/timebazar</code> • <code>/milanday</code>',
      '<code>/kalyan</code> • <code>/sridevinight</code> • <code>/mainbazar</code>',
      '<code>/charts</code> — List all 31 supported charts',
      '',
      '<i>(Also works by just typing the chart name, e.g. <b>kalyan</b> or <b>tb</b>.)</i>'
    ].join('\n');
    await sendTelegram(token, chatId, msg);
    console.log('[telegram_notify] Welcome message sent.');
    return;
  }

  const chartFlagIdx = args.indexOf('--chart');
  if (chartFlagIdx !== -1 && args[chartFlagIdx + 1]) {
    if (!token || !chatId) {
      console.log('[telegram_notify] Missing token/chatId for --chart.');
      return;
    }
    const reqName = args[chartFlagIdx + 1].trim().toUpperCase();
    const m = ALL_MARKETS.find((x) => x.name === reqName);
    if (!m) {
      console.error(`[telegram_notify] Unknown chart: ${reqName}`);
      process.exit(1);
    }
    const json = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, m.relPath), 'utf8'));
    const cols = json.cols || m.cols;
    const latest = findLatestNumericCell(json.data, cols);
    if (!latest) {
      console.log(`[telegram_notify] No numeric cells in ${m.name}`);
      return;
    }
    const text = buildUpdateMessage(m.name, json.data, cols, latest.r, latest.c, latest.val, '');
    await sendTelegram(token, chatId, text);
    console.log(`[telegram_notify] Sent snapshot for ${m.name} (Wk #${latest.r + 1} C${latest.c + 1} = ${latest.val}).`);
    return;
  }

  // Default: Auto-Sync Mode — ALWAYS refresh latest_predictions.json first, then broadcast diffs
  writeSnapshot();

  if (!token || !chatId) {
    console.log('[telegram_notify] TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set — snapshot saved, skipping alerts.');
    return;
  }

  let sentCount = 0;
  for (const m of CORE_MARKETS) {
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
      const msg = buildUpdateMessage(m.name, curJson.data, cols, ch.r, ch.c, ch.val, ch.prevVal);
      await sendTelegram(token, chatId, msg);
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
