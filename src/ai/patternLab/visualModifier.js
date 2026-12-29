// Pure ES module: Smart Natural-Language Visual Modifier + Undo/Redo/Reset/Restore Engine
// Requirement #5 (Smart Visual Modifier) & Contextual Command Understanding
// Works 100% deterministically offline with ZERO API key required!
// Understands English & Telugish commands like:
//   - "Highlight 69" / "highlight 456 in emerald"
//   - "Draw a line between Wk 91 Wed and Wk 92 Tue" / "connect 69 and 32"
//   - "Remove arrows" / "remove unnecessary drawings" / "hide repeated numbers"
//   - "Show only vertical relationships" / "show all one-down relationships" / "show only cross"
//   - "Change highlight color to cyan" / "move label to the right" / "make section larger"
//   - "Display only selected pattern" / "undo" / "redo" / "reset" / "restore previous"

import { normalizeMatkaPana, formatCellShort } from './chartNormalizer.js';
import { executeCompoundVisualPlan } from '../core/actionExecutor.js';

const COLOR_MAP = {
  red: '#f43f5e',
  rose: '#f43f5e',
  pink: '#ec4899',
  green: '#10b981',
  emerald: '#10b981',
  blue: '#38bdf8',
  sky: '#38bdf8',
  cyan: '#22d3ee',
  yellow: '#f59e0b',
  gold: '#f59e0b',
  amber: '#f59e0b',
  orange: '#f97316',
  purple: '#a855f7',
  violet: '#8b5cf6',
  white: '#f8fafc'
};

const DAY_TO_COL = {
  mon: 0, monday: 0,
  tue: 1, tues: 1, tuesday: 1,
  wed: 2, wednesday: 2,
  thu: 3, thur: 3, thurs: 3, thursday: 3,
  fri: 4, friday: 4,
  sat: 5, saturday: 5,
  sun: 6, sunday: 6
};

export const createInitialVisualState = () => ({
  customAnnotations: [],
  hiddenTypes: [], // e.g. ['arrow'], ['line']
  directionFilter: 'all', // all | vertical | horizontal | cross | diagonal | one_down | one_up
  hideRepeated: false,
  onlyExact: false,
  onlySelectedPattern: false,
  colorOverride: null,
  labelOffset: { dx: 0, dy: 0 },
  zoomScale: 1.0,
  lastActionNote: 'Ready for smart visual commands.'
});

const parseColorFromText = (lower) => {
  for (const [name, hex] of Object.entries(COLOR_MAP)) {
    if (new RegExp(`\\b${name}\\b`, 'i').test(lower)) return { name, hex };
  }
  return null;
};

const parseWeekDayRef = (text, lab) => {
  const refs = [];
  // Match patterns like "Wk 91 Wed", "week #92 tue", "w91 wed", "r91 c2"
  const re = /(?:wk|week|w|row|r)\s*#?\s*(\d{1,4})\s*(mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday|c\d)?/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const r = parseInt(m[1], 10) - 1;
    let c = 0;
    if (m[2]) {
      const tok = m[2].toLowerCase();
      if (tok.startsWith('c')) c = parseInt(tok.slice(1), 10) - 1;
      else c = DAY_TO_COL[tok] ?? 0;
    }
    if (r >= 0 && r < lab.rows && c >= 0 && c < lab.cols) {
      refs.push({ r, c, cell: lab.grid[r]?.[c] });
    }
  }
  return refs;
};

const findMostRecentNumberCell = (numStr, lab) => {
  if (!numStr) return null;
  if (numStr.length === 3) {
    const canon = normalizeMatkaPana(numStr);
    const hits = lab.byAnyPana.get(canon) || [];
    if (hits.length) {
      const last = hits[hits.length - 1];
      return { r: last.r, c: last.c, part: last.openPana === canon ? 'open' : 'close', cell: last };
    }
  } else if (numStr.length === 2) {
    const hits = lab.byJodi.get(numStr) || [];
    if (hits.length) {
      const last = hits[hits.length - 1];
      return { r: last.r, c: last.c, part: 'jodi', cell: last };
    }
  }
  return null;
};

/**
 * Executes a single canonical visual modification command against current VisualState.
 * Returns { nextState, historyOp: 'push'|'undo'|'redo'|'reset'|'restore'|'none', reply, analyzeNumber?, focusRow? }
 */
