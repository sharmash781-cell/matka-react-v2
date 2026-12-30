// Pure ES module: On-phone direct dual-source live chart sync via CapacitorHttp (no CORS, no Node APIs).
// Covers all 15 built-in markets with strict anchor verification, Pana digit-sum math checks,
// MatkaFun "3*" live Open extraction, and dual-source DPBoss homepage live Open detection.

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../config/supabaseConfig';

const TIMEOUT_MS = 12000;
const SK_CROSSCHECK_START_ISO = '2026-11-16';
const DEFAULT_UA =
  'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

export const NATIVE_SYNC_MARKETS = {
  'SRIDEVI': {
    name: 'SRIDEVI',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/sridevi-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/sridevi-panel-chart' }
  },
  'SRIDEVI (PANA)': {
    name: 'SRIDEVI (PANA)',
    kind: 'pana',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/sridevi-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/sridevi-panel-chart' }
  },
  'TIME BAZAR': {
    name: 'TIME BAZAR',
    kind: 'jodi',
    cols: 7,
    tradingCols: 6,
    sundayHoliday: true,
    primary: { type: 'khabar', url: 'https://khabar.bet/time-bazar-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/timebazar-panel-chart' }
  },
  'TIME BAZAR (PANA)': {
    name: 'TIME BAZAR (PANA)',
    kind: 'pana',
    cols: 7,
    tradingCols: 6,
    sundayHoliday: true,
    primary: { type: 'khabar', url: 'https://khabar.bet/time-bazar-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/timebazar-panel-chart' }
  },
  'KALYAN': {
    name: 'KALYAN',
    kind: 'jodi',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/kalyan-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/kalyan-panel-chart' }
  },
  'KALYAN (PANA)': {
    name: 'KALYAN (PANA)',
    kind: 'pana',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/kalyan-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/kalyan-panel-chart' }
  },
  'SRIDEVI NIGHT': {
    name: 'SRIDEVI NIGHT',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/sridevi-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/sridevinight-panel-chart' }
  },
  'SRIDEVI NIGHT (PANA)': {
    name: 'SRIDEVI NIGHT (PANA)',
    kind: 'pana',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/sridevi-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/sridevinight-panel-chart' }
  },
  'MAIN BAZAR': {
    name: 'MAIN BAZAR',
    kind: 'jodi',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/main-bazar-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/mainbazar-panel-chart' }
  },
  'MAIN BAZAR (PANA)': {
    name: 'MAIN BAZAR (PANA)',
    kind: 'pana',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/main-bazar-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/mainbazar-panel-chart' }
  },
  'RAJADHANI NIGHT': {
    name: 'RAJADHANI NIGHT',
    kind: 'jodi',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/rajdhani-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/rajdhaninight-panel-chart' }
  },
  'RAJADHANI NIGHT (PANA)': {
    name: 'RAJADHANI NIGHT (PANA)',
    kind: 'pana',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/rajdhani-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/rajdhaninight-panel-chart' }
  },
  'MILAN DAYY': {
    name: 'MILAN DAYY',
    kind: 'jodi',
    cols: 7,
    tradingCols: 6,
    sundayHoliday: true,
    primary: { type: 'khabar', url: 'https://khabar.bet/milan-day-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/milanday-panel-chart' }
  },
  'MILAN DAYY (PANA)': {
    name: 'MILAN DAYY (PANA)',
    kind: 'pana',
    cols: 7,
    tradingCols: 6,
    sundayHoliday: true,
    primary: { type: 'khabar', url: 'https://khabar.bet/milan-day-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/milanday-panel-chart' }
  },
  'MILAN NIGHTT': {
    name: 'MILAN NIGHTT',
    kind: 'jodi',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/milan-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/milannight-panel-chart' }
  },
  'MILAN NIGHTT (PANA)': {
    name: 'MILAN NIGHTT (PANA)',
    kind: 'pana',
    cols: 6,
    tradingCols: 6,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/milan-night-matka-chart-lite' },
    crossCheck: { type: 'sk', label: 'SK Chart', url: 'https://sattamatkask.in/pannelchart/milannight-panel-chart' }
  },
  'KALYAN NIGHT': {
    name: 'KALYAN NIGHT',
    kind: 'jodi',
    cols: 5,
    tradingCols: 5,
    sundayHoliday: false,
    primary: { type: 'khabar', url: 'https://khabar.bet/kalyan-night-matka-chart-lite' },
    optionalCrossCheck: { type: 'matkafun_jodi', label: 'MatkaFun', url: 'https://matkafunapk.com/jodi/game19/kalyan-night' }
  },
  'SITA NIGHT': {
    name: 'SITA NIGHT',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'matkafun_panel', url: 'https://matkafunapk.com/panel/game38/sita-night' }
  },
  'STAR TARA MORNING': {
    name: 'STAR TARA MORNING',
    kind: 'jodi',
    cols: 7,
    tradingCols: 7,
    sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/star-tara-morning.php' }
  },
  'NIGHT TIME BAZAAR': {
    name: 'NIGHT TIME BAZAAR',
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
  'PUSHPA MORNING': {
    name: 'PUSHPA MORNING', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/pushpa-morning.php' }
  },
  'PUSHPA NIGHT': {
    name: 'PUSHPA NIGHT', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/pushpa-night.php' }
  },
  'MAHARANI DAY': {
    name: 'MAHARANI DAY', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/maharani-day.php' }
  },
  'RAATRANI': {
    name: 'RAATRANI', kind: 'jodi', cols: 6, tradingCols: 6, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://madhurresult.live/panna/raatrani-chart-record.php' }
  },
  'SUPREME DAY': {
    name: 'SUPREME DAY', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/supreme-day.php' }
  },
  'MADHUR DAY': {
    name: 'MADHUR DAY', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/madhur-day.php' }
  },
  'SUPREME NIGHT': {
    name: 'SUPREME NIGHT', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/supreme-night.php' }
  },
  'STAR DAY': {
    name: 'STAR DAY', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://madhurresult.live/panna/star-day-chart-record.php' }
  },
  'STAR NIGHT': {
    name: 'STAR NIGHT', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://madhurresult.live/panna/star-night-chart-record.php' }
  },
  'MAHARANI NIGHT': {
    name: 'MAHARANI NIGHT', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/maharani-night.php' }
  },
  'RAJDHANI DAY': {
    name: 'RAJDHANI DAY', kind: 'jodi', cols: 6, tradingCols: 6, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/rajdhani-day.php' }
  },
  'RAJA-RANI MORNING': {
    name: 'RAJA-RANI MORNING', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://madhurresult.live/panna/raja-rani-morning-chart-record.php' }
  },
  'KARNATAKA DAY': {
    name: 'KARNATAKA DAY', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/karnataka-day.php' }
  },
  'MADHUR NIGHT': {
    name: 'MADHUR NIGHT', kind: 'jodi', cols: 6, tradingCols: 6, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://dpbossss.com/panel-chart-record/madhur-night.php' }
  },
  'KARNATAKA NIGHT': {
    name: 'KARNATAKA NIGHT', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: { type: 'sk', url: 'https://sattamatkajodi.com/karnataka-night-panel-chart.php' }
  },
  'BAHUBALI DAY': {
    name: 'BAHUBALI DAY', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: {
      type: 'siya_stitch',
      fyiUrl: 'https://siya777.fyi/charts/jodi/bahubali-day-jodi-chart/',
      shopUrl: 'https://siya777.shop/charts/bahubali-day'
    }
  },
  'BAHUBALI NIGHT': {
    name: 'BAHUBALI NIGHT', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: {
      type: 'siya_stitch',
      fyiUrl: 'https://siya777.fyi/charts/jodi/bahubali-night-jodi-chart/',
      shopUrl: 'https://siya777.shop/charts/bahubali-night'
    }
  },
  'GANGA NIGHT': {
    name: 'GANGA NIGHT', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: {
      type: 'siya_stitch',
      fyiUrl: 'https://siya777.fyi/charts/jodi/ganga-night-jodi-chart/',
      shopUrl: 'https://siya777.shop/charts/ganga-night'
    }
  },
  'GOVINDA NIGHT': {
    name: 'GOVINDA NIGHT', kind: 'jodi', cols: 7, tradingCols: 7, sundayHoliday: false,
    primary: {
      type: 'siya_stitch',
      fyiUrl: 'https://siya777.fyi/charts/jodi/govinda-night-jodi-chart/',
      shopUrl: 'https://siya777.shop/charts/govinda-night'
    }
  }
};

