// Pure parser & helpers for Satta Matka Pana (Panel) Charts
// Supports:
//   - DPBoss copy-paste vertical format with DD-MM-YYYY To DD-MM-YYYY week headers
//   - Inline dashed format: 334-08-440 or ***-**-***
//   - Compact 8-digit format: 33408440
//   - 3-token inline format: 334 08 440
//   - Partial entries (e.g. open pana + open digit, or trailing incomplete close pana)

export const calcPanaTotal = (pana) => {
  if (typeof pana !== 'string') return '';
  const clean = pana.trim();
  if (!/^\d{3}$/.test(clean)) return '';
  return String((parseInt(clean[0], 10) + parseInt(clean[1], 10) + parseInt(clean[2], 10)) % 10);
};

export const createEmptyPanaCell = () => ({
  openPana: '',
  val: '',
  closePana: ''
});

export const normalizePanaCell = (cell) => {
  if (!cell || typeof cell !== 'object') return createEmptyPanaCell();
  let val = typeof cell.val === 'string' ? cell.val : (cell.jodi || '');
  let openPana = typeof cell.openPana === 'string' ? cell.openPana : '';
  let closePana = typeof cell.closePana === 'string' ? cell.closePana : '';
  // Handle legacy dashed values like "334-08-440"
  if (!openPana && !closePana && typeof val === 'string' && val.includes('-')) {
    const parts = val.split('-').map((p) => p.trim());
    if (parts.length === 3 && parts[0].length === 3 && parts[2].length === 3) {
      openPana = parts[0];
      val = parts[1];
      closePana = parts[2];
    }
  }
  const valUpper = typeof val === 'string' ? val.trim().toUpperCase() : '';
  if (
    valUpper === '**' ||
    valUpper === 'XX' ||
    ((openPana.trim() === '***' || closePana.trim() === '***') && !/^\d/.test(valUpper))
  ) {
    return { openPana: '', val: '**', closePana: '' };
  }
  return { openPana, val, closePana };
};

const isSingleDigitOrStar = (tok) => /^\d$|^\*$/.test(tok);
const isJodiOrHoliday = (tok) => /^\d{2}$|^\*{2}$|^XX$/i.test(tok);
const isThreeDigitOrStars = (tok) => /^\d{3}$|^\*{3}$/.test(tok);

/**
 * Parses day cells from a single week body or raw Pana text block.
 */
