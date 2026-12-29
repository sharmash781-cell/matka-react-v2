import React, { useRef, useCallback, useState, useEffect } from 'react';

// Fast point-to-segment squared distance
const distToSegment = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};

/**
 * Computes which (r, c) cells a list of user drawings intersects,
 * so "Scan Drawn" can analyze whatever cells the user circled or connected.
 */
export const extractCellsFromDrawings = ({
  userDrawings = [],
  theadHeight = 32,
  rowHeight = 38,
  colsInput = 7,
  totalRows = 0,
  numColPct = 8
}) => {
  const cells = [];
  const seen = new Set();
  const addCellAt = (xPct, y) => {
    const r = Math.floor((y - theadHeight) / rowHeight);
    if (r < 0 || r >= totalRows) return;
    if (xPct < numColPct) return;
    const dataSpan = 100 - numColPct;
    const c = Math.floor(((xPct - numColPct) / dataSpan) * colsInput);
    if (c < 0 || c >= colsInput) return;
    const key = `${r}_${c}`;
    if (!seen.has(key)) {
      seen.add(key);
      cells.push({ r, c });
    }
  };

  for (const d of userDrawings) {
    if (d.type === 'pen' && d.points?.length) {
      // Sample start, midpoint, end, and bounding center
      const pts = d.points;
      let minX = 100, maxX = 0, minY = Infinity, maxY = 0;
      for (const p of pts) {
        if (p.xPct < minX) minX = p.xPct;
        if (p.xPct > maxX) maxX = p.xPct;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      addCellAt((minX + maxX) / 2, (minY + maxY) / 2);
      const step = Math.max(1, Math.floor(pts.length / 8));
      for (let i = 0; i < pts.length; i += step) {
        addCellAt(pts[i].xPct, pts[i].y);
      }
    } else if (d.type === 'circle') {
      addCellAt(d.cxPct, d.cy);
    } else if (d.type === 'line' || d.type === 'arrow') {
      addCellAt(d.x1Pct, d.y1);
      addCellAt(d.x2Pct, d.y2);
    }
  }
  return cells;
};

/**
 * Zero-lag SVG Drawing & Bot Lines Layer.
 * Uses imperative SVG DOM updates during pointer drags -> 0 React re-renders per frame!
 */
export const ChartDrawOverlay = React.memo(({
  wrapRef,
  drawTool,
  drawColor,
  strokeWidth = 3,
  userDrawings = [],
  botAnnotations = [],
  theadHeight = 32,
  rowHeight = 38,
  colsInput = 7,
  totalRows = 0,
  numColPct = 8,
  onCommitStroke,
  onEraseHits
}) => {
  const isDrawingRef = useRef(false);
  const draftRef = useRef(null);
  const erasedThisDragRef = useRef({ userIds: new Set(), botIds: new Set() });

  // Direct DOM refs for 60fps zero-rerender live stroke preview
  const livePathRef = useRef(null);
  const liveCircleRef = useRef(null);
  const liveLineRef = useRef(null);
  const eraserCursorRef = useRef(null);
  const [measuredWidth, setMeasuredWidth] = useState(600);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const sync = () => setMeasuredWidth(Math.max(1, el.clientWidth || 600));
    sync();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(sync);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [wrapRef]);

  const colorMarkerId = (hex = '#ef4444') => `jwala-arrow-${hex.replace('#', '')}`;

  const getColCenterPct = useCallback((cIdx) => {
    const dataSpan = 100 - numColPct;
    const colW = dataSpan / Math.max(1, colsInput);
    return numColPct + (cIdx + 0.5) * colW;
  }, [colsInput, numColPct]);

  const getPt = useCallback((e) => {
    const wrap = wrapRef.current;
    if (!wrap) return null;
    const rect = wrap.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    const width = Math.max(1, rect.width);
    return { x, y, xPct: (x / width) * 100, width };
  }, [wrapRef]);

  const hideLivePreview = () => {
    if (livePathRef.current) livePathRef.current.setAttribute('d', '');
    if (liveCircleRef.current) liveCircleRef.current.setAttribute('r', '0');
    if (liveLineRef.current) {
      liveLineRef.current.setAttribute('x1', '0');
      liveLineRef.current.setAttribute('y1', '0');
      liveLineRef.current.setAttribute('x2', '0');
      liveLineRef.current.setAttribute('y2', '0');
    }
    if (eraserCursorRef.current) eraserCursorRef.current.setAttribute('r', '0');
  };

  const runEraseAt = useCallback((pt) => {
    const hitUser = [];
    const hitBot = [];
    const tol = 18;

    for (const d of userDrawings) {
      if (erasedThisDragRef.current.userIds.has(d.id)) continue;
      let hit = false;
      if (d.type === 'pen' && d.points?.length) {
        for (let i = 0; i < d.points.length; i++) {
          const px = (d.points[i].xPct / 100) * pt.width;
          const py = d.points[i].y;
          if (Math.hypot(pt.x - px, pt.y - py) <= tol) {
            hit = true;
            break;
          }
          if (i > 0) {
            const prevX = (d.points[i - 1].xPct / 100) * pt.width;
            const prevY = d.points[i - 1].y;
            if (distToSegment(pt.x, pt.y, prevX, prevY, px, py) <= tol) {
              hit = true;
              break;
            }
          }
        }
      } else if (d.type === 'circle') {
        const cx = (d.cxPct / 100) * pt.width;
        const dist = Math.hypot(pt.x - cx, pt.y - d.cy);
        if (dist <= d.rPx + tol) hit = true;
      } else if (d.type === 'line' || d.type === 'arrow') {
        const x1 = (d.x1Pct / 100) * pt.width;
        const x2 = (d.x2Pct / 100) * pt.width;
        if (distToSegment(pt.x, pt.y, x1, d.y1, x2, d.y2) <= tol) hit = true;
      }
      if (hit) {
        erasedThisDragRef.current.userIds.add(d.id);
        hitUser.push(d.id);
      }
    }

    for (const b of botAnnotations) {
      if (!b.id || erasedThisDragRef.current.botIds.has(b.id)) continue;
      let hit = false;
      if (b.type === 'circle' && b.r !== undefined && b.c !== undefined) {
        const cx = (getColCenterPct(b.c) / 100) * pt.width;
        const cy = theadHeight + (b.r + 0.5) * rowHeight;
        const cellW = ((100 - numColPct) / Math.max(1, colsInput) / 100) * pt.width;
        if (Math.abs(pt.x - cx) <= cellW * 0.55 && Math.abs(pt.y - cy) <= rowHeight * 0.55) {
          hit = true;
        }
      } else if (b.type === 'line' && b.from && b.to) {
        const x1 = (getColCenterPct(b.from.c) / 100) * pt.width;
        const y1 = theadHeight + (b.from.r + 0.5) * rowHeight;
        const x2 = (getColCenterPct(b.to.c) / 100) * pt.width;
        const y2 = theadHeight + (b.to.r + 0.5) * rowHeight;
        if (distToSegment(pt.x, pt.y, x1, y1, x2, y2) <= tol) hit = true;
      }
      if (hit) {
        erasedThisDragRef.current.botIds.add(b.id);
        hitBot.push(b.id);
      }
    }

    if (hitUser.length > 0 || hitBot.length > 0) {
      onEraseHits(hitUser, hitBot);
    }
  }, [userDrawings, botAnnotations, getColCenterPct, theadHeight, rowHeight, colsInput, onEraseHits]);

  const handlePointerDown = useCallback((e) => {
    if (drawTool === 'inspect') return;
    const pt = getPt(e);
    if (!pt) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {}

    isDrawingRef.current = true;
    erasedThisDragRef.current = { userIds: new Set(), botIds: new Set() };

    if (drawTool === 'erase') {
      if (eraserCursorRef.current) {
        eraserCursorRef.current.setAttribute('cx', String(pt.x));
        eraserCursorRef.current.setAttribute('cy', String(pt.y));
        eraserCursorRef.current.setAttribute('r', '16');
      }
      runEraseAt(pt);
      return;
    }

    if (drawTool === 'pen') {
      draftRef.current = {
        id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'pen',
        color: drawColor,
        strokeWidth,
        points: [{ xPct: pt.xPct, y: pt.y }]
      };
      if (livePathRef.current) {
        livePathRef.current.setAttribute('stroke', drawColor);
        livePathRef.current.setAttribute('stroke-width', String(strokeWidth));
        livePathRef.current.setAttribute('d', `M ${pt.x} ${pt.y}`);
      }
    } else if (drawTool === 'circle') {
      draftRef.current = {
        id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'circle',
        color: drawColor,
        strokeWidth,
        cxPct: pt.xPct,
        cy: pt.y,
        startX: pt.x,
        startY: pt.y,
        rPx: 18
      };
      if (liveCircleRef.current) {
        liveCircleRef.current.setAttribute('stroke', drawColor);
        liveCircleRef.current.setAttribute('stroke-width', String(strokeWidth));
        liveCircleRef.current.setAttribute('cx', String(pt.x));
        liveCircleRef.current.setAttribute('cy', String(pt.y));
        liveCircleRef.current.setAttribute('r', '18');
      }
    } else if (drawTool === 'line' || drawTool === 'arrow') {
      draftRef.current = {
        id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: drawTool,
        color: drawColor,
        strokeWidth,
        x1Pct: pt.xPct,
        y1: pt.y,
        x2Pct: pt.xPct,
        y2: pt.y
      };
      if (liveLineRef.current) {
        liveLineRef.current.setAttribute('stroke', drawColor);
        liveLineRef.current.setAttribute('stroke-width', String(strokeWidth));
        liveLineRef.current.setAttribute('x1', String(pt.x));
        liveLineRef.current.setAttribute('y1', String(pt.y));
        liveLineRef.current.setAttribute('x2', String(pt.x));
        liveLineRef.current.setAttribute('y2', String(pt.y));
        liveLineRef.current.setAttribute('marker-end', drawTool === 'arrow' ? `url(#${colorMarkerId(drawColor)})` : '');
      }
    }
  }, [drawTool, drawColor, strokeWidth, getPt, runEraseAt]);

  const handlePointerMove = useCallback((e) => {
    if (!isDrawingRef.current || drawTool === 'inspect') return;
    const pt = getPt(e);
    if (!pt) return;

    if (drawTool === 'erase') {
      if (eraserCursorRef.current) {
        eraserCursorRef.current.setAttribute('cx', String(pt.x));
        eraserCursorRef.current.setAttribute('cy', String(pt.y));
      }
      runEraseAt(pt);
      return;
    }

    const draft = draftRef.current;
    if (!draft) return;

    if (draft.type === 'pen') {
      const last = draft.points[draft.points.length - 1];
      const lx = (last.xPct / 100) * pt.width;
      // Thin out sub-3px micro-jitter for buttery performance & lighter strokes
      if (Math.hypot(pt.x - lx, pt.y - last.y) < 3) return;
      draft.points.push({ xPct: pt.xPct, y: pt.y });
      if (livePathRef.current) {
        const prevD = livePathRef.current.getAttribute('d') || '';
        livePathRef.current.setAttribute('d', `${prevD} L ${pt.x} ${pt.y}`);
      }
    } else if (draft.type === 'circle') {
      const r = Math.max(12, Math.min(95, Math.hypot(pt.x - draft.startX, pt.y - draft.startY)));
      draft.rPx = r;
      if (liveCircleRef.current) {
        liveCircleRef.current.setAttribute('r', String(r));
      }
    } else if (draft.type === 'line' || draft.type === 'arrow') {
      draft.x2Pct = pt.xPct;
      draft.y2 = pt.y;
      if (liveLineRef.current) {
        liveLineRef.current.setAttribute('x2', String(pt.x));
        liveLineRef.current.setAttribute('y2', String(pt.y));
      }
    }
  }, [drawTool, getPt, runEraseAt]);

  const handlePointerUp = useCallback((e) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_) {}

    if (draftRef.current && drawTool !== 'erase') {
      const committed = draftRef.current;
      draftRef.current = null;
      hideLivePreview();
      // Ignore single-point accidental pen taps unless circle
      if (committed.type !== 'pen' || committed.points.length >= 2) {
        onCommitStroke(committed);
      }
    } else {
      draftRef.current = null;
      hideLivePreview();
    }
  }, [drawTool, onCommitStroke]);

  const botLines = botAnnotations.filter((a) => a.type === 'line' && a.from && a.to);
  const wrapWidth = wrapRef.current?.clientWidth || measuredWidth;
  const totalHeight = theadHeight + totalRows * rowHeight;
  const interactive = drawTool !== 'inspect';

  return (
    <svg
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`absolute inset-0 w-full z-30 ${
        interactive
          ? drawTool === 'erase'
            ? 'pointer-events-auto cursor-cell touch-none'
            : 'pointer-events-auto cursor-crosshair touch-none'
          : 'pointer-events-none'
      }`}
      style={{ height: `${totalHeight}px` }}
    >
      <defs>
        {['#ef4444', '#06b6d4', '#f59e0b', '#10b981', '#ec4899'].map((hex) => (
          <marker
            key={hex}
            id={colorMarkerId(hex)}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={hex} />
          </marker>
        ))}
      </defs>

      {/* Bot Connecting Lines */}
      {botLines.map((ln) => {
        const x1 = `${getColCenterPct(ln.from.c)}%`;
        const y1 = theadHeight + (ln.from.r + 0.5) * rowHeight;
        const x2 = `${getColCenterPct(ln.to.c)}%`;
        const y2 = theadHeight + (ln.to.r + 0.5) * rowHeight;
        return (
          <line
            key={ln.id}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={ln.color || '#ef4444'}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="6 4"
            opacity="0.9"
          />
        );
      })}

      {/* Committed User Drawings */}
      {userDrawings.map((d) => {
        const sw = d.strokeWidth || 3;
        if (d.type === 'pen' && d.points?.length > 1) {
          const pathD = d.points
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(p.xPct / 100) * wrapWidth} ${p.y}`)
            .join(' ');
          return (
            <path
              key={d.id}
              d={pathD}
              fill="none"
              stroke={d.color}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        }
        if (d.type === 'circle') {
          return (
            <circle
              key={d.id}
              cx={`${d.cxPct}%`}
              cy={d.cy}
              r={d.rPx}
              fill="none"
              stroke={d.color}
              strokeWidth={sw}
            />
          );
        }
        if (d.type === 'line' || d.type === 'arrow') {
          return (
            <line
              key={d.id}
              x1={`${d.x1Pct}%`}
              y1={d.y1}
              x2={`${d.x2Pct}%`}
              y2={d.y2}
              stroke={d.color}
              strokeWidth={sw}
              strokeLinecap="round"
              markerEnd={d.type === 'arrow' ? `url(#${colorMarkerId(d.color)})` : undefined}
            />
          );
        }
        return null;
      })}

      {/* Live 60fps Imperative Preview Elements (Updated directly via DOM refs!) */}
      <path
        ref={livePathRef}
        d=""
        fill="none"
        stroke={drawColor}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        ref={liveCircleRef}
        cx="0"
        cy="0"
        r="0"
        fill="none"
        stroke={drawColor}
        strokeWidth={strokeWidth}
      />
      <line
        ref={liveLineRef}
        x1="0"
        y1="0"
        x2="0"
        y2="0"
        stroke={drawColor}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <circle
        ref={eraserCursorRef}
        cx="0"
        cy="0"
        r="0"
        fill="rgba(244, 63, 94, 0.22)"
        stroke="#f43f5e"
        strokeWidth="2"
        strokeDasharray="4 2"
      />
    </svg>
  );
});
