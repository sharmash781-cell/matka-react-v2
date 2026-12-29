// Pure Node.js zero-dependency OTA bundle builder for @capgo/capacitor-updater.
// Packs dist/ into dist/jwala-bundle.zip (index.html at root) and writes dist/ota-version.json.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const CONFIG_PATH = path.join(ROOT, 'src', 'config', 'supabaseConfig.js');
const RELEASE_NOTES_PATH = path.join(ROOT, 'src', 'config', 'releaseNotes.js');
const BUNDLE_NAME = 'jwala-bundle.zip';
const MANIFEST_NAME = 'ota-version.json';
const PUBLIC_BASE_URL = 'https://sharmash781-cell.github.io/matka-react-v2';

// Standard IEEE 802.3 CRC-32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosTimeDate(date = new Date()) {
  const year = Math.max(1980, date.getUTCFullYear());
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const mins = date.getUTCMinutes();
  const secs = Math.floor(date.getUTCSeconds() / 2);
  const dosTime = ((hours & 0x1f) << 11) | ((mins & 0x3f) << 5) | (secs & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const { dosTime, dosDate } = dosTimeDate(new Date());

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.zipPath, 'utf8');
    const raw = entry.data;
    const crc = crc32(raw);
    const deflated = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const payload = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0); // signature
    lfh.writeUInt16LE(20, 4);         // version needed
    lfh.writeUInt16LE(0x0800, 6);     // UTF-8 flag
    lfh.writeUInt16LE(method, 8);     // compression method
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);         // extra length

    localParts.push(lfh, nameBuf, payload);

    // Central directory header (46 bytes + name)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0); // signature
    cdh.writeUInt16LE(20, 4);         // version made by
    cdh.writeUInt16LE(20, 6);         // version needed
    cdh.writeUInt16LE(0x0800, 8);     // UTF-8 flag
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);         // extra len
    cdh.writeUInt16LE(0, 32);         // comment len
    cdh.writeUInt16LE(0, 34);         // disk number
    cdh.writeUInt16LE(0, 36);         // internal attrs
    cdh.writeUInt32LE(0, 38);         // external attrs
    cdh.writeUInt32LE(offset, 42);    // local header offset

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // signature
  eocd.writeUInt16LE(0, 4);          // disk num
  eocd.writeUInt16LE(0, 6);          // start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);         // comment len

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function collectFiles(dir, baseDir) {
  const results = [];
  const list = fs.readdirSync(dir, { withFileTypes: true });
  for (const item of list) {
    const fullPath = path.join(dir, item.name);
    const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');
    if (item.isDirectory()) {
      results.push(...collectFiles(fullPath, baseDir));
    } else if (item.isFile()) {
      if (relPath === BUNDLE_NAME || relPath === MANIFEST_NAME) continue;
      results.push({ fullPath, zipPath: relPath, data: fs.readFileSync(fullPath) });
    }
  }
  return results;
}

function readAppVersion() {
  const src = fs.readFileSync(CONFIG_PATH, 'utf8');
  const m = src.match(/JWALA_APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
  if (!m) throw new Error('Could not find JWALA_APP_VERSION in src/config/supabaseConfig.js');
  return m[1].trim();
}

async function main() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error('dist/ directory not found. Run npm run build first.');
  }
  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexHtml)) {
    throw new Error('dist/index.html missing.');
  }

  const version = readAppVersion();
  let releaseTitle = `Jwala v${version}`;
  let releaseChanges = [];
  if (fs.existsSync(RELEASE_NOTES_PATH)) {
    try {
      const mod = await import(`${pathToFileURL(RELEASE_NOTES_PATH).href}?t=${Date.now()}`);
      if (mod?.CURRENT_RELEASE?.title) releaseTitle = mod.CURRENT_RELEASE.title;
      if (Array.isArray(mod?.CURRENT_RELEASE?.changes)) releaseChanges = mod.CURRENT_RELEASE.changes;
    } catch (e) {
      console.warn('[OTA] Could not load releaseNotes.js:', e.message);
    }
  }

  const entries = collectFiles(DIST_DIR, DIST_DIR).sort((a, b) => a.zipPath.localeCompare(b.zipPath));
  if (!entries.some((e) => e.zipPath === 'index.html')) {
    throw new Error('index.html must be at zip root.');
  }

  const zipBuf = buildZip(entries);
  const zipPath = path.join(DIST_DIR, BUNDLE_NAME);
  fs.writeFileSync(zipPath, zipBuf);

  const checksum = crypto.createHash('sha256').update(zipBuf).digest('hex');
  const notesSummary = releaseChanges.length
    ? releaseChanges.map((c) => `${c.tag ? `[${c.tag}] ` : ''}${c.text}`).join(' | ')
    : releaseTitle;

  const manifest = {
    version,
    title: releaseTitle,
    url: `${PUBLIC_BASE_URL}/${BUNDLE_NAME}?v=${encodeURIComponent(version)}`,
    checksum,
    notes: notesSummary,
    changes: releaseChanges,
    builtAt: new Date().toISOString()
  };

  const manifestPath = path.join(DIST_DIR, MANIFEST_NAME);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const sizeMb = (zipBuf.length / (1024 * 1024)).toFixed(2);
  console.log(`[OTA] Built ${BUNDLE_NAME} (${entries.length} files, ${sizeMb} MB) for v${version}`);
  console.log(`[OTA] SHA-256: ${checksum}`);
  console.log(`[OTA] Manifest written: dist/${MANIFEST_NAME} (${releaseChanges.length} changelog items)`);
}

main();
