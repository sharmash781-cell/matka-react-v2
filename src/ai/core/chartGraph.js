/**
 * Unified Holiday-Safe Chart & Spatial Coordinate Graph (AI Studio + Find)
 * Pure ES module (works in Browser and Node.js).
 *
 * Ensures BOTH Find and AI Studio agree on:
 * - Row/column coordinates (0-indexed internally, 1-indexed Wk#/R# externally)
 * - Holiday detection (`**`, `*`, `X`, `XX`)
 * - Chronological stepping (`next_day`, `prev_day`, `adjacent`) with optional holiday skipping
 * - Grid spatial relations (`above`, `below`, `cross`, `diagonal`, `same_week`)
 * - Exact delta labeling (`Δ(+1w, -1d)`, direction classification)
 *
 * Strictly read-only — never mutates chart data or locked Predictor state.
 */

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];

export const isHolidayToken = (raw) => {
  if (raw === null || raw === undefined) return true;
  const s = String(raw).trim().toUpperCase();
  if (!s) return true;
  return s === '**' || s === '*' || s === '***' || s === 'XX' || s === 'X' || s === '--';
};

/**
 * Extracts a uniform cell snapshot from either a `chartNormalizer` lab object
 * or a raw `{ data, cols, dates }` chart object.
 */
export const getGraphCell = (source, r, c) => {
  if (!source) return null;
  const grid = source.grid || source.data;
  if (!Array.isArray(grid) || r < 0 || r >= grid.length) return null;
  const cols = source.cols || grid[r]?.length || 0;
  if (c < 0 || c >= cols) return null;
  const raw = grid[r]?.[c];
  if (!raw) return null;

  // Normalized `chartNormalizer` cell
  if (typeof raw.isComplete === 'boolean') {
    const isHoliday = Boolean(raw.isHoliday || (!raw.isComplete && !raw.isLiveOpenOnly && isHolidayToken(raw.jodi || raw.rawVal)));
    return {
      r,
      c,
      val: raw.jodi || '',
      open: raw.open ?? null,
      close: raw.close ?? null,
      openPana: raw.openPana || '',
      closePana: raw.closePana || '',
      total: raw.total ?? null,
      diff: raw.diff ?? null,
      isRed: Boolean(raw.isRed),
      isHoliday,
      isComplete: Boolean(raw.isComplete),
      isLiveOpenOnly: Boolean(raw.isLiveOpenOnly),
      raw
    };
  }

  // Raw chart `{ val, openPana, closePana }` cell
  const val = String(raw.val ?? '').trim();
  const isComplete = /^\d{2}$/.test(val);
  const openPana = String(raw.openPana ?? '').trim();
  const closePana = String(raw.closePana ?? '').trim();
  const isLiveOpenOnly = !isComplete && (/^\d{3}$/.test(openPana) || /^\d$/.test(val));
  const o = isComplete ? parseInt(val[0], 10) : (isLiveOpenOnly && /^\d$/.test(val) ? parseInt(val, 10) : null);
  const cl = isComplete ? parseInt(val[1], 10) : null;
  return {
    r,
    c,
    val: isComplete ? val : '',
    open: o,
    close: cl,
    openPana: /^\d{3}$/.test(openPana) ? openPana : '',
    closePana: /^\d{3}$/.test(closePana) ? closePana : '',
    total: isComplete ? (o + cl) % 10 : null,
    diff: isComplete ? (cl - o + 10) % 10 : null,
    isRed: isComplete && (o === cl || (o + 5) % 10 === cl),
    isHoliday: !isComplete && !isLiveOpenOnly && isHolidayToken(val),
    isComplete,
    isLiveOpenOnly,
    raw
  };
};

/**
 * Steps chronologically across the weekly grid.
 * When `skipHolidays` is true, skips `**` / empty holiday slots so `next_day`
 * lands on the actual next draw (matching Sat -> Mon continuity!).
 */
export const stepChronological = (source, r, c, delta, options = {}) => {
  const { skipHolidays = true, maxScan = 64 } = options;
  const grid = source?.grid || source?.data;
  if (!Array.isArray(grid) || !delta) return null;
  const rows = grid.length;
  const cols = source.cols || grid[0]?.length || 6;
  const dir = delta > 0 ? 1 : -1;
  let remaining = Math.abs(delta);
  let idx = r * cols + c;
  let scanned = 0;

  while (remaining > 0 && scanned < maxScan) {
    idx += dir;
    scanned++;
    if (idx < 0 || idx >= rows * cols) return null;
    const nr = Math.floor(idx / cols);
    const nc = idx % cols;
    const cell = getGraphCell(source, nr, nc);
    if (!cell) continue;
    if (skipHolidays && !cell.isComplete && !cell.isLiveOpenOnly) continue;
    remaining--;
    if (remaining === 0) return cell;
  }
  return null;
};