export const applySingleVisualCommand = (commandText, visualState, lab, selectedFinding = null) => {
  const raw = String(commandText || '').trim();
  if (!raw) return { nextState: visualState, historyOp: 'none', reply: 'Type a visual command first.' };
  const lower = raw.toLowerCase();

  // 1. Undo / Redo / Reset / Restore
  if (/^\s*(undo|back|revert)\b/.test(lower)) {
    return { nextState: visualState, historyOp: 'undo', reply: 'Undid last visual change.' };
  }
  if (/^\s*(redo|forward)\b/.test(lower)) {
    return { nextState: visualState, historyOp: 'redo', reply: 'Redid visual change.' };
  }
  if (/\b(restore\s+previous|previous\s+analysis)\b/.test(lower)) {
    return { nextState: visualState, historyOp: 'restore', reply: 'Restored previous saved visual analysis.' };
  }
  if (/\b(reset|clear\s+all|remove\s+all\s+drawings|clean\s+chart)\b/.test(lower)) {
    return {
      nextState: createInitialVisualState(),
      historyOp: 'reset',
      reply: 'Reset all custom visual overrides and restored default analysis view.'
    };
  }

  // 2. Analyze command shortcut ("analyze 120", "check 456")
  const anaMatch = lower.match(/\b(?:analyze|analyse|inspect|check)\s+(\d{1,3})\b/);
  if (anaMatch) {
    return {
      nextState: visualState,
      historyOp: 'none',
      analyzeNumber: anaMatch[1],
      reply: `Opened Multi-Possibility Number Analyzer for ${anaMatch[1]}.`
    };
  }

  const next = {
    ...visualState,
    customAnnotations: [...(visualState.customAnnotations || [])],
    hiddenTypes: [...(visualState.hiddenTypes || [])],
    labelOffset: { ...(visualState.labelOffset || { dx: 0, dy: 0 }) }
  };

  // 3. Zoom / Make larger / smaller
  if (/\b(larger|bigger|zoom\s*in|enlarge|increase\s*size)\b/.test(lower)) {
    next.zoomScale = Math.min(1.5, parseFloat((next.zoomScale + 0.15).toFixed(2)));
    next.lastActionNote = `Zoomed chart to ${Math.round(next.zoomScale * 100)}%.`;
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }
  if (/\b(smaller|zoom\s*out|compact|shrink|normal\s*size)\b/.test(lower)) {
    next.zoomScale = /\bnormal\b/.test(lower) ? 1.0 : Math.max(0.75, parseFloat((next.zoomScale - 0.15).toFixed(2)));
    next.lastActionNote = `Adjusted chart zoom to ${Math.round(next.zoomScale * 100)}%.`;
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }

  // 4. Move label right / left / up / down
  if (/\bmove\b.*\blabel\b|\blabel\b.*\b(right|left|up|down)\b/.test(lower)) {
    if (/\bright\b/.test(lower)) next.labelOffset.dx += 28;
    else if (/\bleft\b/.test(lower)) next.labelOffset.dx -= 28;
    if (/\bup\b/.test(lower)) next.labelOffset.dy -= 16;
    else if (/\bdown\b/.test(lower)) next.labelOffset.dy += 16;
    next.lastActionNote = `Shifted visual labels (dx=${next.labelOffset.dx}px, dy=${next.labelOffset.dy}px).`;
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }

  // 5. Remove arrows / lines / unnecessary drawings
  if (/\b(remove|hide|delete|clear)\b.*\b(arrow|arrows)\b/.test(lower)) {
    if (!next.hiddenTypes.includes('arrow')) next.hiddenTypes.push('arrow');
    next.customAnnotations = next.customAnnotations.filter((a) => a.type !== 'arrow');
    next.lastActionNote = 'Removed arrows from the visual layer.';
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }
  if (/\b(remove|hide|delete|clear)\b.*\b(line|lines)\b/.test(lower)) {
    if (!next.hiddenTypes.includes('line')) next.hiddenTypes.push('line');
    next.customAnnotations = next.customAnnotations.filter((a) => a.type !== 'line');
    next.lastActionNote = 'Removed connecting lines from the visual layer.';
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }
  if (/\b(remove\s+unnecessary|clean\s+clutter|only\s+selected|display\s+only\s+the\s+selected)\b/.test(lower)) {
    next.onlySelectedPattern = true;
    next.onlyExact = /\bunnecessary\b/.test(lower) ? true : next.onlyExact;
    next.lastActionNote = selectedFinding
      ? `Focused strictly on selected pattern: "${selectedFinding.title}".`
      : 'Enabled focused view (showing only the selected pattern).';
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }
  if (/\bshow\s+all\s+patterns?\b|\bshow\s+everything\b/.test(lower)) {
    next.onlySelectedPattern = false;
    next.directionFilter = 'all';
    next.hideRepeated = false;
    next.onlyExact = false;
    next.hiddenTypes = [];
    next.lastActionNote = 'Restored all patterns and visual annotations.';
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }

  // 6. Hide / show repeated numbers or approximate patterns
  if (/\b(hide|remove)\b.*\brepeat/.test(lower)) {
    next.hideRepeated = true;
    next.lastActionNote = 'Hidden repeated-number / bracket overlays.';
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }
  if (/\b(show\s+only\s+exact|hide\s+approx|verified\s+only)\b/.test(lower)) {
    next.onlyExact = true;
    next.lastActionNote = 'Filtered to EXACT verified mathematical patterns only.';
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }

  // 7. Directional / One-Up / One-Down filters
  if (/\b(show\s+only|only|filter|show\s+all)\b.*\b(vertical|one[\s-]?down|one[\s-]?up|cross|diagonal|horizontal)\b/.test(lower)) {
    if (/one[\s-]?down|\b-1\b/.test(lower)) {
      next.directionFilter = 'one_down';
      next.lastActionNote = 'Filtered visual analysis to One-Down (-1) relationships only.';
    } else if (/one[\s-]?up|\b\+1\b/.test(lower)) {
      next.directionFilter = 'one_up';
      next.lastActionNote = 'Filtered visual analysis to One-Up (+1) relationships only.';
    } else if (/\bvertical\b/.test(lower)) {
      next.directionFilter = 'vertical';
      next.lastActionNote = 'Showing ONLY Vertical relationships.';
    } else if (/\bhorizontal\b/.test(lower)) {
      next.directionFilter = 'horizontal';
      next.lastActionNote = 'Showing ONLY Horizontal relationships.';
    } else if (/\bdiagonal\b/.test(lower)) {
      next.directionFilter = 'diagonal';
      next.lastActionNote = 'Showing ONLY Diagonal relationships.';
    } else if (/\bcross\b/.test(lower)) {
      next.directionFilter = 'cross';
      next.lastActionNote = 'Showing ONLY Cross relationships.';
    }
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }

  // 8. Draw a line / arrow between two coordinates or two numbers!
  if (/\b(draw|connect|link)\b.*\b(line|arrow|between|to|and)\b/.test(lower)) {
    const colInfo = parseColorFromText(lower);
    const strokeHex = colInfo?.hex || '#22d3ee';
    const isArrow = /\barrow\b/.test(lower);

    let pts = parseWeekDayRef(raw, lab);
    if (pts.length < 2) {
      // Fallback: match two 2-3 digit numbers on the chart
      const nums = raw.match(/\b\d{2,3}\b/g) || [];
      if (nums.length >= 2) {
        const p1 = findMostRecentNumberCell(nums[0], lab);
        const p2 = findMostRecentNumberCell(nums[1], lab);
        if (p1 && p2) pts = [p1, p2];
      }
    }
    if (pts.length >= 2) {
      const [a, b] = pts;
      const dr = b.r - a.r;
      const dc = b.c - a.c;
      const ann = {
        id: `usr_conn_${Date.now()}`,
        type: isArrow ? 'arrow' : 'line',
        r1: a.r, c1: a.c, part1: a.part || 'jodi',
        r2: b.r, c2: b.c, part2: b.part || 'jodi',
        color: strokeHex,
        layerId: 'annotations',
        label: `Δ(${dr >= 0 ? `+${dr}` : dr}w, ${dc >= 0 ? `+${dc}` : dc}d)`
      };
      next.customAnnotations.push(ann);
      next.hiddenTypes = next.hiddenTypes.filter((t) => t !== ann.type);
      next.lastActionNote = `Drew ${ann.type} from ${formatCellShort(a.r, a.c)} to ${formatCellShort(b.r, b.c)} (${ann.label}).`;
      return { nextState: next, historyOp: 'push', reply: next.lastActionNote, focusRow: a.r };
    }
    return {
      nextState: visualState,
      historyOp: 'none',
      reply: 'Specify two cells or numbers to connect, e.g. "draw line between Wk 90 Wed and Wk 91 Tue" or "connect 69 and 32".'
    };
  }

  // 9. Highlight / circle / mark a specific number or week/day cell!
  if (/\b(highlight|circle|mark|box|show)\b/.test(lower)) {
    const colInfo = parseColorFromText(lower);
    const colorHex = colInfo?.hex || '#f59e0b';
    const shape = /\bcircle\b/.test(lower) ? 'circle' : 'rect';
    const refs = parseWeekDayRef(raw, lab);
    if (refs.length > 0) {
      refs.forEach((pt, idx) => {
        next.customAnnotations.push({
          id: `usr_hl_${Date.now()}_${idx}`,
          type: shape,
          r: pt.r, c: pt.c, part: 'jodi',
          color: colorHex,
          layerId: 'annotations',
          label: pt.cell?.jodi || formatCellShort(pt.r, pt.c)
        });
      });
      next.lastActionNote = `Highlighted ${refs.map((x) => formatCellShort(x.r, x.c)).join(', ')} in ${colInfo?.name || 'gold'}.`;
      return { nextState: next, historyOp: 'push', reply: next.lastActionNote, focusRow: refs[0].r };
    }

    const nums = raw.match(/\b\d{2,3}\b/g) || [];
    if (nums.length > 0) {
      const targetNum = nums[0];
      let foundCells = [];
      if (targetNum.length === 3) {
        const canon = normalizeMatkaPana(targetNum);
        foundCells = (lab.byAnyPana.get(canon) || []).slice(-12).map((c) => ({
          r: c.r, c: c.c, part: c.openPana === canon ? 'open' : 'close', label: canon
        }));
      } else {
        foundCells = (lab.byJodi.get(targetNum) || []).slice(-15).map((c) => ({
          r: c.r, c: c.c, part: 'jodi', label: targetNum
        }));
      }
      if (foundCells.length > 0) {
        foundCells.forEach((fc, idx) => {
          next.customAnnotations.push({
            id: `usr_num_${Date.now()}_${idx}`,
            type: shape,
            r: fc.r, c: fc.c, part: fc.part,
            color: colorHex,
            layerId: 'customRules',
            label: fc.label
          });
        });
        next.lastActionNote = `Highlighted ${foundCells.length} recent occurrence(s) of ${targetNum} in ${colInfo?.name || 'gold'}.`;
        return { nextState: next, historyOp: 'push', reply: next.lastActionNote, focusRow: foundCells[foundCells.length - 1].r };
      }
      return { nextState: visualState, historyOp: 'none', reply: `Number ${targetNum} was not found in ${lab.name}.` };
    }
  }

  // 10. Change highlight color globally
  const colorChange = parseColorFromText(lower);
  if (colorChange && /\b(color|colour|change|make|paint|set)\b/.test(lower)) {
    next.colorOverride = colorChange.hex;
    next.lastActionNote = `Changed highlight color to ${colorChange.name}.`;
    return { nextState: next, historyOp: 'push', reply: next.lastActionNote };
  }

  return {
    nextState: visualState,
    historyOp: 'none',
    reply: `Command not matched directly. Try: "highlight 69", "connect 69 and 32", "draw arrow between Wk 90 Wed and Wk 91 Thu", "show only vertical", "show all one-down", "remove arrows", "change color to emerald", "move label right", "make larger", "undo", or "reset".`
  };
};

/**
 * Public entry point: supports single OR compound multi-step commands in Telugu, Hindi,
 * Tenglish, English, and misspelled mobile text — with post-execution verification.
 */
export const applySmartVisualCommand = (commandText, visualState, lab, selectedFinding = null) =>
  executeCompoundVisualPlan(commandText, visualState, lab, selectedFinding, applySingleVisualCommand);
