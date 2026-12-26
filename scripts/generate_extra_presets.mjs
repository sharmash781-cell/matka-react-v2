// Generates 19 verified high-pass Bhoomi & Siya777 Jodi chart presets into public/extra_charts/
// and writes src/data/extra_presets_catalog.js for Manage Store & Backup -> Presets.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'extra_charts');
const CATALOG_PATH = path.join(ROOT, 'src', 'data', 'extra_presets_catalog.js');

const EXTRA_MARKETS = [
  { key: 'BAHUBALI DAY', slug: 'bahubali_day', cols: 7, time: '03:21 PM – 05:21 PM', passBadge: '78% 50D', group: 'Siya777', source: 'siya_stitch', siyaSlug: 'bahubali-day', sourceUrl: null },
  { key: 'PUSHPA MORNING', slug: 'pushpa_morning', cols: 7, time: '09:12 AM – 10:12 AM', passBadge: '74% 50D', group: 'Siya777', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/pushpa-morning.php' },
  { key: 'BAHUBALI NIGHT', slug: 'bahubali_night', cols: 7, time: '06:26 PM – 07:26 PM', passBadge: '74% 50D', group: 'Siya777', source: 'siya_stitch', siyaSlug: 'bahubali-night', sourceUrl: null },
  { key: 'PUSHPA NIGHT', slug: 'pushpa_night', cols: 7, time: '10:12 PM – 11:12 PM', passBadge: '70% 50D', group: 'Siya777', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/pushpa-night.php' },
  { key: 'GOVINDA NIGHT', slug: 'govinda_night', cols: 7, time: '09:35 PM – 11:35 PM', passBadge: '70% 50D', group: 'Siya777', source: 'siya_stitch', siyaSlug: 'govinda-night', sourceUrl: null },
  { key: 'MAHARANI DAY', slug: 'maharani_day', cols: 7, time: '05:10 PM – 07:10 PM', passBadge: '69.5% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/maharani-day.php' },
  { key: 'RAATRANI', slug: 'raatrani', cols: 6, time: '09:55 PM – 10:55 PM', passBadge: '69.0% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://madhurresult.live/panna/raatrani-chart-record.php' },
  { key: 'SUPREME DAY', slug: 'supreme_day', cols: 7, time: '03:20 PM – 05:20 PM', passBadge: '68.5% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/supreme-day.php' },
  { key: 'MADHUR DAY', slug: 'madhur_day', cols: 7, time: '01:20 PM – 02:20 PM', passBadge: '68.5% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/madhur-day.php' },
  { key: 'GANGA NIGHT', slug: 'ganga_night', cols: 7, time: '08:45 PM – 10:45 PM', passBadge: '68.0% 50D', group: 'Siya777', source: 'siya_stitch', siyaSlug: 'ganga-night', sourceUrl: null },
  { key: 'SUPREME NIGHT', slug: 'supreme_night', cols: 7, time: '08:25 PM – 10:25 PM', passBadge: '67.5% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/supreme-night.php' },
  { key: 'STAR DAY', slug: 'star_day', cols: 7, time: '02:55 PM – 03:55 PM', passBadge: '66.5% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://madhurresult.live/panna/star-day-chart-record.php' },
  { key: 'STAR NIGHT', slug: 'star_night', cols: 7, time: '08:20 PM – 09:20 PM', passBadge: '66.5% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://madhurresult.live/panna/star-night-chart-record.php' },
  { key: 'MAHARANI NIGHT', slug: 'maharani_night', cols: 7, time: '10:10 PM – 11:59 PM', passBadge: '65.0% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/maharani-night.php' },
  { key: 'RAJDHANI DAY', slug: 'rajdhani_day', cols: 6, time: '02:50 PM – 04:50 PM', passBadge: '63.5% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/rajdhani-day.php' },
  { key: 'RAJA-RANI MORNING', slug: 'raja_rani_morning', cols: 7, time: '09:40 AM – 10:40 AM', passBadge: '63.0% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://madhurresult.live/panna/raja-rani-morning-chart-record.php' },
  { key: 'KARNATAKA DAY', slug: 'karnataka_day', cols: 7, time: '10:05 AM – 11:05 AM', passBadge: '62.0% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/karnataka-day.php' },
  { key: 'MADHUR NIGHT', slug: 'madhur_night', cols: 6, time: '08:20 PM – 10:20 PM', passBadge: '70% 50D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://dpbossss.com/panel-chart-record/madhur-night.php' },
  { key: 'KARNATAKA NIGHT', slug: 'karnataka_night', cols: 7, time: '06:35 PM – 07:35 PM', passBadge: '61.0% 200D', group: 'Bhoomi', source: 'panel', sourceUrl: 'https://sattamatkajodi.com/karnataka-night-panel-chart.php' }
];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const stripTags = (html) =>
  html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();

const extractTrs = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => m[1]);

const extractTdsWithColspan = (trHtml) => {
  const out = [];
  const rx = /<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/gi;
  let m;
  while ((m = rx.exec(trHtml)) !== null) {
    const cs = (m[1] || '').match(/colspan\s*=\s*["']?(\d+)/i);
    out.push({ colspan: cs ? parseInt(cs[1], 10) : 1, text: stripTags(m[2]) });
  }
  return out;
};

const isStar = (t) => !!t && (/[✪★\*]/.test(t) || /^X+$/i.test(t.trim()));

const normVal = (raw) => {
  const s = (raw || '').trim();
  if (!s) return '';
  const liveOpen = s.match(/^(\d)\*+$/);
  if (liveOpen) return liveOpen[1];
  if (isStar(s)) return '**';
  const d = s.replace(/\D/g, '');
  return d.length === 2 || d.length === 1 ? d : '';
};

const parseWeekDate = (raw) => {
  const s = (raw || '').replace(/\s+/g, ' ').trim();
  return /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\s*to\s*(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/i.test(s);
};

function parsePanelToJodi(html, cols) {
  const data = [];
  for (const tr of extractTrs(html)) {
    const tds = extractTdsWithColspan(tr);
    if (tds.length < 2) continue;
    if (!parseWeekDate(tds[0].text)) continue;
    const row = [];
    let i = 1;
    while (i < tds.length && row.length < cols) {
      if (tds[i].colspan >= 3) {
        row.push({ val: isStar(tds[i].text) ? '**' : '' });
        i += 1;
      } else if (i + 2 < tds.length) {
        const o = tds[i].text, v = tds[i + 1].text, cl = tds[i + 2].text;
        if (!o && !v && !cl) row.push({ val: '' });
        else if (isStar(v) || (isStar(o) && isStar(cl))) row.push({ val: '**' });
        else row.push({ val: normVal(v) });
        i += 3;
      } else {
        break;
      }
    }
    while (row.length < cols) row.push({ val: '' });
    if (row.some((c) => c.val !== '')) data.push(row.slice(0, cols));
  }
  return data;
}

function addDaysUTC(iso, delta) {
  const [y, mo, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function parseSiyaFyiJodi(html) {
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
      else if (isStar(raw)) vals.push('**');
      else if (/^\d{2}$/.test(raw)) vals.push(raw);
      else if (/^\d\*$/.test(raw)) vals.push(raw[0]);
      else vals.push('');
    }
    weeks.push({ startISO, vals });
  }
  weeks.reverse();
  return weeks;
}

function parseSiyaShopDaily(html) {
  const map = new Map();
  for (const tr of extractTrs(html)) {
    const txt = stripTags(tr);
    const m = txt.match(/^(\d{2})\/(\d{2})\s*(202\d)\s+\w+\s+(\d{3}|\*{3})\s+(\d{2}|\*\*)\s+(\d{3}|\*{3})/);
    if (!m) continue;
    const iso = `${m[3]}-${m[2]}-${m[1]}`;
    map.set(iso, isStar(m[5]) ? '**' : m[5]);
  }
  return map;
}

async function fetchText(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(18000),
    headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function fetchSiyaStitched(slug, cols) {
  const fyiUrl = `https://siya777.fyi/charts/jodi/${slug}-jodi-chart/`;
  const shopUrl = `https://siya777.shop/charts/${slug}`;
  const fyiHtml = await fetchText(fyiUrl);
  const weeks = parseSiyaFyiJodi(fyiHtml);
  let shopMap = new Map();
  try {
    const shopHtml = await fetchText(shopUrl);
    shopMap = parseSiyaShopDaily(shopHtml);
  } catch {
    // Fallback to siya777.fyi only if .shop temporarily unreachable
  }

  // Merge .shop newer days into existing or newly appended weeks
  const weekMap = new Map(weeks.map((w) => [w.startISO, [...w.vals]]));
  for (const [iso, val] of shopMap.entries()) {
    const dt = new Date(iso + 'T00:00:00Z');
    const colIdx = (dt.getUTCDay() + 6) % 7;
    const mondayISO = addDaysUTC(iso, -colIdx);
    if (!weekMap.has(mondayISO)) {
      weekMap.set(mondayISO, Array(7).fill(''));
    }
    const arr = weekMap.get(mondayISO);
    if (!arr[colIdx] || (/^\d$/.test(arr[colIdx]) && /^\d{2}$/.test(val))) {
      arr[colIdx] = val;
    }
  }

  const sortedWeeks = [...weekMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const rows = [];
  for (const [, vals] of sortedWeeks) {
    const row = vals.slice(0, cols).map((v) => ({ val: v || '' }));
    if (row.some((c) => c.val !== '')) rows.push(row);
  }
  return rows;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const catalog = [];
  const results = [];

  for (const m of EXTRA_MARKETS) {
    try {
      let data = [];
      if (m.source === 'siya_stitch') {
        data = await fetchSiyaStitched(m.siyaSlug, m.cols);
      } else {
        const html = await fetchText(m.sourceUrl);
        data = parsePanelToJodi(html, m.cols);
      }
      if (!data.length || data.length < 50) {
        throw new Error(`Too few rows (${data.length})`);
      }

      const fileName = `${m.slug}.json`;
      const outPath = path.join(OUT_DIR, fileName);
      const payload = {
        name: m.key,
        displayName: m.key,
        chartType: 'jodi',
        rows: data.length,
        cols: m.cols,
        presetVersion: 1,
        updatedAt: new Date().toISOString(),
        data
      };
      fs.writeFileSync(outPath, JSON.stringify(payload), 'utf8');
      const kb = (fs.statSync(outPath).size / 1024).toFixed(1);

      let lastVal = '';
      outer: for (let r = data.length - 1; r >= 0; r--) {
        for (let c = data[r].length - 1; c >= 0; c--) {
          if (data[r][c]?.val) { lastVal = data[r][c].val; break outer; }
        }
      }

      catalog.push({
        key: m.key,
        displayName: m.key,
        file: fileName,
        rows: data.length,
        cols: m.cols,
        time: m.time,
        passBadge: m.passBadge,
        group: m.group,
        sourceUrl: m.sourceUrl
      });
      results.push({ ok: true, key: m.key, rows: data.length, cols: m.cols, kb, lastVal });
      console.log(`OK  ${m.key.padEnd(20)} ${String(data.length).padStart(4)}w x ${m.cols}c  ${kb.padStart(5)}KB  last=${lastVal}`);
    } catch (err) {
      results.push({ ok: false, key: m.key, err: err.message });
      console.error(`ERR ${m.key.padEnd(20)} ${err.message}`);
    }
  }

  const catalogSrc =
    `// Auto-generated by scripts/generate_extra_presets.mjs — verified high-pass extra markets library.\n` +
    `export const EXTRA_PRESETS_CATALOG = ${JSON.stringify(catalog, null, 2)};\n`;
  fs.writeFileSync(CATALOG_PATH, catalogSrc, 'utf8');

  const okCount = results.filter((r) => r.ok).length;
  console.log(`\nSummary: ${okCount}/${EXTRA_MARKETS.length} markets generated cleanly.`);
  if (okCount < EXTRA_MARKETS.length - 2) process.exit(1);
}

main();
