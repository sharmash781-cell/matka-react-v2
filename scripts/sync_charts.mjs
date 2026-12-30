import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(__dirname, '../src/data');

function resolveMarketPath(market) {
  return market.relPath ? path.join(REPO_ROOT, market.relPath) : path.join(DATA_DIR, market.file);
}

const TIMEOUT_MS = 12000;
const SK_CROSSCHECK_START_ISO = '2026-11-16';

const MARKETS = [
  {
    name: 'SRIDEVI',
    file: 'sridevi_preset.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/sridevi-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/sridevi-panel-chart' },
    liveOpenCheck: { marketLabel: 'SRIDEVI', primaryUrl: 'https://dpbossss.com/', crossUrl: 'https://dpboss.boston/' }
  },
  {
    name: 'SRIDEVI (PANA)',
    file: 'sridevi_pana_preset.json',
    kind: 'pana',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/sridevi-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/sridevi-panel-chart' }
  },
  {
    name: 'TIME BAZAR',
    file: 'time_bazar_preset.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 6,
    sundayHoliday: true,
    primary: { type: 'khabar', url: 'https://khabar.bet/time-bazar-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/timebazar-panel-chart' },
    liveOpenCheck: { marketLabel: 'TIME BAZAR', primaryUrl: 'https://dpbossss.com/', crossUrl: 'https://dpboss.boston/' }
  },
  {
    name: 'TIME BAZAR (PANA)',
    file: 'time_bazar_pana_preset.json',
    kind: 'pana',
    cols: 7,
    tradingCols: 6,
    sundayHoliday: true,
    primary: { type: 'khabar', url: 'https://khabar.bet/time-bazar-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/timebazar-panel-chart' }
  },
  {
    name: 'KALYAN',
    file: 'kalyan_preset.json',
    kind: 'jodi',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/kalyan-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/kalyan-panel-chart' },
    liveOpenCheck: { marketLabel: 'KALYAN', primaryUrl: 'https://dpbossss.com/', crossUrl: 'https://dpboss.boston/' }
  },
  {
    name: 'KALYAN (PANA)',
    file: 'kalyan_pana_preset.json',
    kind: 'pana',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/kalyan-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/kalyan-panel-chart' }
  },
  {
    name: 'SRIDEVI NIGHT',
    file: 'sridevi_night_preset.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/sridevi-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/sridevinight-panel-chart' },
    liveOpenCheck: { marketLabel: 'SRIDEVI NIGHT', primaryUrl: 'https://dpbossss.com/', crossUrl: 'https://dpboss.boston/' }
  },
  {
    name: 'SRIDEVI NIGHT (PANA)',
    file: 'sridevi_night_pana_preset.json',
    kind: 'pana',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/sridevi-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/sridevinight-panel-chart' }
  },
  {
    name: 'MAIN BAZAR',
    file: 'main_bazar_preset.json',
    kind: 'jodi',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/main-bazar-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/mainbazar-panel-chart' },
    liveOpenCheck: { marketLabel: 'MAIN BAZAR', primaryUrl: 'https://dpbossss.com/', crossUrl: 'https://dpboss.boston/' }
  },
  {
    name: 'MAIN BAZAR (PANA)',
    file: 'main_bazar_pana_preset.json',
    kind: 'pana',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/main-bazar-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/mainbazar-panel-chart' }
  },
  {
    name: 'RAJADHANI NIGHT',
    file: 'raja_dhani_night_preset.json',
    kind: 'jodi',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/rajdhani-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/rajdhaninight-panel-chart' },
    liveOpenCheck: { marketLabel: 'RAJDHANI NIGHT', primaryUrl: 'https://dpbossss.com/', crossUrl: 'https://dpboss.boston/' }
  },
  {
    name: 'RAJADHANI NIGHT (PANA)',
    file: 'raja_dhani_night_pana_preset.json',
    kind: 'pana',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/rajdhani-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/rajdhaninight-panel-chart' }
  },
  {
    name: 'MILAN DAYY',
    file: 'milan_dayy_preset.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 6,
    sundayHoliday: true,
    primary: { type: 'khabar', url: 'https://khabar.bet/milan-day-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/milanday-panel-chart' }
  },
  {
    name: 'MILAN DAYY (PANA)',
    file: 'milan_dayy_pana_preset.json',
    kind: 'pana',
    cols: 7,
    tradingCols: 6,
    sundayHoliday: true,
    primary: { type: 'khabar', url: 'https://khabar.bet/milan-day-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/milanday-panel-chart' }
  },
  {
    name: 'MILAN NIGHTT',
    file: 'milan_nightt_preset.json',
    kind: 'jodi',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/milan-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/milannight-panel-chart' }
  },
  {
    name: 'MILAN NIGHTT (PANA)',
    file: 'milan_nightt_pana_preset.json',
    kind: 'pana',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/milan-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/milannight-panel-chart' }
  },
  {
    name: 'KALYAN NIGHT',
    file: 'kalyan_night_preset.json',
    kind: 'jodi',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/kalyan-night-matka-chart-lite' },
    optionalCrossCheck: { type: 'matkafun_jodi', label: 'MatkaFun', url: 'https://matkafunapk.com/jodi/game19/kalyan-night' },
    liveOpenCheck: { marketLabel: 'KALYAN NIGHT', primaryUrl: 'https://dpbossss.com/', crossUrl: 'https://dpboss.boston/' }
  },
  {
    name: 'SITA NIGHT',
    file: 'sita_night_preset.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'matkafun_panel', url: 'https://matkafunapk.com/panel/game38/sita-night' }
  },
  {
    name: 'STAR TARA MORNING',
    file: 'star_tara_morning_preset.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/star-tara-morning.php' }
  },
  {
    name: 'NIGHT TIME BAZAAR',
    file: 'night_time_bazaar_preset.json',
    kind: 'jodi',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/night-time-bazar.php' },
    crossCheck: { type: 'sk', label: 'DPBoss.boston', url: 'https://dpboss.boston/panel-chart-record/night-time-bazar.php' },
    liveOpenCheck: {
      marketLabel: 'NIGHT TIME BAZAR',
      primaryUrl: 'https://dpbossss.com/',
      crossUrl: 'https://dpboss.boston/'
    }
  },
  {
    name: 'KARNATAKA DAY',
    file: 'public/extra_charts/karnataka_day.json',
    relPath: 'public/extra_charts/karnataka_day.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/karnataka-day.php' },
    liveOpenCheck: {
      marketLabel: 'KARNATAKA DAY',
      primaryUrl: 'https://dpbossss.com/',
      crossUrl: 'https://dpboss.boston/'
    }
  },
  {
    name: 'PUSHPA MORNING',
    file: 'public/extra_charts/pushpa_morning.json',
    relPath: 'public/extra_charts/pushpa_morning.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/pushpa-morning.php' }
  },
  {
    name: 'RAJA-RANI MORNING',
    file: 'public/extra_charts/raja_rani_morning.json',
    relPath: 'public/extra_charts/raja_rani_morning.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://madhurresult.live/panna/raja-rani-morning-chart-record.php' }
  },
  {
    name: 'MADHUR DAY',
    file: 'public/extra_charts/madhur_day.json',
    relPath: 'public/extra_charts/madhur_day.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/madhur-day.php' }
  },
  {
    name: 'RAJDHANI DAY',
    file: 'public/extra_charts/rajdhani_day.json',
    relPath: 'public/extra_charts/rajdhani_day.json',
    kind: 'jodi',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/rajdhani-day.php' }
  },
  {
    name: 'STAR DAY',
    file: 'public/extra_charts/star_day.json',
    relPath: 'public/extra_charts/star_day.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://madhurresult.live/panna/star-day-chart-record.php' }
  },
  {
    name: 'SUPREME DAY',
    file: 'public/extra_charts/supreme_day.json',
    relPath: 'public/extra_charts/supreme_day.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/supreme-day.php' }
  },
  {
    name: 'BAHUBALI DAY',
    file: 'public/extra_charts/bahubali_day.json',
    relPath: 'public/extra_charts/bahubali_day.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: {
      type: 'siya_stitch',
      fyiUrl: 'https://siya777.fyi/charts/jodi/bahubali-day-jodi-chart/',
      shopUrl: 'https://siya777.shop/charts/bahubali-day'
    }
  },
  {
    name: 'MAHARANI DAY',
    file: 'public/extra_charts/maharani_day.json',
    relPath: 'public/extra_charts/maharani_day.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/maharani-day.php' }
  },
  {
    name: 'BAHUBALI NIGHT',
    file: 'public/extra_charts/bahubali_night.json',
    relPath: 'public/extra_charts/bahubali_night.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: {
      type: 'siya_stitch',
      fyiUrl: 'https://siya777.fyi/charts/jodi/bahubali-night-jodi-chart/',
      shopUrl: 'https://siya777.shop/charts/bahubali-night'
    }
  },
  {
    name: 'KARNATAKA NIGHT',
    file: 'public/extra_charts/karnataka_night.json',
    relPath: 'public/extra_charts/karnataka_night.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://sattamatkajodi.com/karnataka-night-panel-chart.php' }
  },
  {
    name: 'STAR NIGHT',
    file: 'public/extra_charts/star_night.json',
    relPath: 'public/extra_charts/star_night.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://madhurresult.live/panna/star-night-chart-record.php' }
  },
  {
    name: 'MADHUR NIGHT',
    file: 'public/extra_charts/madhur_night.json',
    relPath: 'public/extra_charts/madhur_night.json',
    kind: 'jodi',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/madhur-night.php' }
  },
  {
    name: 'SUPREME NIGHT',
    file: 'public/extra_charts/supreme_night.json',
    relPath: 'public/extra_charts/supreme_night.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/supreme-night.php' }
  },
  {
    name: 'GANGA NIGHT',
    file: 'public/extra_charts/ganga_night.json',
    relPath: 'public/extra_charts/ganga_night.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: {
      type: 'siya_stitch',
      fyiUrl: 'https://siya777.fyi/charts/jodi/ganga-night-jodi-chart/',
      shopUrl: 'https://siya777.shop/charts/ganga-night'
    }
  },
  {
    name: 'GOVINDA NIGHT',
    file: 'public/extra_charts/govinda_night.json',
    relPath: 'public/extra_charts/govinda_night.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: {
      type: 'siya_stitch',
      fyiUrl: 'https://siya777.fyi/charts/jodi/govinda-night-jodi-chart/',
      shopUrl: 'https://siya777.shop/charts/govinda-night'
    }
  },
  {
    name: 'RAATRANI',
    file: 'public/extra_charts/raatrani.json',
    relPath: 'public/extra_charts/raatrani.json',
    kind: 'jodi',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://madhurresult.live/panna/raatrani-chart-record.php' }
  },
  {
    name: 'MAHARANI NIGHT',
    file: 'public/extra_charts/maharani_night.json',
    relPath: 'public/extra_charts/maharani_night.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/maharani-night.php' }
  },
  {
    name: 'PUSHPA NIGHT',
    file: 'public/extra_charts/pushpa_night.json',
    relPath: 'public/extra_charts/pushpa_night.json',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/pushpa-night.php' }
  }
];