export const isNativeAndroidApp = () => {
  try {
    return Boolean(
      Capacitor &&
        typeof Capacitor.isNativePlatform === 'function' &&
        Capacitor.isNativePlatform()
    );
  } catch {
    return false;
  }
};

async function defaultNativeFetchHtml(url) {
  const res = await CapacitorHttp.get({
    url,
    headers: {
      'User-Agent': DEFAULT_UA,
      Accept: 'text/html,application/xhtml+xml'
    },
    responseType: 'text',
    connectTimeout: TIMEOUT_MS,
    readTimeout: TIMEOUT_MS
  });
  if (!res || res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res?.status || 0} fetching ${url}`);
  }
  const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || '');
  return text;
}

async function fetchHtmlValidated(url, customFetcher, htmlCache) {
  if (htmlCache && htmlCache.has(url)) return htmlCache.get(url);
  const text = customFetcher ? await customFetcher(url) : await defaultNativeFetchHtml(url);
  if (typeof text !== 'string' || /cf-turnstile|<title>\s*Just a moment/i.test(text) || !/<tr\b/i.test(text)) {
    throw new Error(`Anti-bot challenge or empty table on ${url}`);
  }
  if (htmlCache) htmlCache.set(url, text);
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
    cells.push({ colspan, text: stripTags(m[2]) });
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
  const liveOpenMatch = s.match(/^(\d)\*+$/);
  if (liveOpenMatch) return liveOpenMatch[1];
  if (isStarOrHoliday(s)) return '**';
  const digits = s.replace(/\D/g, '');
  if (digits.length === 2 || digits.length === 1) return digits;
  return '';
}

function parseWeekDate(raw) {
  const s = (raw || '').replace(/\s+/g, ' ').trim();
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

const emptyPanaCell = () => ({ openPana: '', val: '', closePana: '' });
const holidayPanaCell = () => ({ openPana: '**', val: '**', closePana: '**' });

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

function digitSumMod10(p) {
  return (Number(p[0]) + Number(p[1]) + Number(p[2])) % 10;
}

function getTodayIST() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const iso = ist.toISOString().slice(0, 10);
  const utcDay = ist.getUTCDay();
  const colIdx = (utcDay + 6) % 7;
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

async function fetchParsedSource(source, market, customFetcher, htmlCache) {
  if (source.type === 'siya_stitch') {
    const fyiHtml = await fetchHtmlValidated(source.fyiUrl, customFetcher, htmlCache);
    const weeks = parseSiyaFyiJodiWeeks(fyiHtml);
    let shopMap = new Map();
    if (source.shopUrl) {
      try {
        const shopHtml = await fetchHtmlValidated(source.shopUrl, customFetcher, htmlCache);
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
  const html = await fetchHtmlValidated(source.url, customFetcher, htmlCache);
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
    const lv = (lc.val || '').toString().trim();
    if (!lv) continue;
    filled += 1;
    const rc = remoteCells[c] || emptyPanaCell();
    const rv = (rc.val || '').toString().trim();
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

function cellsEqual(localCell, remoteCell, kind) {
  const lv = ((localCell && localCell.val) || '').toString().trim();
  const rv = ((remoteCell && remoteCell.val) || '').toString().trim();
  if (lv !== rv) return false;
  if (kind === 'pana') {
    return (
      ((localCell && localCell.openPana) || '').toString().trim() === ((remoteCell && remoteCell.openPana) || '').toString().trim() &&
      ((localCell && localCell.closePana) || '').toString().trim() === ((remoteCell && remoteCell.closePana) || '').toString().trim()
    );
  }
  return true;
}

function getLastFilledIndex(row, tradingCols) {
  let last = -1;
  for (let c = 0; c < tradingCols; c++) {
    if (((row[c] && row[c].val) || '').toString().trim() !== '') last = c;
  }
  return last;
}

function findAnchor(localData, remoteRows, market) {
  const len = localData.length;
  if (len < 2) throw new Error(`${market.name}: need at least 2 local rows for anchor`);
  const prevRow = localData[len - 2];
  const lastRow = localData[len - 1];
  const checkPana = market.kind === 'pana';

  const lastFilledIdx = getLastFilledIndex(lastRow, market.tradingCols);
  let emptyCount = 0;
  for (let c = 0; c < market.tradingCols; c++) {
    if (((lastRow[c] && lastRow[c].val) || '').toString().trim() === '') emptyCount += 1;
  }
  const isComplete = emptyCount === 0;
  const lockedColsForLiveWeek = Math.max(0, lastFilledIdx - 1);

  const candidates = [];
  for (let i = 1; i < remoteRows.length; i++) {
    const isFinalRemote = i === remoteRows.length - 1;
    const prevStat = rowMatchStatsRange(prevRow, remoteRows[i - 1].cells, market.tradingCols, checkPana);
    const lastStat = rowMatchStatsRange(lastRow, remoteRows[i].cells, market.tradingCols, checkPana);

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
    } else if (prevStat.filled >= 3 && prevStat.ratio >= 0.8 && lastStat.filled >= 1 && lastStat.matched === lastStat.filled) {
      candidates.push({ idx: i, isComplete: false, isFinalRemote, prevStat, lastStat });
    }
  }

  if (candidates.length === 0) {
    throw new Error(`${market.name}: anchor row not found`);
  }
  candidates.sort((a, b) => {
    const sa = a.prevStat.ratio + a.lastStat.ratio;
    const sb = b.prevStat.ratio + b.lastStat.ratio;
    if (sb !== sa) return sb - sa;
    return b.idx - a.idx;
  });
  return { ...candidates[0], lastFilledIdx };
}

function assertPanaMath(cell) {
  const { openPana, val, closePana } = cell;
  if (!val || val === '**') return;
  if (/^\d$/.test(val)) {
    if (closePana !== '') throw new Error(`Live Open "${val}" has closePana "${closePana}"`);
    if (/^\d{3}$/.test(openPana) && digitSumMod10(openPana) !== Number(val[0])) {
      throw new Error(`openPana ${openPana} sum%10 != ${val[0]}`);
    }
    return;
  }
  if (/^\d{2}$/.test(val)) {
    if (/^\d{3}$/.test(openPana) && digitSumMod10(openPana) !== Number(val[0])) {
      throw new Error(`openPana ${openPana} sum%10 != ${val[0]}`);
    }
    if (/^\d{3}$/.test(closePana) && digitSumMod10(closePana) !== Number(val[1])) {
      throw new Error(`closePana ${closePana} sum%10 != ${val[1]}`);
    }
    return;
  }
  throw new Error(`Unexpected val "${val}"`);
}

function verifyAgainstCrossCheck(market, remoteWeek, colIdx, cell, crossRows, optionalLastWeekVals = null) {
  if (crossRows && remoteWeek.startISO >= SK_CROSSCHECK_START_ISO) {
    const skRow = crossRows.find((r) => r.startISO === remoteWeek.startISO);
    if (!skRow) return false;
    const skCell = skRow.cells[colIdx] || emptyPanaCell();
    // Safe live-Close fast-path: if primary already has a full 2-digit Jodi with valid 3-digit openPana + closePana math,
    // AND cross-check already confirms the exact matching Open (+ matching openPana when present) while Close is still blank,
    // accept it instead of stalling SRIDEVI / TIME BAZAR for hours (self-correction still runs on the last 2 cells!).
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
    if (!(primaryCloseMathValid && skConfirmedOpenOnly)) {
      if (skCell.val !== cell.val) return false;
      if (market.kind === 'pana' && (skCell.openPana !== cell.openPana || skCell.closePana !== cell.closePana)) {
        return false;
      }
    }
  }
  if (optionalLastWeekVals && Array.isArray(optionalLastWeekVals)) {
    const optVal = (optionalLastWeekVals[colIdx] || '').trim();
    if (optVal && optVal !== cell.val) return false;
  }
  return true;
}

function makeStoredCell(rowIdx, colIdx, cell, kind) {
  if (kind === 'pana') {
    return { openPana: cell.openPana || '', val: cell.val || '', closePana: cell.closePana || '' };
  }
  return { r: rowIdx, c: colIdx, val: cell.val || '' };
}

function cloneLocalChart(localChart, chartKey) {
  const clonedData = (localChart.data || []).map((row) =>
    Array.isArray(row) ? row.map((c) => (c && typeof c === 'object' ? { ...c } : { val: '' })) : []
  );
  return {
    ...localChart,
    name: chartKey,
    rows: clonedData.length,
    cols: localChart.cols || (clonedData[0] ? clonedData[0].length : 7),
    data: clonedData,
    dates: Array.isArray(localChart.dates) ? [...localChart.dates] : []
  };
}

export async function syncSingleChartNative(chartKey, localChart, { customFetcher, htmlCache } = {}) {
  const cleanKey = (chartKey || '').trim().toUpperCase();
  const market = NATIVE_SYNC_MARKETS[cleanKey];
  if (!market || !localChart || !Array.isArray(localChart.data) || localChart.data.length < 2) {
    return { ok: false, changed: false, note: 'Unsupported market or empty chart' };
  }

  try {
    const primaryRows = await fetchParsedSource(market.primary, market, customFetcher, htmlCache);
    const crossRows = market.crossCheck
      ? await fetchParsedSource(market.crossCheck, market, customFetcher, htmlCache)
      : null;

    if (market.liveOpenCheck && primaryRows.length > 0) {
      const todayIST = getTodayIST();
      const lastWk = primaryRows[primaryRows.length - 1];
      const coversToday = lastWk && lastWk.startISO <= todayIST.iso && todayIST.iso <= lastWk.endISO;
      const canFillCol =
        coversToday &&
        todayIST.colIdx < market.tradingCols &&
        lastWk.cells[todayIST.colIdx] &&
        lastWk.cells[todayIST.colIdx].val === '' &&
        (todayIST.colIdx === 0 || (lastWk.cells[todayIST.colIdx - 1] && lastWk.cells[todayIST.colIdx - 1].val !== ''));
      if (canFillCol) {
        try {
          const [pHome, cHome] = await Promise.all([
            fetchHtmlValidated(market.liveOpenCheck.primaryUrl, customFetcher, htmlCache),
            fetchHtmlValidated(market.liveOpenCheck.crossUrl, customFetcher, htmlCache)
          ]);
          const pOpen = extractHomepageLiveOpen(pHome, market.liveOpenCheck.marketLabel);
          const cOpen = extractHomepageLiveOpen(cHome, market.liveOpenCheck.marketLabel);
          if (pOpen && cOpen && pOpen.openPana === cOpen.openPana && pOpen.val === cOpen.val) {
            lastWk.cells[todayIST.colIdx] = { ...pOpen };
            if (crossRows) {
              const crossLast = crossRows.find((r) => r.startISO === lastWk.startISO);
              if (crossLast && crossLast.cells[todayIST.colIdx] && crossLast.cells[todayIST.colIdx].val === '') {
                crossLast.cells[todayIST.colIdx] = { ...cOpen };
              }
            }
          }
        } catch {
          // Best-effort live Open check
        }
      }
    }

    let optionalLastWeekVals = null;
    if (market.optionalCrossCheck) {
      try {
        const optRows = await fetchParsedSource(market.optionalCrossCheck, market, customFetcher, htmlCache);
        const lastRemote = primaryRows[primaryRows.length - 1];
        const prevRemote = primaryRows[primaryRows.length - 2];
        const matchLast = optRows[optRows.length - 1];
        const matchPrev = optRows[optRows.length - 2];
        if (matchLast && lastRemote && matchPrev && prevRemote) {
          const samePrev = prevRemote.cells.slice(0, market.tradingCols).every((c, idx) => c.val === matchPrev[idx]);
          if (samePrev) optionalLastWeekVals = matchLast;
        }
      } catch {
        // Optional cross-check skipped safely
      }
    }

    const cloned = cloneLocalChart(localChart, cleanKey);
    const anchor = findAnchor(cloned.data, primaryRows, market);
    const anchorWeek = primaryRows[anchor.idx];
    const isFinalRemoteWeek = anchor.idx === primaryRows.length - 1;
    const localLastIdx = cloned.data.length - 1;
    const localLastRow = cloned.data[localLastIdx];

    let addedCount = 0;
    let closeUpgrades = 0;
    let corrections = 0;
    let sunHolidayAdded = false;

    // 1. Live re-check & self-correction on the last 2 filled cells of the current final week
    if (isFinalRemoteWeek && anchor.lastFilledIdx >= 0) {
      const recheckStart = Math.max(0, anchor.lastFilledIdx - 1);
      for (let c = recheckStart; c <= anchor.lastFilledIdx; c++) {
        const localCell = localLastRow[c] || {};
        const localVal = (localCell.val || '').toString().trim();
        const remoteCell = anchorWeek.cells[c] || emptyPanaCell();
        if (!remoteCell.val || cellsEqual(localCell, remoteCell, market.kind)) continue;
        if (market.kind === 'pana') {
          try { assertPanaMath(remoteCell); } catch { continue; }
        }
        if (!verifyAgainstCrossCheck(market, anchorWeek, c, remoteCell, crossRows, optionalLastWeekVals)) continue;
        localLastRow[c] = makeStoredCell(localLastIdx, c, remoteCell, market.kind);
        if (/^\d$/.test(localVal) && /^\d{2}$/.test(remoteCell.val) && remoteCell.val[0] === localVal) {
          closeUpgrades += 1;
        } else {
          corrections += 1;
        }
      }
    }

    // 2. Append newly played empty cells on the current anchor week
    if (!anchor.isComplete) {
      const firstFillCol = anchor.lastFilledIdx + 1;
      for (let c = firstFillCol; c < market.tradingCols; c++) {
        const localVal = ((localLastRow[c] && localLastRow[c].val) || '').toString().trim();
        if (localVal !== '') continue;
        const remoteCell = anchorWeek.cells[c] || emptyPanaCell();
        if (!remoteCell.val) continue;
        if (market.kind === 'pana') {
          try { assertPanaMath(remoteCell); } catch { continue; }
        }
        if (!verifyAgainstCrossCheck(market, anchorWeek, c, remoteCell, crossRows, isFinalRemoteWeek ? optionalLastWeekVals : null)) {
          continue;
        }
        localLastRow[c] = makeStoredCell(localLastIdx, c, remoteCell, market.kind);
        addedCount += 1;
      }
    }

    // 2b. Auto-fill Sunday holiday (**) immediately once Saturday is complete (or a newer week exists),
    // even when anchor.isComplete is true (Mon-Sat already filled).
    if (market.sundayHoliday && market.cols > market.tradingCols) {
      const satCol = market.tradingCols - 1;
      const satVal = ((localLastRow[satCol] && localLastRow[satCol].val) || '').toString().trim();
      const satDone = /^\d{2}$/.test(satVal) || satVal === '**';
      const sunCol = market.cols - 1;
      const sunVal = ((localLastRow[sunCol] && localLastRow[sunCol].val) || '').toString().trim();
      if ((satDone || !isFinalRemoteWeek) && sunVal === '') {
        localLastRow[sunCol] = makeStoredCell(localLastIdx, sunCol, holidayPanaCell(), market.kind);
        sunHolidayAdded = true;
      }
    }

    // 3. Append any subsequent weeks after anchor.idx
    let appendedRows = 0;
    for (let i = anchor.idx + 1; i < primaryRows.length; i++) {
      const wk = primaryRows[i];
      const isLast = i === primaryRows.length - 1;
      const cellsToStore = wk.cells.map((c) => ({ ...c }));
      let addedInRow = 0;
      for (let c = 0; c < market.tradingCols; c++) {
        const cell = cellsToStore[c];
        if (!cell.val) continue;
        if (market.kind === 'pana') {
          try { assertPanaMath(cell); } catch { cellsToStore[c] = emptyPanaCell(); continue; }
        }
        if (!verifyAgainstCrossCheck(market, wk, c, cell, crossRows, isLast ? optionalLastWeekVals : null)) {
          cellsToStore[c] = emptyPanaCell();
          continue;
        }
        addedInRow += 1;
      }
      if (addedInRow === 0) continue;
      const satValNew = ((cellsToStore[market.tradingCols - 1] && cellsToStore[market.tradingCols - 1].val) || '').toString().trim();
      const satDoneNew = /^\d{2}$/.test(satValNew) || satValNew === '**';
      if (market.sundayHoliday && (!isLast || satDoneNew) && market.cols > market.tradingCols) {
        cellsToStore[market.cols - 1] = holidayPanaCell();
      }
      const rowIdx = cloned.data.length;
      cloned.data.push(cellsToStore.map((c, ci) => makeStoredCell(rowIdx, ci, c, market.kind)));
      if (market.kind === 'pana' && Array.isArray(cloned.dates)) {
        cloned.dates.push(wk.panaDate);
      }
      addedCount += addedInRow;
      appendedRows += 1;
    }

    const changed = addedCount > 0 || closeUpgrades > 0 || corrections > 0 || appendedRows > 0 || sunHolidayAdded;
    if (changed) {
      cloned.rows = cloned.data.length;
      cloned.presetVersion = Number(localChart.presetVersion || 0) + 1;
      cloned.updatedAt = new Date().toISOString();
      delete cloned.userModified;
    }
    cloned.isLive = true;

    const hasOtherChanges = addedCount > 0 || closeUpgrades > 0 || corrections > 0 || appendedRows > 0;
    const note = changed
      ? hasOtherChanges
        ? `Added ${addedCount}, Close ${closeUpgrades}, Fixed ${corrections}${sunHolidayAdded ? ', Sun **' : ''}`
        : 'Auto-filled Sunday **'
      : 'Already up to date';

    return {
      ok: true,
      changed,
      chart: cloned,
      addedCount,
      closeUpgrades,
      corrections,
      sunHolidayAdded,
      note
    };
  } catch (err) {
    return { ok: false, changed: false, note: err?.message || 'Sync failed' };
  }
}

export async function syncAllChartsNative(chartsMap, { customFetcher } = {}) {
  const htmlCache = new Map();
  const keys = Object.keys(NATIVE_SYNC_MARKETS).filter((k) => chartsMap && chartsMap[k]);
  const updatedEntries = {};
  let checkedCount = 0;
  let changedCount = 0;

  // Run in gentle batches of 3 to avoid hammering mobile network or external sites
  for (let i = 0; i < keys.length; i += 3) {
    const batch = keys.slice(i, i + 3);
    const resList = await Promise.all(
      batch.map(async (key) => ({
        key,
        res: await syncSingleChartNative(key, chartsMap[key], { customFetcher, htmlCache })
      }))
    );
    for (const { key, res } of resList) {
      if (res.ok) checkedCount += 1;
      if (res.ok && res.changed && res.chart) {
        updatedEntries[key] = res.chart;
        changedCount += 1;
      }
    }
  }

  return {
    updatedEntries,
    checkedCount,
    changedCount,
    syncedAt: new Date().toISOString()
  };
}

export async function webFetchHtml(url) {
  // 1. Primary: allowlisted Supabase Edge Function in Mumbai (ap-south-1)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(
      `${SUPABASE_URL}/functions/v1/jwala-live-fetch?url=${encodeURIComponent(url)}`,
      {
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
        cache: 'no-store',
        signal: controller.signal
      }
    );
    clearTimeout(timer);
    if (res.ok) {
      const text = await res.text();
      if (typeof text === 'string' && /<tr\b/i.test(text) && !/cf-turnstile|<title>\s*Just a moment/i.test(text)) {
        return text;
      }
    }
  } catch {
    // Fall through to public CORS proxy fallback race
  }

  // 2. Fallback: public CORS proxy race (4s each)
  const fetchWithTimeout = async (proxyUrl, isJson = false) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(proxyUrl, { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = isJson ? (await res.json())?.contents : await res.text();
      if (typeof text === 'string' && /<tr\b/i.test(text) && !/cf-turnstile|<title>\s*Just a moment/i.test(text)) {
        return text;
      }
      throw new Error('Invalid HTML');
    } finally {
      clearTimeout(timer);
    }
  };

  return Promise.any([
    fetchWithTimeout(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`, true),
    fetchWithTimeout(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`, false),
    fetchWithTimeout(`https://corsproxy.io/?${encodeURIComponent(url)}`, false)
  ]);
}

export async function syncSingleChartWeb(chartKey, localChart, opts = {}) {
  return syncSingleChartNative(chartKey, localChart, { ...opts, customFetcher: webFetchHtml });
}

export async function syncAllChartsWeb(chartsMap, opts = {}) {
  return syncAllChartsNative(chartsMap, { ...opts, customFetcher: webFetchHtml });
}