/**
 * Unified spatial neighbor query for both Find & AI Studio.
 * Supported relations: next_day, prev_day, adjacent, below, above, cross, diagonal, same_week.
 */
export const getRelativeCells = (source, r, c, rel, options = {}) => {
  const { gap = 0, skipHolidays = true, includeIncomplete = false } = options;
  const step = 1 + Math.max(0, gap);
  const out = [];
  const accept = (cell, dirTag) => {
    if (!cell) return;
    if (!includeIncomplete && !cell.isComplete) return;
    out.push({ ...cell, dirTag });
  };

  const stepVertical = (vDir, tag) => {
    if (!skipHolidays) {
      accept(getGraphCell(source, r + vDir * step, c), tag);
      return;
    }
    let rem = step;
    let nr = r;
    const rows = (source?.grid || source?.data || []).length;
    while (rem > 0) {
      nr += vDir;
      if (nr < 0 || nr >= rows) return;
      const cell = getGraphCell(source, nr, c);
      if (cell && (cell.isComplete || (includeIncomplete && cell.isLiveOpenOnly))) {
        rem--;
        if (rem === 0) accept(cell, tag);
      }
    }
  };

  if (rel === 'next_day') {
    accept(stepChronological(source, r, c, step, { skipHolidays }), 'next');
  } else if (rel === 'prev_day') {
    accept(stepChronological(source, r, c, -step, { skipHolidays }), 'prev');
  } else if (rel === 'adjacent') {
    accept(stepChronological(source, r, c, step, { skipHolidays }), 'next');
    accept(stepChronological(source, r, c, -step, { skipHolidays }), 'prev');
  } else if (rel === 'below') {
    stepVertical(1, 'down');
  } else if (rel === 'above') {
    stepVertical(-1, 'up');
  } else if (rel === 'cross') {
    accept(getGraphCell(source, r + step, c - 1), 'cross-L');
    accept(getGraphCell(source, r + step, c + 1), 'cross-R');
  } else if (rel === 'diagonal') {
    accept(getGraphCell(source, r + step, c - step), 'diag-DL');
    accept(getGraphCell(source, r + step, c + step), 'diag-DR');
    accept(getGraphCell(source, r - step, c - step), 'diag-UL');
    accept(getGraphCell(source, r - step, c + step), 'diag-UR');
  } else if (rel === 'same_week') {
    const cols = source?.cols || (source?.grid || source?.data)?.[r]?.length || 6;
    for (let nc = 0; nc < cols; nc++) {
      if (nc === c) continue;
      accept(getGraphCell(source, r, nc), nc > c ? 'next' : 'prev');
    }
  }
  return out;
};

/**
 * Classifies the exact spatial relationship between two chart coordinates.
 */
export const measureSpatialRelation = (a, b, cols = 6) => {
  const dr = b.r - a.r;
  const dc = b.c - a.c;
  let direction = 'cross';
  if (dr === 0 && dc === 0) direction = 'same_cell';
  else if (dr === 0) direction = 'horizontal';
  else if (dc === 0) direction = 'vertical';
  else if (Math.abs(dr) === Math.abs(dc)) direction = 'diagonal';

  const chronologicalSteps = dr * cols + dc;
  const drTxt = dr >= 0 ? `+${dr}` : `${dr}`;
  const dcTxt = dc >= 0 ? `+${dc}` : `${dc}`;
  return {
    dr,
    dc,
    direction,
    chronologicalSteps,
    label: `Δ(${drTxt}w, ${dcTxt}d)`
  };
};

export const formatGraphCoord = (r, c, dates = null) => {
  const day = DAY_SHORT[c] || `C${c + 1}`;
  const rawDate = Array.isArray(dates) && dates[r] ? String(dates[r]).replace(/\s*\n\s*/g, ' ').trim() : '';
  return rawDate ? `Wk #${r + 1} ${day} (${rawDate})` : `Wk #${r + 1} ${day}`;
};