const htmlCache = new Map();

async function fetchHtml(url) {
  if (htmlCache.has(url)) return htmlCache.get(url);
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml'
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  const text = await res.text();
  if (/cf-turnstile|<title>\s*Just a moment/i.test(text) || !/<tr\b/i.test(text)) {
    throw new Error(`Anti-bot challenge or empty table on ${url}`);
  }
  htmlCache.set(url, text);
  return text;
}

function stripTags(html) {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTrs(html) {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => m[1]);
}

function extractTdsWithColspan(trHtml) {
  const cells = [];
  const regex = /<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/gi;
  let m;
  while ((m = regex.exec(trHtml)) !== null) {
    const attrs = m[1] || '';
    const csMatch = attrs.match(/colspan\s*=\s*["']?(\d+)/i);
    const colspan = csMatch ? parseInt(csMatch[1], 10) : 1;
    const text = stripTags(m[2]);
    cells.push({ colspan, text });
  }
  return cells;
}

function isStarOrHoliday(text) {
  if (!text) return false;
  const s = text.replace(/\s+/g, '');
  return /[✪★\*]/.test(s) || /^X+$/i.test(s);
}

function normalizePanaStr(raw) {
  const s = (raw || '').trim();
  if (!s) return '';
  if (isStarOrHoliday(s)) return '**';
  const digits = s.replace(/\D/g, '');
  return digits.length === 3 ? digits : '';
}

function normalizeValStr(raw) {
  const s = (raw || '').trim();
  if (!s) return '';
  // Live Open formatted as "3*" (e.g. MatkaFun Jodi table) -> extract single digit "3"
  const liveOpenMatch = s.match(/^(\d)\*+$/);
  if (liveOpenMatch) return liveOpenMatch[1];
  if (isStarOrHoliday(s)) return '**';
  const digits = s.replace(/\D/g, '');
  if (digits.length === 2 || digits.length === 1) return digits;
  return '';
}

function parseWeekDate(raw) {
  const s = (raw || '').replace(/\s+/g, ' ').trim();
  // Format 1: DD/MM/YY to DD/MM/YY or DD/MM/YYYY to DD/MM/YYYY
  let m = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\s*to\s*(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/i);
  if (m) {
    const pad2 = (n) => String(parseInt(n, 10)).padStart(2, '0');
    const yr = (y) => (y.length === 2 ? `20${y}` : y);
    const d1 = pad2(m[1]), mo1 = pad2(m[2]), y1 = yr(m[3]);
    const d2 = pad2(m[4]), mo2 = pad2(m[5]), y2 = yr(m[6]);
    return {
      startISO: `${y1}-${mo1}-${d1}`,
      endISO: `${y2}-${mo2}-${d2}`,
      label: `${d1}/${mo1}/${y1} to ${d2}/${mo2}/${y2}`,
      panaDate: `${d1}/${mo1}/${y1}\nTo\n${d2}/${mo2}/${y2}`
    };
  }
  // Format 2: YYYY-MM-DD to YYYY-MM-DD
  m = s.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\s*to\s*(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/i);
  if (m) {
    const pad2 = (n) => String(parseInt(n, 10)).padStart(2, '0');
    const y1 = m[1], mo1 = pad2(m[2]), d1 = pad2(m[3]);
    const y2 = m[4], mo2 = pad2(m[5]), d2 = pad2(m[6]);
    return {
      startISO: `${y1}-${mo1}-${d1}`,
      endISO: `${y2}-${mo2}-${d2}`,
      label: `${d1}/${mo1}/${y1} to ${d2}/${mo2}/${y2}`,
      panaDate: `${d1}/${mo1}/${y1}\nTo\n${d2}/${mo2}/${y2}`
    };
  }
  return null;
}

function emptyPanaCell() {
  return { openPana: '', val: '', closePana: '' };
}

function holidayPanaCell() {
  return { openPana: '**', val: '**', closePana: '**' };
}

function padRowCells(cells, cols) {
  const out = cells.slice(0, cols);
  while (out.length < cols) out.push(emptyPanaCell());
  return out;
}

function buildParsedPanelCell(openRaw, valRaw, closeRaw) {
  const openPana = normalizePanaStr(openRaw);
  let val = normalizeValStr(valRaw);
  const closePana = normalizePanaStr(closeRaw);
  if (!val && /^\d{3}$/.test(openPana) && !closePana) {
    val = String(digitSumMod10(openPana));
  }
  return { openPana, val, closePana };
}

function parseKhabarLite(html, tradingCols, cols) {
  const rows = [];
  for (const tr of extractTrs(html)) {
    const tds = extractTdsWithColspan(tr);
    if (tds.length < 2) continue;
    const wk = parseWeekDate(tds[0].text);
    if (!wk) continue;

    const cells = [];
    let i = 1;
    while (i < tds.length && cells.length < tradingCols) {
      const td = tds[i];
      if (td.colspan >= 7) {
        if (isStarOrHoliday(td.text)) {
          cells.push(holidayPanaCell());
        } else {
          cells.push(emptyPanaCell());
        }
        i += 1;
      } else if (i + 2 < tds.length) {
        const openRaw = tds[i].text;
        const valRaw = tds[i + 1].text;
        const closeRaw = tds[i + 2].text;
        if (!openRaw && !valRaw && !closeRaw) {
          cells.push(emptyPanaCell());
        } else if (isStarOrHoliday(valRaw) || (isStarOrHoliday(openRaw) && isStarOrHoliday(closeRaw))) {
          cells.push(holidayPanaCell());
        } else {
          cells.push(buildParsedPanelCell(openRaw, valRaw, closeRaw));
        }
        i += 3;
      } else {
        break;
      }
    }
    rows.push({ ...wk, cells: padRowCells(cells, cols) });
  }
  return rows;
}

function parsePanelThreeCol(html, tradingCols, cols) {
  const rows = [];
  for (const tr of extractTrs(html)) {
    const tds = extractTdsWithColspan(tr);
    if (tds.length < 2) continue;
    const wk = parseWeekDate(tds[0].text);
    if (!wk) continue;

    const cells = [];
    let i = 1;
    while (i < tds.length && cells.length < tradingCols) {
      const td = tds[i];
      if (td.colspan >= 3) {
        cells.push(isStarOrHoliday(td.text) ? holidayPanaCell() : emptyPanaCell());
        i += 1;
      } else if (i + 2 < tds.length) {
        const openRaw = tds[i].text;
        const valRaw = tds[i + 1].text;
        const closeRaw = tds[i + 2].text;
        if (!openRaw && !valRaw && !closeRaw) {
          cells.push(emptyPanaCell());
        } else if (isStarOrHoliday(valRaw) || (isStarOrHoliday(openRaw) && isStarOrHoliday(closeRaw))) {
          cells.push(holidayPanaCell());
        } else {
          cells.push(buildParsedPanelCell(openRaw, valRaw, closeRaw));
        }
        i += 3;
      } else {
        break;
      }
    }
    rows.push({ ...wk, cells: padRowCells(cells, cols) });
  }
  return rows;
}

function parseMatkafunPanel(html, cols) {
  const rows = [];
  for (const tr of extractTrs(html)) {
    const tds = extractTdsWithColspan(tr);
    if (tds.length < 2) continue;
    const wk = parseWeekDate(tds[0].text);
    if (!wk) continue;

    const cells = [];
    for (let i = 1; i < tds.length && cells.length < cols; i++) {
      const text = tds[i].text.trim();
      if (!text) {
        cells.push(emptyPanaCell());
        continue;
      }
      const parts = text.split(/\s+/);
      if (parts.length >= 3) {
        const [o, v, cl] = parts;
        if (isStarOrHoliday(v) || (isStarOrHoliday(o) && isStarOrHoliday(cl))) {
          cells.push(holidayPanaCell());
        } else {
          cells.push({
            openPana: normalizePanaStr(o),
            val: normalizeValStr(v),
            closePana: normalizePanaStr(cl)
          });
        }
      } else if (isStarOrHoliday(text)) {
        cells.push(holidayPanaCell());
      } else {
        cells.push(emptyPanaCell());
      }
    }
    rows.push({ ...wk, cells: padRowCells(cells, cols) });
  }
  // On the final/current unfinished week, trailing "*** ** ***" mean unplayed future days -> ""
  if (rows.length > 0) {
    const last = rows[rows.length - 1];
    for (let c = last.cells.length - 1; c >= 0; c--) {
      if (last.cells[c].val === '**' && last.cells[c].openPana === '**' && last.cells[c].closePana === '**') {
        last.cells[c] = emptyPanaCell();
      } else if (last.cells[c].val !== '') {
        break;
      }
    }
  }
  return rows;
}

function parseMatkafunJodi(html, cols) {
  const rows = [];
  for (const tr of extractTrs(html)) {
    const tds = extractTdsWithColspan(tr);
    if (tds.length < cols) continue;
    const vals = tds.slice(0, cols).map((td) => normalizeValStr(td.text));
    if (vals.every((v) => v === '')) continue;
    rows.push(vals);
  }
  return rows;
}

function addDaysUTC(iso, delta) {
  const [y, mo, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function isoToDMY(iso) {
  const [y, mo, d] = iso.split('-');
  return `${d}/${mo}/${y}`;
}

function parseSiyaFyiJodiWeeks(html) {
  const weeks = [];
  for (const tr of extractTrs(html)) {
    const thMatch = tr.match(/<th[^>]*class="[^"]*wk[^"]*"[^>]*>([\s\S]*?)<\/th>/i);
    if (!thMatch) continue;
    const tMatch = thMatch[1].match(/<time[^>]*datetime="(\d{4}-\d{2}-\d{2})"/i);
    if (!tMatch) continue;
    const startISO = tMatch[1];
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => stripTags(m[1]));
    const vals = [];
    for (let i = 0; i < 7; i++) {
      const raw = (tds[i] || '').trim();
      if (!raw || raw === '-' || raw === '—') vals.push('');
      else if (isStarOrHoliday(raw)) vals.push('**');
      else if (/^\d{2}$/.test(raw)) vals.push(raw);
      else if (/^\d\*+$/.test(raw)) vals.push(raw[0]);
      else vals.push('');
    }
    weeks.push({ startISO, vals });
  }
  weeks.reverse();
  return weeks;
}

function parseSiyaShopDailyMap(html) {
  const map = new Map();
  for (const tr of extractTrs(html)) {
    const txt = stripTags(tr);
    const fullM = txt.match(/^(\d{2})\/(\d{2})\s*(202\d)\s+\w+\s+(\d{3}|\*{3})\s+(\d{2}|\*\*)\s+(\d{3}|\*{3})/);
    if (fullM) {
      const iso = `${fullM[3]}-${fullM[2]}-${fullM[1]}`;
      map.set(iso, isStarOrHoliday(fullM[5]) ? '**' : fullM[5]);
      continue;
    }
    const openM = txt.match(/^(\d{2})\/(\d{2})\s*(202\d)\s+\w+\s+(\d{3})\s+(\d)\*/);
    if (openM) {
      const iso = `${openM[3]}-${openM[2]}-${openM[1]}`;
      if (!map.has(iso)) map.set(iso, openM[5]);
    }
  }
  return map;
}

async function fetchParsedSource(source, market) {
  if (source.type === 'siya_stitch') {
    const fyiHtml = await fetchHtml(source.fyiUrl);
    const weeks = parseSiyaFyiJodiWeeks(fyiHtml);
    let shopMap = new Map();
    if (source.shopUrl) {
      try {
        const shopHtml = await fetchHtml(source.shopUrl);
        shopMap = parseSiyaShopDailyMap(shopHtml);
      } catch {
        // Fallback to siya777.fyi only if .shop temporarily unreachable
      }
    }
    const weekMap = new Map(weeks.map((w) => [w.startISO, [...w.vals]]));
    for (const [iso, val] of shopMap.entries()) {
      const dt = new Date(iso + 'T00:00:00Z');
      const colIdx = (dt.getUTCDay() + 6) % 7;
      const mondayISO = addDaysUTC(iso, -colIdx);
      if (!weekMap.has(mondayISO)) weekMap.set(mondayISO, Array(7).fill(''));
      const arr = weekMap.get(mondayISO);
      if (!arr[colIdx] || (/^\d$/.test(arr[colIdx]) && /^\d{2}$/.test(val))) {
        arr[colIdx] = val;
      }
    }
    const sorted = [...weekMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const rows = [];
    for (const [startISO, vals] of sorted) {
      const endISO = addDaysUTC(startISO, market.cols - 1);
      const cells = vals.slice(0, market.cols).map((v) =>
        v === '**' ? holidayPanaCell() : v ? { openPana: '', val: v, closePana: '' } : emptyPanaCell()
      );
      if (cells.some((c) => c.val !== '')) {
        rows.push({
          startISO,
          endISO,
          label: `${isoToDMY(startISO)} to ${isoToDMY(endISO)}`,
          panaDate: `${isoToDMY(startISO)}\nTo\n${isoToDMY(endISO)}`,
          cells: padRowCells(cells, market.cols)
        });
      }
    }
    return rows;
  }
  const html = await fetchHtml(source.url);
  if (source.type === 'khabar') return parseKhabarLite(html, market.tradingCols, market.cols);
  if (source.type === 'sk') return parsePanelThreeCol(html, market.tradingCols, market.cols);
  if (source.type === 'matkafun_panel') return parseMatkafunPanel(html, market.cols);
  if (source.type === 'matkafun_jodi') return parseMatkafunJodi(html, market.cols);
  throw new Error(`Unknown source type: ${source.type}`);
}

function rowMatchStatsRange(localRow, remoteCells, maxColExclusive, checkPana = false) {
  let filled = 0;
  let matched = 0;
  for (let c = 0; c < maxColExclusive; c++) {
    const lc = localRow[c] || {};
    const lv = (lc.val || '').trim();
    if (!lv) continue;
    filled += 1;
    const rc = remoteCells[c] || emptyPanaCell();
    const rv = (rc.val || '').trim();
    let ok = lv === rv;
    if (!ok && /^\d$/.test(lv) && /^\d{2}$/.test(rv) && rv[0] === lv) {
      ok = true;
    }
    if (ok && checkPana) {
      const openOk = (lc.openPana || '') === (rc.openPana || '');
      const closeOk =
        /^\d$/.test(lv) && /^\d{2}$/.test(rv)
          ? (lc.closePana || '') === ''
          : (lc.closePana || '') === (rc.closePana || '');
      ok = openOk && closeOk;
    }
    if (ok) matched += 1;
  }
  return { filled, matched, ratio: filled > 0 ? matched / filled : 0 };
}

function rowMatchStats(localRow, remoteCells, tradingCols, checkPana = false) {
  return rowMatchStatsRange(localRow, remoteCells, tradingCols, checkPana);
}

function cellsEqual(localCell, remoteCell, kind) {
  const lv = ((localCell && localCell.val) || '').trim();
  const rv = ((remoteCell && remoteCell.val) || '').trim();
  if (lv !== rv) return false;
  if (kind === 'pana') {
    return (
      ((localCell && localCell.openPana) || '').trim() === ((remoteCell && remoteCell.openPana) || '').trim() &&
      ((localCell && localCell.closePana) || '').trim() === ((remoteCell && remoteCell.closePana) || '').trim()
    );
  }
  return true;
}

function getLastFilledIndex(row, tradingCols) {
  let last = -1;
  for (let c = 0; c < tradingCols; c++) {
    if (((row[c] && row[c].val) || '').trim() !== '') last = c;
  }
  return last;
}

export function findAnchor(localData, remoteRows, market) {
  const len = localData.length;
  if (len < 2) throw new Error(`${market.name}: need at least 2 local rows for anchor`);
  const prevRow = localData[len - 2];
  const lastRow = localData[len - 1];
  const checkPana = market.kind === 'pana';

  const lastFilledIdx = getLastFilledIndex(lastRow, market.tradingCols);
  let emptyCount = 0;
  for (let c = 0; c < market.tradingCols; c++) {
    if (((lastRow[c] && lastRow[c].val) || '').trim() === '') emptyCount += 1;
  }
  const isComplete = emptyCount === 0;
  // On the current live remote week, allow the last 2 filled cells to differ (for fresh corrections / Live Open upgrades)
  const lockedColsForLiveWeek = Math.max(0, lastFilledIdx - 1);

  const candidates = [];
  for (let i = 1; i < remoteRows.length; i++) {
    const isFinalRemote = i === remoteRows.length - 1;
    const prevStat = rowMatchStats(prevRow, remoteRows[i - 1].cells, market.tradingCols, checkPana);
    const lastStat = rowMatchStats(lastRow, remoteRows[i].cells, market.tradingCols, checkPana);

    if (isFinalRemote && prevStat.filled >= 3 && prevStat.ratio >= 0.8) {
      const lockedStat = rowMatchStatsRange(lastRow, remoteRows[i].cells, lockedColsForLiveWeek, checkPana);
      const lockedOk = lockedColsForLiveWeek === 0 || lockedStat.matched === lockedStat.filled;
      if (lockedOk) {
        candidates.push({ idx: i, isComplete, isFinalRemote: true, prevStat, lastStat });
        continue;
      }
    }

    if (isComplete) {
      if (prevStat.filled >= 3 && prevStat.ratio >= 0.8 && lastStat.filled >= 4 && lastStat.ratio >= 0.8) {
        candidates.push({ idx: i, isComplete: true, isFinalRemote, prevStat, lastStat });
      }
    } else {
      if (prevStat.filled >= 3 && prevStat.ratio >= 0.8 && lastStat.filled >= 1 && lastStat.matched === lastStat.filled) {
        candidates.push({ idx: i, isComplete: false, isFinalRemote, prevStat, lastStat });
      }
    }
  }

  if (candidates.length === 0) {
    throw new Error(
      `${market.name}: anchor row NOT FOUND! local prev=[${prevRow.map((c) => c.val).join(',')}] last=[${lastRow.map((c) => c.val).join(',')}] (isComplete=${isComplete})`
    );
  }
  candidates.sort((a, b) => {
    const sa = a.prevStat.ratio + a.lastStat.ratio;
    const sb = b.prevStat.ratio + b.lastStat.ratio;
    if (sb !== sa) return sb - sa;
    return b.idx - a.idx;
  });
  return { ...candidates[0], lastFilledIdx };
}

function digitSumMod10(p) {
  return (Number(p[0]) + Number(p[1]) + Number(p[2])) % 10;
}

function getTodayIST() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const iso = ist.toISOString().slice(0, 10);
  const utcDay = ist.getUTCDay(); // 0=Sun..6=Sat
  const colIdx = (utcDay + 6) % 7; // 0=Mon..6=Sun
  return { iso, colIdx };
}

function extractHomepageLiveOpen(html, marketLabel) {
  if (!html || !marketLabel) return null;
  const escaped = marketLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Strict HTML-tag-bounded title match so "NEW TIME BAZAR" or "NIGHT TIME BAZAR" can NEVER match "TIME BAZAR"!
  const rx = new RegExp(`>\\s*${escaped}\\s*</(?:h[1-6]|strong|b|span|div|td)>([\\s\\S]{0,360}?)(\\d{3})-(\\d)(?!\\d|-\\d{3})`, 'gi');
  let m;
  while ((m = rx.exec(html)) !== null) {
    const between = m[1];
    if (/<h[1-6]\b|<strong\b|<\/tr>/i.test(between)) continue;
    const textBetween = stripTags(between);
    if (textBetween.length > 30) continue;
    if (textBetween && !/^(?:jodi|panel|chart|live|result|:|-|\|)*$/i.test(textBetween)) continue;
    const openPana = m[2];
    const openDigit = m[3];
    if (digitSumMod10(openPana) === Number(openDigit)) {
      return { openPana, val: openDigit, closePana: '' };
    }
  }
  return null;
}

function assertPanaMath(marketName, weekLabel, colIdx, cell) {
  const { openPana, val, closePana } = cell;
  if (!val || val === '**') return;
  if (/^\d$/.test(val)) {
    if (closePana !== '') {
      throw new Error(`${marketName} ${weekLabel} col ${colIdx + 1}: live Open "${val}" has non-empty closePana "${closePana}"`);
    }
    if (/^\d{3}$/.test(openPana) && digitSumMod10(openPana) !== Number(val[0])) {
      throw new Error(`${marketName} ${weekLabel} col ${colIdx + 1}: openPana ${openPana} sum%10 != ${val[0]}`);
    }
    return;
  }
  if (/^\d{2}$/.test(val)) {
    if (/^\d{3}$/.test(openPana) && digitSumMod10(openPana) !== Number(val[0])) {
      throw new Error(`${marketName} ${weekLabel} col ${colIdx + 1}: openPana ${openPana} sum%10 != ${val[0]} (jodi ${val})`);
    }
    if (/^\d{3}$/.test(closePana) && digitSumMod10(closePana) !== Number(val[1])) {
      throw new Error(`${marketName} ${weekLabel} col ${colIdx + 1}: closePana ${closePana} sum%10 != ${val[1]} (jodi ${val})`);
    }
    return;
  }
  throw new Error(`${marketName} ${weekLabel} col ${colIdx + 1}: unexpected val "${val}"`);
}

function formatCellDisplay(cell, kind) {
  if (!cell.val) return '""';
  if (kind === 'pana') {
    return `${cell.openPana || '---'}-${cell.val}-${cell.closePana || '---'}`;
  }
  return cell.val;
}

export function verifyAgainstCrossCheck(market, remoteWeek, colIdx, cell, crossRows, optionalLastWeekVals = null) {
  if (crossRows && remoteWeek.startISO >= SK_CROSSCHECK_START_ISO) {
    const skRow = crossRows.find((r) => r.startISO === remoteWeek.startISO);
    if (!skRow) {
      return {
        ok: false,
        reason: `${market.crossCheck.label} missing week ${remoteWeek.label} col ${colIdx + 1}`
      };
    }
    const skCell = skRow.cells[colIdx] || emptyPanaCell();
    // Safe live-Close fast-path: if primary already has a full 2-digit Jodi with valid 3-digit openPana + closePana math,
    // AND cross-check already confirms the exact matching Open digit (+ matching openPana when present) while Close is still blank,
    // accept it instead of stalling for hours (live self-correction will still catch any later cross-check conflict!).
    const primaryCloseMathValid =
      /^\d{2}$/.test(cell.val) &&
      /^\d{3}$/.test(cell.openPana) &&
      /^\d{3}$/.test(cell.closePana) &&
      digitSumMod10(cell.openPana) === Number(cell.val[0]) &&
      digitSumMod10(cell.closePana) === Number(cell.val[1]);
    const skConfirmedOpenOnly =
      /^\d$/.test(skCell.val) &&
      skCell.val === cell.val[0] &&
      !skCell.closePana &&
      (!skCell.openPana || skCell.openPana === cell.openPana);
    if (primaryCloseMathValid && skConfirmedOpenOnly) {
      // Verified Open match across both sources + verified Close Pana math on primary
    } else {
      if (skCell.val !== cell.val) {
        return {
          ok: false,
          reason: `${remoteWeek.label} col ${colIdx + 1}: primary=${formatCellDisplay(cell, market.kind)} vs ${market.crossCheck.label}=${formatCellDisplay(skCell, market.kind)}`
        };
      }
      if (market.kind === 'pana') {
        if (skCell.openPana !== cell.openPana || skCell.closePana !== cell.closePana) {
          return {
            ok: false,
            reason: `${remoteWeek.label} col ${colIdx + 1}: primary=${formatCellDisplay(cell, 'pana')} vs ${market.crossCheck.label}=${formatCellDisplay(skCell, 'pana')}`
          };
        }
      }
    }
  }
  if (optionalLastWeekVals && Array.isArray(optionalLastWeekVals)) {
    const optVal = (optionalLastWeekVals[colIdx] || '').trim();
    if (optVal && optVal !== cell.val) {
      return {
        ok: false,
        reason: `${remoteWeek.label} col ${colIdx + 1}: primary=${cell.val} vs ${market.optionalCrossCheck?.label || 'alt'}=${optVal}`
      };
    }
  }
  return { ok: true };
}

function makeStoredCell(rowIdx, colIdx, cell, kind) {
  if (kind === 'pana') {
    return { openPana: cell.openPana || '', val: cell.val || '', closePana: cell.closePana || '' };
  }
  return { r: rowIdx, c: colIdx, val: cell.val || '' };
}

export function computeMarketSyncPlan(json, primaryRows, crossRows, market, optionalLastWeekVals = null) {
  const anchor = findAnchor(json.data, primaryRows, market);
  const anchorWeek = primaryRows[anchor.idx];
  const isFinalRemoteWeek = anchor.idx === primaryRows.length - 1;

  const existingRowUpdates = []; // { colIdx, cell, week, tag, prevDisplay, isAutoSunHoliday }
  const newRowsToAppend = []; // { week, cells, addedCells }
  const waitingNotes = [];

  const localLastIdx = json.data.length - 1;
  const localLastRow = json.data[localLastIdx];

  // 1. Live re-check & self-correction on the last 2 filled cells of the current final week ONLY
  if (isFinalRemoteWeek && anchor.lastFilledIdx >= 0) {
    const recheckStart = Math.max(0, anchor.lastFilledIdx - 1);
    for (let c = recheckStart; c <= anchor.lastFilledIdx; c++) {
      const localCell = localLastRow[c] || {};
      const localVal = (localCell.val || '').trim();
      const remoteCell = anchorWeek.cells[c] || emptyPanaCell();
      if (!remoteCell.val) continue;
      if (cellsEqual(localCell, remoteCell, market.kind)) continue;

      if (market.kind === 'pana') {
        try {
          assertPanaMath(market.name, anchorWeek.label, c, remoteCell);
        } catch (err) {
          waitingNotes.push(`[WAIT] ${err.message}`);
          continue;
        }
      }
      const check = verifyAgainstCrossCheck(market, anchorWeek, c, remoteCell, crossRows, optionalLastWeekVals);
      if (!check.ok) {
        waitingNotes.push(`[WAIT] ${check.reason}`);
        continue;
      }
      const tag = /^\d$/.test(localVal) && /^\d{2}$/.test(remoteCell.val) && remoteCell.val[0] === localVal
        ? 'CLOSE_ADDED'
        : 'CORRECTED';
      existingRowUpdates.push({
        colIdx: c,
        cell: remoteCell,
        week: anchorWeek,
        tag,
        prevDisplay: formatCellDisplay(localCell, market.kind)
      });
    }
  }

  // 2. Append any newly played empty cells on the current anchor week (if partial)
  if (!anchor.isComplete) {
    const firstFillCol = anchor.lastFilledIdx + 1;
    for (let c = firstFillCol; c < market.tradingCols; c++) {
      const localVal = ((localLastRow[c] && localLastRow[c].val) || '').trim();
      if (localVal !== '') continue; // Never overwrite locked non-empty cell
      const remoteCell = anchorWeek.cells[c] || emptyPanaCell();
      if (!remoteCell.val) continue;
      if (market.kind === 'pana') {
        try {
          assertPanaMath(market.name, anchorWeek.label, c, remoteCell);
        } catch (err) {
          waitingNotes.push(`[WAIT] ${err.message}`);
          continue;
        }
      }
      const check = verifyAgainstCrossCheck(
        market,
        anchorWeek,
        c,
        remoteCell,
        crossRows,
        isFinalRemoteWeek ? optionalLastWeekVals : null
      );
      if (!check.ok) {
        waitingNotes.push(`[WAIT] ${check.reason}`);
        continue;
      }
      existingRowUpdates.push({ colIdx: c, cell: remoteCell, week: anchorWeek, tag: 'ADDED' });
    }
  }

  // 2b. Auto-fill Sunday holiday (**) immediately once Saturday is complete (or a newer week exists),
  // even when anchor.isComplete is true (Mon-Sat already filled).
  if (market.sundayHoliday && market.cols > market.tradingCols) {
    const satCol = market.tradingCols - 1;
    const satUpdate = existingRowUpdates.find((u) => u.colIdx === satCol);
    const effectiveSatVal = ((satUpdate ? satUpdate.cell?.val : localLastRow[satCol]?.val) || '').trim();
    const satDone = /^\d{2}$/.test(effectiveSatVal) || effectiveSatVal === '**';
    const sunCol = market.cols - 1;
    const sunLocalVal = ((localLastRow[sunCol] && localLastRow[sunCol].val) || '').trim();
    if ((satDone || !isFinalRemoteWeek) && sunLocalVal === '') {
      existingRowUpdates.push({
        colIdx: sunCol,
        cell: holidayPanaCell(),
        week: anchorWeek,
        tag: 'SUN_HOLIDAY',
        isAutoSunHoliday: true
      });
    }
  }

  // 3. Append any subsequent remote weeks after anchor.idx
  for (let i = anchor.idx + 1; i < primaryRows.length; i++) {
    const wk = primaryRows[i];
    const isLast = i === primaryRows.length - 1;
    const cellsToStore = wk.cells.map((c) => ({ ...c }));
    const addedInThisRow = [];

    for (let c = 0; c < market.tradingCols; c++) {
      const cell = cellsToStore[c];
      if (!cell.val) continue;
      if (market.kind === 'pana') {
        try {
          assertPanaMath(market.name, wk.label, c, cell);
        } catch (err) {
          waitingNotes.push(`[WAIT] ${err.message}`);
          cellsToStore[c] = emptyPanaCell();
          continue;
        }
      }
      const check = verifyAgainstCrossCheck(
        market,
        wk,
        c,
        cell,
        crossRows,
        isLast ? optionalLastWeekVals : null
      );
      if (!check.ok) {
        waitingNotes.push(`[WAIT] ${check.reason}`);
        cellsToStore[c] = emptyPanaCell();
        continue;
      }
      addedInThisRow.push({ colIdx: c, cell });
    }

    if (addedInThisRow.length === 0) continue;

    const satValNew = ((cellsToStore[market.tradingCols - 1] && cellsToStore[market.tradingCols - 1].val) || '').trim();
    const satDoneNew = /^\d{2}$/.test(satValNew) || satValNew === '**';
    if (market.sundayHoliday && (!isLast || satDoneNew) && market.cols > market.tradingCols) {
      cellsToStore[market.cols - 1] = holidayPanaCell();
    }
    newRowsToAppend.push({ week: wk, cells: cellsToStore, addedCells: addedInThisRow });
  }

  return { anchor, anchorWeek, existingRowUpdates, newRowsToAppend, waitingNotes };
}

function buildManifest(manifestPath, syncedAt) {
  const charts = {};
  for (const market of MARKETS) {
    const filePath = resolveMarketPath(market);
    const j = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    charts[market.name] = {
      file: market.file,
      rows: Array.isArray(j.data) ? j.data.length : (j.rows || 0),
      cols: j.cols || 7,
      presetVersion: j.presetVersion || 0,
      updatedAt: j.updatedAt || syncedAt
    };
  }
  fs.writeFileSync(manifestPath, JSON.stringify({ syncedAt, charts }, null, 2) + '\n', 'utf8');
}

export async function run() {
  const results = [];
  const warnings = [];
  const manifestPath = path.join(DATA_DIR, 'sync_manifest.json');
  let anyPresetChanged = false;

  for (const market of MARKETS) {
    const filePath = resolveMarketPath(market);
    try {
      const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const primaryRows = await fetchParsedSource(market.primary, market);
      const crossRows = market.crossCheck ? await fetchParsedSource(market.crossCheck, market) : null;

      // Dual-source live Open check on DPBoss homepages (for markets whose panel table waits until Close)
      if (market.liveOpenCheck && primaryRows.length > 0) {
        const todayIST = getTodayIST();
        const lastWk = primaryRows[primaryRows.length - 1];
        const coversToday = lastWk && lastWk.startISO <= todayIST.iso && todayIST.iso <= lastWk.endISO;
        const primaryCell = coversToday && todayIST.colIdx < market.tradingCols ? lastWk.cells[todayIST.colIdx] : null;
        const crossLastForCheck = crossRows && lastWk ? crossRows.find((r) => r.startISO === lastWk.startISO) : null;
        const crossCell = crossLastForCheck ? crossLastForCheck.cells[todayIST.colIdx] : null;
        const needPrimary = Boolean(primaryCell && primaryCell.val === '');
        const needCross = Boolean(primaryCell && /^\d$/.test(primaryCell.val) && crossCell && crossCell.val === '');
        const prevFilled =
          todayIST.colIdx === 0 ||
          (lastWk.cells[todayIST.colIdx - 1] && lastWk.cells[todayIST.colIdx - 1].val !== '');
        if (coversToday && todayIST.colIdx < market.tradingCols && prevFilled && (needPrimary || needCross)) {
          try {
            const [pHome, cHome] = await Promise.all([
              fetchHtml(market.liveOpenCheck.primaryUrl),
              fetchHtml(market.liveOpenCheck.crossUrl)
            ]);
            const pOpen = extractHomepageLiveOpen(pHome, market.liveOpenCheck.marketLabel);
            const cOpen = extractHomepageLiveOpen(cHome, market.liveOpenCheck.marketLabel);
            if (pOpen && cOpen && pOpen.openPana === cOpen.openPana && pOpen.val === cOpen.val) {
              if (needPrimary) {
                lastWk.cells[todayIST.colIdx] = { ...pOpen };
              }
              if (
                crossLastForCheck &&
                crossCell &&
                crossCell.val === '' &&
                (needPrimary || (primaryCell.val === cOpen.val && (!primaryCell.openPana || primaryCell.openPana === cOpen.openPana)))
              ) {
                crossLastForCheck.cells[todayIST.colIdx] = { ...cOpen };
              }
            }
          } catch {
            // Homepage live Open check is best-effort; never fail panel sync
          }
        }
      }

      let optionalNote = '';
      let optionalLastWeekVals = null;
      if (market.optionalCrossCheck) {
        try {
          const optRows = await fetchParsedSource(market.optionalCrossCheck, market);
          optionalNote = ` (+${market.optionalCrossCheck.label} fetched: ${optRows.length}w)`;
          const lastRemote = primaryRows[primaryRows.length - 1];
          const prevRemote = primaryRows[primaryRows.length - 2];
          const matchLast = optRows[optRows.length - 1];
          const matchPrev = optRows[optRows.length - 2];
          if (matchLast && lastRemote && matchPrev && prevRemote) {
            const samePrev = prevRemote.cells.slice(0, market.tradingCols).every((c, idx) => c.val === matchPrev[idx]);
            if (samePrev) {
              optionalLastWeekVals = matchLast;
              const sameLast = lastRemote.cells
                .slice(0, market.tradingCols)
                .every((c, idx) => !c.val || !matchLast[idx] || c.val === matchLast[idx]);
              optionalNote = sameLast ? ` (+${market.optionalCrossCheck.label} MATCH)` : ` (+${market.optionalCrossCheck.label} DIFF)`;
            } else {
              optionalNote = ` (+${market.optionalCrossCheck.label} prev-week mismatch)`;
            }
          }
        } catch (err) {
          optionalNote = ` (${market.optionalCrossCheck.label} skipped: ${err.message})`;
        }
      }

      const plan = computeMarketSyncPlan(json, primaryRows, crossRows, market, optionalLastWeekVals);
      const { anchor, anchorWeek, existingRowUpdates, newRowsToAppend, waitingNotes } = plan;

      const addedCount =
        existingRowUpdates.filter((u) => !u.isAutoSunHoliday && u.tag === 'ADDED').length +
        newRowsToAppend.reduce((acc, r) => acc + r.addedCells.length, 0);
      const closeUpgrades = existingRowUpdates.filter((u) => u.tag === 'CLOSE_ADDED').length;
      const corrections = existingRowUpdates.filter((u) => u.tag === 'CORRECTED').length;

      if (existingRowUpdates.length > 0 || newRowsToAppend.length > 0) {
        const localLastIdx = json.data.length - 1;
        for (const u of existingRowUpdates) {
          json.data[localLastIdx][u.colIdx] = makeStoredCell(localLastIdx, u.colIdx, u.cell, market.kind);
        }
        for (const nr of newRowsToAppend) {
          const rowIdx = json.data.length;
          json.data.push(nr.cells.map((c, colIdx) => makeStoredCell(rowIdx, colIdx, c, market.kind)));
          if (market.kind === 'pana' && Array.isArray(json.dates)) {
            json.dates.push(nr.week.panaDate);
          }
        }
        json.rows = json.data.length;
        json.presetVersion = (json.presetVersion || 0) + 1;
        json.updatedAt = new Date().toISOString();
        fs.writeFileSync(filePath, JSON.stringify(json, null, 2) + '\n', 'utf8');
        anyPresetChanged = true;
      }

      const addedSummaryParts = [];
      for (const u of existingRowUpdates) {
        if (u.isAutoSunHoliday) continue;
        if (u.tag === 'CORRECTED') {
          addedSummaryParts.push(`${anchorWeek.label} C${u.colIdx + 1}: CORRECTED ${u.prevDisplay} -> ${formatCellDisplay(u.cell, market.kind)}`);
        } else if (u.tag === 'CLOSE_ADDED') {
          addedSummaryParts.push(`${anchorWeek.label} C${u.colIdx + 1}: CLOSE_ADDED ${u.prevDisplay} -> ${formatCellDisplay(u.cell, market.kind)}`);
        } else {
          addedSummaryParts.push(`${anchorWeek.label} C${u.colIdx + 1}: ${formatCellDisplay(u.cell, market.kind)}`);
        }
      }
      for (const nr of newRowsToAppend) {
        addedSummaryParts.push(`${nr.week.label}: ${nr.addedCells.map((x) => formatCellDisplay(x.cell, market.kind)).join(', ')}`);
      }
      for (const wn of waitingNotes) {
        addedSummaryParts.push(wn);
      }

      const sourceBadge =
        market.crossCheck
          ? (market.primary.type === 'sk'
            ? `${market.crossCheck.label} + DPBoss MATCH`
            : `SK Chart + Khabar.bet MATCH`)
          : market.primary.type === 'khabar'
          ? `Khabar.bet${optionalNote}`
          : market.primary.type === 'matkafun_panel'
          ? `MatkaFun`
          : `DPBoss`;

      results.push({
        name: market.name,
        file: market.file,
        anchor: `${anchorWeek.label} (prev ${anchor.prevStat.matched}/${anchor.prevStat.filled}, last ${anchor.lastStat.matched}/${anchor.lastStat.filled})`,
        addedCount,
        closeUpgrades,
        corrections,
        waitingCount: waitingNotes.length,
        rows: json.data.length,
        presetVersion: json.presetVersion || 0,
        sourceBadge,
        addedSummary: addedSummaryParts.length ? addedSummaryParts.join(' | ') : 'Already up to date'
      });
    } catch (err) {
      warnings.push({ name: market.name, error: err.message });
    }
  }

  // Write sync_manifest.json ONLY if a preset changed, manifest doesn't exist, or a market is missing from it
  let manifestWritten = false;
  let manifestMissingMarket = false;
  if (fs.existsSync(manifestPath)) {
    try {
      const existingManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const existingCharts = (existingManifest && existingManifest.charts) || {};
      manifestMissingMarket = MARKETS.some((m) => !existingCharts[m.name]);
    } catch {
      manifestMissingMarket = true;
    }
  }
  if (anyPresetChanged || !fs.existsSync(manifestPath) || manifestMissingMarket) {
    const syncedAt = new Date().toISOString();
    buildManifest(manifestPath, syncedAt);
    manifestWritten = true;
  }

  console.log('\n=== SYNC RESULTS ===');
  for (const r of results) {
    const badges = [`+${r.addedCount}`];
    if (r.closeUpgrades > 0) badges.push(`close:${r.closeUpgrades}`);
    if (r.corrections > 0) badges.push(`fix:${r.corrections}`);
    if (r.waitingCount > 0) badges.push(`wait:${r.waitingCount}`);
    console.log(
      `[PASS] ${r.name.padEnd(18)} | rows=${String(r.rows).padEnd(3)} v=${r.presetVersion} | ${badges.join(' ').padEnd(10)} | ${r.sourceBadge} | ${r.anchor}`
    );
    console.log(`       -> ${r.addedSummary}`);
  }

  if (warnings.length > 0) {
    console.warn('\n=== WARNINGS (SKIPPED SAFELY) ===');
    for (const w of warnings) {
      console.warn(`[WARN] ${w.name}: ${w.error}`);
    }
  }

  console.log(
    `\nSUMMARY: ${results.length}/${MARKETS.length} markets checked, ${warnings.length} warnings, presetsChanged=${anyPresetChanged}, manifestWritten=${manifestWritten}.`
  );

  // Only fail the run if ZERO markets succeeded (total network outage)
  if (results.length === 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  run();
}