export const parsePanaTokens = (chunkText) => {
  if (!chunkText || typeof chunkText !== 'string') return [];
  const tokens = chunkText
    .replace(/\r/g, '\n')
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const cells = [];
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];

    // 1. Dashed format: 334-08-440 or ***-**-***
    const dashMatch = tok.match(/^(\d{3}|\*{3})-(\d{2}|\*{2}|XX)-(\d{3}|\*{3})$/i);
    if (dashMatch) {
      const midUpper = dashMatch[2].toUpperCase();
      if (midUpper === '**' || midUpper === 'XX' || dashMatch[1] === '***') {
        cells.push({ openPana: '', val: '**', closePana: '' });
      } else {
        cells.push({
          openPana: dashMatch[1],
          val: midUpper,
          closePana: dashMatch[3]
        });
      }
      i += 1;
      continue;
    }

    // 2. Compact 8-digit format: 33408440
    if (/^\d{8}$/.test(tok)) {
      cells.push({
        openPana: tok.slice(0, 3),
        val: tok.slice(3, 5),
        closePana: tok.slice(5, 8)
      });
      i += 1;
      continue;
    }

    // 3. Inline 3-token format: 334 08 440 (or partial 334 08)
    if (isThreeDigitOrStars(tok)) {
      const openPana = tok;
      let val = '';
      let closePana = '';
      if (i + 1 < tokens.length && isJodiOrHoliday(tokens[i + 1])) {
        val = tokens[i + 1].toUpperCase();
        i += 2;
        if (i < tokens.length && isThreeDigitOrStars(tokens[i])) {
          closePana = tokens[i];
          i += 1;
        }
      } else if (i + 1 < tokens.length && /^\d$/.test(tokens[i + 1])) {
        val = tokens[i + 1];
        i += 2;
      } else {
        i += 1;
      }
      if (openPana === '***' || val === '**' || val === 'XX') {
        cells.push({ openPana: '', val: '**', closePana: '' });
      } else {
        cells.push({ openPana, val, closePana });
      }
      continue;
    }

    // 4. DPBoss vertical copy-paste format:
    //    3 single digits/stars -> 2-digit jodi/** -> up to 3 matching digits/stars
    if (
      i + 2 < tokens.length &&
      isSingleDigitOrStar(tokens[i]) &&
      isSingleDigitOrStar(tokens[i + 1]) &&
      isSingleDigitOrStar(tokens[i + 2])
    ) {
      const openPana = `${tokens[i]}${tokens[i + 1]}${tokens[i + 2]}`;
      if (i + 3 < tokens.length && isJodiOrHoliday(tokens[i + 3])) {
        const val = tokens[i + 3].toUpperCase();
        const valIsHoliday = /^\*{2}$|^XX$/i.test(val);
        let closePana = '';
        let k = i + 4;
        while (
          k < tokens.length &&
          closePana.length < 3 &&
          (valIsHoliday ? tokens[k] === '*' : /^\d$/.test(tokens[k]))
        ) {
          closePana += tokens[k];
          k += 1;
        }
        if (valIsHoliday) {
          cells.push({ openPana: '', val: '**', closePana: '' });
        } else {
          cells.push({ openPana, val, closePana });
        }
        i = k;
        continue;
      }
      // Open-only partial: 3 single digits + 1 open digit (optionally followed by "*" or "***" close placeholder)
      if (i + 3 < tokens.length && /^\d\*?$/.test(tokens[i + 3])) {
        if (i + 4 < tokens.length && tokens[i + 4] === '*') {
          let k = i + 4;
          while (k < tokens.length && k - (i + 4) < 3 && tokens[k] === '*') k += 1;
          cells.push({ openPana, val: tokens[i + 3][0], closePana: '' });
          i = k;
          continue;
        }
        if (i + 4 >= tokens.length || !isSingleDigitOrStar(tokens[i + 4])) {
          cells.push({ openPana, val: tokens[i + 3][0], closePana: '' });
          i += 4;
          continue;
        }
      }
      // Trailing incomplete 3-digit open pana only
      if (i + 3 >= tokens.length) {
        cells.push({ openPana, val: calcPanaTotal(openPana), closePana: '' });
        i += 3;
        continue;
      }
    }

    // 4b. DPBoss 2-digit typo open-pana (e.g. "9 0 40 1 1 8")
    if (
      i + 2 < tokens.length &&
      /^\d$/.test(tokens[i]) &&
      /^\d$/.test(tokens[i + 1]) &&
      /^\d{2}$/.test(tokens[i + 2])
    ) {
      const openPana = `${tokens[i]}${tokens[i + 1]}`;
      const val = tokens[i + 2];
      let closePana = '';
      let k = i + 3;
      while (k < tokens.length && closePana.length < 3 && /^\d$/.test(tokens[k])) {
        closePana += tokens[k];
        k += 1;
      }
      cells.push({ openPana, val, closePana });
      i = k;
      continue;
    }

    // 5. Standalone holiday marker (** or XX)
    if (/^\*{2}$|^XX$/i.test(tok)) {
      cells.push({ openPana: '', val: '**', closePana: '' });
      i += 1;
      continue;
    }

    // 6. Standalone 2-digit jodi fallback
    if (/^\d{2}$/.test(tok)) {
      cells.push({ openPana: '', val: tok, closePana: '' });
      i += 1;
      continue;
    }

    // Skip unrecognized header/stray tokens
    i += 1;
  }

  return cells;
};

/**
 * Strict tab-structured week parser (used by DPBoss copy-paste where each cell is
 * `open pana <TAB> jodi <TAB> close pana`). Returns null when the week body is not
 * cleanly structured so the caller can fall back to the token parser.
 * Repairs a pana that lost one digit (e.g. "29" with open digit 2 -> "129") using the
 * jodi digit, because a pana's total always equals its open/close digit.
 */
const PANA_MATKA_RANK = (d) => (d === 0 ? 10 : d);

const repairShortPana = (pana, singleDigit) => {
  if (!/^\d{2}$/.test(pana) || !/^\d$/.test(String(singleDigit))) return '';
  const a = parseInt(pana[0], 10);
  const b = parseInt(pana[1], 10);
  const missing = (((parseInt(singleDigit, 10) - a - b) % 10) + 10) % 10;
  const digits = [a, b, missing].sort((x, y) => PANA_MATKA_RANK(x) - PANA_MATKA_RANK(y));
  return `${digits[0]}${digits[1]}${digits[2]}`;
};

const repairLongPana = (pana, singleDigit) => {
  if (!/^\d{4}$/.test(pana) || !/^\d$/.test(String(singleDigit))) return '';
  const target = parseInt(singleDigit, 10);
  let fallback = '';
  for (let drop = 0; drop < 4; drop++) {
    const cand = pana.slice(0, drop) + pana.slice(drop + 1);
    const d0 = parseInt(cand[0], 10);
    const d1 = parseInt(cand[1], 10);
    const d2 = parseInt(cand[2], 10);
    if ((d0 + d1 + d2) % 10 === target) {
      if (PANA_MATKA_RANK(d0) <= PANA_MATKA_RANK(d1) && PANA_MATKA_RANK(d1) <= PANA_MATKA_RANK(d2)) {
        return cand;
      }
      if (!fallback) {
        const sorted = [d0, d1, d2].sort((x, y) => PANA_MATKA_RANK(x) - PANA_MATKA_RANK(y));
        fallback = `${sorted[0]}${sorted[1]}${sorted[2]}`;
      }
    }
  }
  return fallback;
};

