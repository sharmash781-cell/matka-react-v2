// Interactive 8-Layer Chart Renderer + Pixel-Exact Coordinate SVG Visual Pattern Drawer
// Requirement #4 (Visual Pattern Drawer) & Requirement #6 (Multi-Layer Analysis)
// Renders BOTH Pana (3-digit vertical Open | Jodi | 3-digit vertical Close) and Jodi charts
// strictly read-only (never mutates original chart data).

import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { DAY_SHORT, formatCellShort } from '../ai/patternLab/chartNormalizer';

export const PatternVisualCanvas = React.memo(({
  lab,
  layers,
  annotations = [],
  visualState,
  windowStartRow = 0,
  windowEndRow = 0,
  connectMode = false,
  pendingConnectCell = null,
  selectedCellKey = null,
  onCellClick
}) => {
  const containerRef = useRef(null);
  const cellRefs = useRef(new Map());
  const [svgSize, setSvgSize] = useState({ w: 0, h: 0 });
  const [boxMap, setBoxMap] = useState(new Map());

  const safeStart = Math.max(0, windowStartRow);
  // Include 1 extra row at the end when nextTarget sits on a new week row
  const maxRenderRow = Math.max(lab.rows, lab.nextTarget ? lab.nextTarget.r + 1 : lab.rows);
  const safeEnd = Math.min(maxRenderRow, Math.max(safeStart + 1, windowEndRow));

  const visibleRowIndices = useMemo(() => {
    const out = [];
    for (let r = safeStart; r < safeEnd; r++) out.push(r);
    return out;
  }, [safeStart, safeEnd]);

  // Filter annotations according to active 8-layer toggles & VisualState filters
  const activeAnnotations = useMemo(() => {
    if (!layers.annotations && !layers.crossDir && !layers.mathPattern && !layers.historical && !layers.customRules) {
      return [];
    }
    const hidden = new Set(visualState?.hiddenTypes || []);
    return (annotations || []).filter((ann) => {
      if (!ann) return false;
      if (hidden.has(ann.type)) return false;
      const lId = ann.layerId || (ann.type === 'arrow' || ann.type === 'line' ? 'crossDir' : 'annotations');
      if (lId === 'annotations' && !layers.annotations) return false;
      if (lId === 'crossDir' && !layers.crossDir && !layers.annotations) return false;
      if (lId === 'mathPattern' && !layers.mathPattern) return false;
      if (lId === 'historical' && !layers.historical) return false;
      if (lId === 'customRules' && !layers.customRules) return false;

      // Keep only annotations whose rows intersect the visible window
      if (ann.type === 'arrow' || ann.type === 'line') {
        const in1 = ann.r1 >= safeStart && ann.r1 < safeEnd;
        const in2 = ann.r2 >= safeStart && ann.r2 < safeEnd;
        return in1 && in2;
      }
      return ann.r >= safeStart && ann.r < safeEnd;
    });
  }, [annotations, layers, visualState?.hiddenTypes, safeStart, safeEnd]);

  // Measure pixel-exact cell DOM boxes relative to containerRef so SVG drawings never drift
  const measureBoxes = useCallback(() => {
    const host = containerRef.current;
    if (!host) return;
    const hRect = host.getBoundingClientRect();
    if (hRect.width <= 0 || hRect.height <= 0) return;

    const nextMap = new Map();
    cellRefs.current.forEach((el, key) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      nextMap.set(key, {
        x: rect.left - hRect.left,
        y: rect.top - hRect.top,
        w: rect.width,
        h: rect.height
      });
    });
    setSvgSize({ w: hRect.width, h: hRect.height });
    setBoxMap(nextMap);
  }, []);

  useEffect(() => {
    const id = requestAnimationFrame(measureBoxes);
    const host = containerRef.current;
    let ro = null;
    if (host && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measureBoxes());
      ro.observe(host);
    }
    window.addEventListener('resize', measureBoxes);
    return () => {
      cancelAnimationFrame(id);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measureBoxes);
    };
  }, [measureBoxes, visibleRowIndices, lab.name, layers, visualState?.zoomScale, activeAnnotations.length]);

  const registerCellRef = useCallback((key, el) => {
    if (el) cellRefs.current.set(key, el);
    else cellRefs.current.delete(key);
  }, []);

  // Compute exact anchor point (x, y) inside cell for 'open', 'jodi', 'close', or 'both'
  const getAnchor = (r, c, part = 'jodi') => {
    const b = boxMap.get(`${r}_${c}`);
    if (!b) return null;
    const isPana = lab.kind === 'pana';
    if (!isPana || part === 'jodi' || part === 'both') {
      return { x: b.x + b.w * 0.5, y: b.y + b.h * 0.5, box: b };
    }
    if (part === 'open') {
      return { x: b.x + b.w * 0.17, y: b.y + b.h * 0.5, box: b };
    }
    if (part === 'close') {
      return { x: b.x + b.w * 0.83, y: b.y + b.h * 0.5, box: b };
    }
    return { x: b.x + b.w * 0.5, y: b.y + b.h * 0.5, box: b };
  };

  // Unique colors for SVG arrow markers
  const uniqueColors = useMemo(() => {
    const s = new Set(['#f59e0b', '#10b981', '#38bdf8', '#ec4899', '#a855f7', '#22d3ee', '#f43f5e', '#f97316']);
    if (visualState?.colorOverride) s.add(visualState.colorOverride);
    activeAnnotations.forEach((a) => { if (a.color) s.add(a.color); });
    return Array.from(s);
  }, [activeAnnotations, visualState?.colorOverride]);

  // Cell highlight lookup for subtle cell background tinting
  const cellTintMap = useMemo(() => {
    const map = new Map();
    activeAnnotations.forEach((a) => {
      const col = visualState?.colorOverride || a.color || '#f59e0b';
      if (a.r !== undefined && a.c !== undefined) {
        map.set(`${a.r}_${a.c}`, col);
      }
      if (a.r1 !== undefined && a.c1 !== undefined && !map.has(`${a.r1}_${a.c1}`)) {
        map.set(`${a.r1}_${a.c1}`, col);
      }
      if (a.r2 !== undefined && a.c2 !== undefined) {
        map.set(`${a.r2}_${a.c2}`, col);
      }
    });
    return map;
  }, [activeAnnotations, visualState?.colorOverride]);

  const zoom = visualState?.zoomScale || 1.0;
  const labelDx = visualState?.labelOffset?.dx || 0;
  const labelDy = visualState?.labelOffset?.dy || 0;

  return (
    <div className="w-full overflow-x-auto rounded-2xl border border-slate-700/80 bg-[#fcf3e3] shadow-2xl">
      <div
        ref={containerRef}
        className="relative min-w-[540px] select-none"
        style={{
          fontSize: `${Math.round(12 * zoom)}px`
        }}
      >
        <table className="w-full border-collapse table-fixed text-slate-950">
          <thead>
            <tr className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-amber-300 border-b-2 border-amber-500/60">
              <th className="w-[74px] sm:w-[92px] py-2 px-1 text-[10px] font-black uppercase tracking-wider border-r border-slate-700 text-center">
                Wk / Date
              </th>
              {Array.from({ length: lab.cols }, (_, c) => (
                <th key={c} className="py-2 px-1 text-[11px] font-black uppercase tracking-wider border-r border-slate-700 last:border-r-0 text-center">
                  {DAY_SHORT[c] || `Col ${c + 1}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRowIndices.map((r) => {
              const rowArr = lab.grid[r] || [];
              const dateStr = lab.dates?.[r] ? String(lab.dates[r]).replace(/\s*\n\s*/g, ' ') : '';
              return (
                <tr key={r} className="border-b border-amber-900/20 odd:bg-[#fffaf0] even:bg-[#fdf0d7]">
                  <td className="px-1 py-1.5 border-r border-amber-900/25 bg-amber-100/70 text-center align-middle">
                    <div className="font-mono font-black text-[11px] text-slate-900 leading-none">#{r + 1}</div>
                    {dateStr && (
                      <div className="text-[8px] font-bold text-slate-600 leading-tight mt-0.5 truncate" title={dateStr}>
                        {dateStr.split('To')[0]?.trim()}
                      </div>
                    )}
                  </td>
                  {Array.from({ length: lab.cols }, (_, c) => {
                    const cell = rowArr[c] || null;
                    const key = `${r}_${c}`;
                    const isNextTarget = lab.nextTarget && lab.nextTarget.r === r && lab.nextTarget.c === c;
                    const isSelected = selectedCellKey === key;
                    const isConnectSrc = pendingConnectCell && pendingConnectCell.r === r && pendingConnectCell.c === c;
                    const tint = cellTintMap.get(key);

                    return (
                      <td
                        key={c}
                        ref={(el) => registerCellRef(key, el)}
                        onClick={() => onCellClick && onCellClick({ r, c, cell })}
                        className={`relative border-r border-amber-900/20 last:border-r-0 p-1 text-center align-middle transition-colors ${
                          connectMode ? 'cursor-crosshair hover:bg-cyan-200/60' : 'cursor-pointer hover:bg-amber-200/50'
                        } ${isNextTarget ? 'bg-amber-200/45 ring-2 ring-inset ring-amber-500/80' : ''}`}
                        style={{
                          backgroundColor: isConnectSrc
                            ? 'rgba(34,211,238,0.30)'
                            : isSelected
                            ? 'rgba(56,189,248,0.22)'
                            : tint
                            ? `${tint}18`
                            : undefined,
                          minHeight: lab.kind === 'pana' ? `${Math.round(54 * zoom)}px` : `${Math.round(38 * zoom)}px`
                        }}
                      >
                        {/* LAYER 1: ORIGINAL READ-ONLY CHART DATA */}
                        {cell && (cell.isComplete || cell.isLiveOpenOnly) ? (
                          lab.kind === 'pana' ? (
                            <div className="flex items-center justify-between gap-0.5 px-0.5">
                              {/* Vertical Open Pana */}
                              <div className="flex flex-col items-center leading-[1.05] font-mono font-bold text-[10px] text-slate-800 w-3.5">
                                {cell.openPana ? (
                                  <>
                                    <span>{cell.openPana[0]}</span>
                                    <span>{cell.openPana[1]}</span>
                                    <span>{cell.openPana[2]}</span>
                                  </>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </div>

                              {/* Center Jodi + Optional Layer 2 & 3 Micro-Tags */}
                              <div className="flex flex-col items-center justify-center flex-1 min-w-0">
                                <span
                                  className={`font-black leading-none tracking-tight ${
                                    cell.isRed ? 'text-red-600' : 'text-slate-950'
                                  }`}
                                  style={{ fontSize: `${Math.round(16 * zoom)}px` }}
                                >
                                  {cell.jodi || (cell.open !== null ? `${cell.open}*` : '--')}
                                </span>

                                {/* LAYER 2: NUMBER RECOGNITION BADGES */}
                                {layers.recognition && cell.isComplete && (
                                  <div className="flex items-center justify-center gap-0.5 mt-0.5 flex-wrap">
                                    {cell.isRed && (
                                      <span className="text-[7px] font-black px-1 rounded bg-red-600 text-white leading-tight">
                                        {cell.isTwin ? 'TW' : 'RD'}
                                      </span>
                                    )}
                                    {cell.openType === 'DP' && (
                                      <span className="text-[7px] font-black px-0.5 rounded bg-indigo-600 text-white leading-tight">
                                        oDP
                                      </span>
                                    )}
                                    {cell.closeType === 'DP' && (
                                      <span className="text-[7px] font-black px-0.5 rounded bg-purple-600 text-white leading-tight">
                                        cDP
                                      </span>
                                    )}
                                  </div>
                                )}

                                {/* LAYER 3: PANNA & JODI MATH LAYER (T / D / Fam) */}
                                {layers.pannaJodi && cell.isComplete && (
                                  <div className="text-[7.5px] font-mono font-bold text-sky-800 leading-tight mt-0.5">
                                    T{cell.total}·D{cell.diff}
                                  </div>
                                )}
                              </div>

                              {/* Vertical Close Pana */}
                              <div className="flex flex-col items-center leading-[1.05] font-mono font-bold text-[10px] text-slate-800 w-3.5">
                                {cell.closePana ? (
                                  <>
                                    <span>{cell.closePana[0]}</span>
                                    <span>{cell.closePana[1]}</span>
                                    <span>{cell.closePana[2]}</span>
                                  </>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center justify-center py-0.5">
                              <span
                                className={`font-black leading-none ${
                                  cell.isRed ? 'text-red-600' : 'text-slate-950'
                                }`}
                                style={{ fontSize: `${Math.round(15 * zoom)}px` }}
                              >
                                {cell.jodi || (cell.open !== null ? `${cell.open}*` : '--')}
                              </span>
                              <div className="flex items-center gap-0.5 mt-0.5">
                                {layers.recognition && cell.isRed && (
                                  <span className="text-[7px] font-black px-1 rounded bg-red-600 text-white leading-tight">
                                    {cell.isTwin ? 'TW' : 'RD'}
                                  </span>
                                )}
                                {layers.pannaJodi && cell.isComplete && (
                                  <span className="text-[7.5px] font-mono font-bold text-sky-800 leading-tight">
                                    T{cell.total}·D{cell.diff}
                                  </span>
                                )}
                              </div>
                            </div>
                          )
                        ) : isNextTarget ? (
                          <div className="flex flex-col items-center justify-center py-1">
                            <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 shadow">
                              TODAY
                            </span>
                            <span className="text-[8px] font-mono font-bold text-amber-900 mt-0.5">
                              {formatCellShort(r, c)}
                            </span>
                          </div>
                        ) : cell?.holiday ? (
                          <span className="font-mono font-bold text-slate-400 text-xs">**</span>
                        ) : (
                          <span className="text-slate-300 text-[10px]">·</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* LAYER 8 / LAYER 6: PIXEL-EXACT COORDINATE SVG PATTERN OVERLAY */}
        {svgSize.w > 0 && svgSize.h > 0 && activeAnnotations.length > 0 && (
          <svg
            width={svgSize.w}
            height={svgSize.h}
            viewBox={`0 0 ${svgSize.w} ${svgSize.h}`}
            className="absolute inset-0 pointer-events-none z-20 overflow-visible"
          >
            <defs>
              {uniqueColors.map((hex) => {
                const safeId = `ai-arr-${hex.replace('#', '')}`;
                return (
                  <marker
                    key={safeId}
                    id={safeId}
                    markerWidth="8"
                    markerHeight="8"
                    refX="6.5"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon points="0 0.5, 7 3.5, 0 6.5" fill={hex} />
                  </marker>
                );
              })}
            </defs>

            {activeAnnotations.map((ann) => {
              const stroke = visualState?.colorOverride || ann.color || '#f59e0b';

              if (ann.type === 'circle') {
                const pt = getAnchor(ann.r, ann.c, ann.part);
                if (!pt) return null;
                const rad = Math.min(pt.box.w, pt.box.h) * (ann.part === 'jodi' ? 0.36 : 0.28);
                return (
                  <g key={ann.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={Math.max(11, rad)}
                      fill={`${stroke}20`}
                      stroke={stroke}
                      strokeWidth="2.4"
                      strokeDasharray={ann.dashed ? '4 3' : undefined}
                    />
                    {ann.label && (
                      <g transform={`translate(${pt.x + labelDx}, ${pt.y - Math.max(13, rad) - 5 + labelDy})`}>
                        <rect
                          x={-Math.max(18, ann.label.length * 3.2)}
                          y={-9}
                          width={Math.max(36, ann.label.length * 6.4)}
                          height={13}
                          rx={4}
                          fill="#0f172a"
                          fillOpacity="0.92"
                          stroke={stroke}
                          strokeWidth="1"
                        />
                        <text
                          x={0}
                          y={0.5}
                          textAnchor="middle"
                          fill={stroke}
                          fontSize="8.5"
                          fontWeight="800"
                          fontFamily="monospace"
                        >
                          {ann.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              }

              if (ann.type === 'rect') {
                const pt = getAnchor(ann.r, ann.c, ann.part);
                if (!pt) return null;
                const b = pt.box;
                let rx = b.x + 2, ry = b.y + 2, rw = b.w - 4, rh = b.h - 4;
                if (lab.kind === 'pana' && ann.part === 'open') {
                  rw = Math.max(18, b.w * 0.28);
                } else if (lab.kind === 'pana' && ann.part === 'close') {
                  rw = Math.max(18, b.w * 0.28);
                  rx = b.x + b.w - rw - 2;
                }
                return (
                  <g key={ann.id}>
                    <rect
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      rx={6}
                      fill={`${stroke}1c`}
                      stroke={stroke}
                      strokeWidth="2.4"
                      strokeDasharray={ann.dashed ? '5 3' : undefined}
                    />
                    {ann.label && (
                      <g transform={`translate(${rx + rw / 2 + labelDx}, ${ry - 5 + labelDy})`}>
                        <rect
                          x={-Math.max(18, ann.label.length * 3.1)}
                          y={-9}
                          width={Math.max(36, ann.label.length * 6.2)}
                          height={13}
                          rx={4}
                          fill="#0f172a"
                          fillOpacity="0.92"
                          stroke={stroke}
                          strokeWidth="1"
                        />
                        <text
                          x={0}
                          y={0.5}
                          textAnchor="middle"
                          fill="#f8fafc"
                          fontSize="8.2"
                          fontWeight="800"
                          fontFamily="monospace"
                        >
                          {ann.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              }

              if (ann.type === 'line' || ann.type === 'arrow') {
                const p1 = getAnchor(ann.r1, ann.c1, ann.part1);
                const p2 = getAnchor(ann.r2, ann.c2, ann.part2);
                if (!p1 || !p2) return null;
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const dist = Math.hypot(dx, dy) || 1;
                const pad = Math.min(14, dist * 0.22);
                const x1 = p1.x + (dx / dist) * pad;
                const y1 = p1.y + (dy / dist) * pad;
                const x2 = p2.x - (dx / dist) * pad;
                const y2 = p2.y - (dy / dist) * pad;
                const mx = (x1 + x2) / 2 + labelDx;
                const my = (y1 + y2) / 2 + labelDy;
                const markerUrl = ann.type === 'arrow' ? `url(#ai-arr-${stroke.replace('#', '')})` : undefined;

                return (
                  <g key={ann.id}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#0f172a"
                      strokeOpacity="0.45"
                      strokeWidth="4.4"
                      strokeLinecap="round"
                    />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={stroke}
                      strokeWidth="2.4"
                      strokeDasharray={ann.dashed ? '6 4' : undefined}
                      strokeLinecap="round"
                      markerEnd={markerUrl}
                    />
                    {ann.label && (
                      <g transform={`translate(${mx}, ${my})`}>
                        <rect
                          x={-Math.max(22, ann.label.length * 3.1)}
                          y={-8}
                          width={Math.max(44, ann.label.length * 6.2)}
                          height={15}
                          rx={5}
                          fill="#0f172a"
                          fillOpacity="0.94"
                          stroke={stroke}
                          strokeWidth="1.1"
                        />
                        <text
                          x={0}
                          y={2.5}
                          textAnchor="middle"
                          fill="#fde68a"
                          fontSize="8.5"
                          fontWeight="800"
                          fontFamily="monospace"
                        >
                          {ann.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              }

              return null;
            })}
          </svg>
        )}
      </div>
    </div>
  );
});