export const parsePanaTabbedBody = (bodyText) => {
  if (!bodyText || typeof bodyText !== 'string' || !bodyText.includes('\t')) return null;
  const fields = bodyText.replace(/\r/g, '').split('\t').map((f) => f.trim());
  while (fields.length && fields[0] === '') fields.shift();
  while (fields.length && fields[fields.length - 1] === '') fields.pop();
  if (fields.length === 0 || fields.length % 3 !== 0) return null;

  const cells = [];
  for (let i = 0; i < fields.length; i += 3) {
    const openRaw = fields[i].replace(/\s+/g, '');
    const jodiRaw = fields[i + 1].replace(/\s+/g, '').toUpperCase();
    const closeRaw = fields[i + 2].replace(/\s+/g, '');
    if (!/^[\d*]{1,4}$/.test(openRaw)) return null;
    if (closeRaw !== '' && !/^[\d*]{1,4}$/.test(closeRaw)) return null;

    let val = '';
    let openOnly = false;
    if (/^\d{2}$/.test(jodiRaw) || /^\*{2}$/.test(jodiRaw) || jodiRaw === 'XX') {
      val = jodiRaw;
    } else if (/^\d\*$/.test(jodiRaw)) {
      val = jodiRaw[0];
      openOnly = true;
    } else if (/^\d$/.test(jodiRaw)) {
      val = jodiRaw;
      openOnly = true;
    } else {
      return null;
    }

    const isHoliday = /^\*{2}$|^XX$/.test(val);
    let openPana = openRaw;
    let closePana = openOnly ? '' : closeRaw;

    if (isHoliday) {
      openPana = '';
      val = '**';
      closePana = '';
    } else {
      if (/^\d{2}$/.test(openPana)) openPana = repairShortPana(openPana, val[0]);
      else if (/^\d{4}$/.test(openPana)) openPana = repairLongPana(openPana, val[0]);
      else if (!/^\d{3}$/.test(openPana)) openPana = '';
      if (closePana !== '') {
        if (/^\d{2}$/.test(closePana)) closePana = val.length === 2 ? repairShortPana(closePana, val[1]) : '';
        else if (/^\d{4}$/.test(closePana)) closePana = val.length === 2 ? repairLongPana(closePana, val[1]) : '';
        else if (!/^\d{3}$/.test(closePana)) closePana = '';
      }
    }
    cells.push({ openPana, val, closePana });
  }
  return cells;
};

/**
 * Parses full pasted Pana Chart text (with or without DD-MM-YYYY To DD-MM-YYYY week headers).
 * Returns { rows, cols, data, dates }.
 */
export const parsePanaChartText = (rawText, defaultCols = 7) => {
  if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
    return { rows: 0, cols: Math.min(8, Math.max(5, parseInt(defaultCols, 10) || 7)), data: [], dates: [] };
  }

  const headerRegex = /(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})\s*(?:to|To|TO|tp|Tp|TP)\s*(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})/g;
  const matches = [...rawText.matchAll(headerRegex)];

  if (matches.length > 0) {
    const weekRows = [];
    const dates = [];
    let maxDays = 0;

    for (let m = 0; m < matches.length; m++) {
      const match = matches[m];
      const dateLabel = `${match[1]}\nTo\n${match[2]}`;
      const bodyStart = match.index + match[0].length;
      const bodyEnd = m + 1 < matches.length ? matches[m + 1].index : rawText.length;
      const body = rawText.slice(bodyStart, bodyEnd);
      const dayCells = parsePanaTabbedBody(body) || parsePanaTokens(body);

      if (dayCells.length > maxDays) maxDays = dayCells.length;
      weekRows.push(dayCells);
      dates.push(dateLabel);
    }

    const baseCols = Math.min(8, Math.max(5, parseInt(defaultCols, 10) || 7));
    const cols = Math.min(8, Math.max(baseCols, maxDays));

    const data = weekRows.map((dayCells) => {
      const row = [];
      for (let c = 0; c < cols; c++) {
        row.push(dayCells[c] ? { ...dayCells[c] } : createEmptyPanaCell());
      }
      return row;
    });

    return {
      rows: data.length,
      cols,
      data,
      dates
    };
  }

  // No date headers: wrap cells sequentially by defaultCols
  const allCells = parsePanaTokens(rawText);
  const cols = Math.min(8, Math.max(5, parseInt(defaultCols, 10) || 7));
  if (allCells.length === 0) {
    return { rows: 0, cols, data: [], dates: [] };
  }

  const data = [];
  for (let idx = 0; idx < allCells.length; idx += cols) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      row.push(allCells[idx + c] ? { ...allCells[idx + c] } : createEmptyPanaCell());
    }
    data.push(row);
  }

  return {
    rows: data.length,
    cols,
    data,
    dates: []
  };
};
