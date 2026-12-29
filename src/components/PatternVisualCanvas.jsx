// Interactive 8-Layer Fit-to-Screen Chart Renderer + Pixel-Exact Coordinate SVG Visual Pattern Drawer
// Fits 100% edge-to-edge on mobile phones (360px/390px) & desktop for BOTH 5-day and 7-day Pana & Jodi charts
// Strictly read-only: never mutates original chart data.

import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { DAY_SHORT, formatCellShort } from '../ai/patternLab/chartNormalizer';

const shortWeekDate = (raw = '') => {
  if (!raw) return '';
  const first = String(raw).replace(/\s*\n\s*/g, ' ').split(/to/i)[0]?.trim() || '';
  // Convert DD/MM/YYYY -> DD/MM so it fits cleanly inside compact mobile week column
  const m = first.match(/^(\d{2}[\/\-]\d{2})[\/\-]\d{2,4}$/);
  return m ? m[1] : first.slice(0, 5);
};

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
      return { x: b.x + b.w * 0.15, y: b.y + b.h * 0.5, box: b };
    }
    if (part === 'close') {
      return { x: b.x + b.w * 0.85, y: b.y + b.h * 0.5, box: b };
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

  // Subtle cell background tinting for annotated cells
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
  const isZoomedIn = zoom > 1.04;
  const labelDx = visualState?.labelOffset?.dx || 0;
  const labelDy = visualState?.labelOffset?.dy || 0;
  const isPana = lab.kind === 'pana';

  // Clamp SVG label pill horizontally so Monday/Sunday edge labels never clip off mobile screen
  const clampPillX = (x, pillW) => {
    if (!svgSize.w) return x;
    const half = pillW / 2 + 2;
    return Math.max(half, Math.min(svgSize.w - half, x));
  };

  return (
    <div
      className={`w-full ${
        isZoomedIn ? 'overflow-x-auto' : 'overflow-x-clip'
      } rounded-xl border border-slate-700/80 ${isPana ? 'bg-[#ffe4c4]' : 'bg-[#fff7e6]'} shadow-xl`}
    >
      <div
        ref={containerRef}
        className="relative w-full select-none"
        style={isZoomedIn ? { width: `${Math.round(100 * zoom)}%` } : undefined}
      >
        <table
          className={`w-full border-collapse table-fixed text-slate-950 ${
            isPana ? 'pana-chart-table' : ''
          }`}
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          <thead>
            <tr className="bg-[#fbbf24] text-slate-950 border-b-2 border-slate-700">
              <th className="w-[34px] sm:w-[74px] py-1.5 px-0.5 text-[9px] sm:text-xs font-black uppercase bg-[#f59e0b] border border-slate-700 text-center">
                #
              </th>
              {Array.from({ length: lab.cols }, (_, c) => (
                <th
                  key={c}
                  className="py-1.5 px-0 text-[10px] sm:text-xs font-black uppercase border border-slate-700 text-center"
                >
                  {DAY_SHORT[c] || `C${c + 1}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRowIndices.map((r) => {
              const rowArr = lab.grid[r] || [];
              const shortDate = shortWeekDate(lab.dates?.[r]);
              return (
                <tr key={r} className="odd:bg-[#fffaf0] even:bg-[#ffedd5]">
                  <td className="px-0.5 py-0.5 border border-slate-600/70 bg-[#fde68a]/80 text-center align-middle overflow-hidden">
                    <div className="font-mono font-black text-[9px] sm:text-[11px] text-slate-900 leading-none">
                      {r + 1}
                    </div>
                    {shortDate && (
                      <div
                        className="text-[7px] sm:text-[9px] font-bold text-slate-700 leading-tight mt-0.5 truncate"
                        title={lab.dates?.[r] || ''}
                      >
                        {shortDate}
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
                        className={`relative border border-slate-600/70 p-0 text-center align-middle overflow-hidden transition-colors ${
                          connectMode ? 'cursor-crosshair hover:bg-cyan-200/60' : 'cursor-pointer hover:bg-amber-200/60'
                        } ${isNextTarget ? 'bg-amber-200/70 ring-2 ring-inset ring-amber-500' : ''}`}
                        style={{
                          backgroundColor: isConnectSrc
                            ? 'rgba(34,211,238,0.34)'
                            : isSelected
                            ? 'rgba(56,189,248,0.24)'
                            : tint
                            ? `${tint}20`
                            : undefined,
                          height: isPana
                            ? `${Math.round(44 * Math.min(1.25, Math.max(0.85, zoom)))}px`
                            : `${Math.round(36 * Math.min(1.25, Math.max(0.85, zoom)))}px`
                        }}
                      >
                        {/* LAYER 1: ORIGINAL READ-ONLY CHART DATA (100% Fit-to-Screen DPBoss Geometry) */}
                        {cell && (cell.isComplete || cell.isLiveOpenOnly) ? (
                          isPana ? (
                            <div className="flex items-center justify-between w-full h-full px-[1.5px] sm:px-1.5 gap-0">
                              {/* Vertical Open Pana */}
                              <div className="w-[9.5px] sm:w-[17px] shrink-0 flex flex-col items-center justify-center leading-[1.06] font-extrabold italic text-[8.5px] sm:text-[12.5px] text-slate-900">
                                {cell.openPana ? (
                                  <>
                                    <span>{cell.openPana[0]}</span>
                                    <span>{cell.openPana[1]}</span>
                                    <span>{cell.openPana[2]}</span>
                                  </>
                                ) : (
                                  <span className="text-slate-400 not-italic">-</span>
                                )}
                              </div>

                              {/* Center Jodi + Optional Layer 2 & 3 Micro-Tags */}
                              <div className="flex flex-col items-center justify-center flex-1 min-w-0">
                                <span
                                  className={`font-black italic leading-none tracking-tighter sm:tracking-normal text-[13px] sm:text-[20px] ${
                                    cell.isRed ? 'text-red-600' : 'text-slate-950'
                                  }`}
                                >
                                  {cell.jodi || (cell.open !== null ? `${cell.open}*` : '--')}
                                </span>

                                {/* LAYER 2: NUMBER RECOGNITION BADGES */}
                                {layers.recognition && cell.isComplete && (cell.isRed || cell.openType === 'DP' || cell.closeType === 'DP') && (
                                  <div className="flex items-center justify-center gap-[1px] mt-0.5 leading-none">
                                    {cell.isRed && (
                                      <span className="text-[6px] sm:text-[7.5px] font-black px-[2px] sm:px-1 rounded bg-red-600 text-white leading-tight">
                                        {cell.isTwin ? 'TW' : 'RD'}
                                      </span>
                                    )}
                                    {cell.openType === 'DP' && (
                                      <span className="hidden sm:inline text-[7px] font-black px-0.5 rounded bg-indigo-600 text-white leading-tight">
                                        oDP
                                      </span>
                                    )}
                                    {cell.closeType === 'DP' && (
                                      <span className="hidden sm:inline text-[7px] font-black px-0.5 rounded bg-purple-600 text-white leading-tight">
                                        cDP
                                      </span>
                                    )}
                                  </div>
                                )}

                                {/* LAYER 3: PANNA & JODI MATH LAYER (T / D) */}
                                {layers.pannaJodi && cell.isComplete && (
                                  <div className="text-[6.5px] sm:text-[8px] font-mono font-bold text-sky-800 leading-none mt-0.5 truncate max-w-full">
                                    T{cell.total}D{cell.diff}
                                  </div>
                                )}
                              </div>

                              {/* Vertical Close Pana */}
                              <div className="w-[9.5px] sm:w-[17px] shrink-0 flex flex-col items-center justify-center leading-[1.06] font-extrabold italic text-[8.5px] sm:text-[12.5px] text-slate-900">
                                {cell.closePana ? (
                                  <>
                                    <span>{cell.closePana[0]}</span>
                                    <span>{cell.closePana[1]}</span>
                                    <span>{cell.closePana[2]}</span>
                                  </>
                                ) : (
                                  <span className="text-slate-400 not-italic">-</span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center justify-center w-full h-full px-0.5">
                              <span
                                className={`font-black leading-none text-[15px] sm:text-[21px] ${
                                  cell.isRed ? 'text-red-600' : 'text-slate-950'
                                }`}
                              >
                                {cell.jodi || (cell.open !== null ? `${cell.open}*` : '--')}
                              </span>
                              {(layers.recognition || layers.pannaJodi) && cell.isComplete && (
                                <div className="flex items-center justify-center gap-0.5 mt-0.5 leading-none">
                                  {layers.recognition && cell.isRed && (
                                    <span className="text-[6.5px] sm:text-[7.5px] font-black px-0.5 rounded bg-red-600 text-white leading-tight">
                                      {cell.isTwin ? 'TW' : 'RD'}
                                    </span>
                                  )}
                                  {layers.pannaJodi && (
                                    <span className="text-[6.5px] sm:text-[8px] font-mono font-bold text-sky-800 leading-none">
                                      T{cell.total}D{cell.diff}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          )
                        ) : isNextTarget ? (
                          <div className="flex flex-col items-center justify-center py-0.5">
                            <span className="text-[7.5px] sm:text-[9px] font-black uppercase px-1 py-0.5 rounded bg-amber-500 text-slate-950 shadow leading-none">
                              NEXT
                            </span>
                            <span className="text-[6.5px] sm:text-[8px] font-mono font-bold text-amber-900 mt-0.5 leading-none">
                              {formatCellShort(r, c)}
                            </span>
                          </div>
                        ) : cell?.holiday ? (
                          <span className="font-mono font-bold text-slate-400 text-[10px] sm:text-xs">**</span>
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
            className="absolute inset-0 pointer-events-none z-20 overflow-hidden"
          >
            <defs>
              {uniqueColors.map((hex) => {
                const safeId = `ai-arr-${hex.replace('#', '')}`;
                return (
                  <marker
                    key={safeId}
                    id={safeId}
                    markerWidth="7"
                    markerHeight="7"
                    refX="5.8"
                    refY="3"
                    orient="auto"
                  >
                    <polygon points="0 0.5, 6 3, 0 5.5" fill={hex} />
                  </marker>
                );
              })}
            </defs>

            {activeAnnotations.map((ann) => {
              const stroke = visualState?.colorOverride || ann.color || '#f59e0b';

              if (ann.type === 'circle') {
                const pt = getAnchor(ann.r, ann.c, ann.part);
                if (!pt) return null;
                const isNarrow = pt.box.w < 62;
                const rad = Math.max(
                  isNarrow ? 9 : 11,
                  Math.min(pt.box.w, pt.box.h) * (ann.part === 'jodi' ? 0.34 : 0.25)
                );
                const fontSz = isNarrow ? 7 : 8.5;
                const charW = isNarrow ? 4.8 : 6.2;
                const pillW = ann.label ? Math.max(28, ann.label.length * charW + 6) : 0;
                const pillX = clampPillX(pt.x + labelDx, pillW);
                const pillY = Math.max(10, pt.y - rad - 5 + labelDy);

                return (
                  <g key={ann.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={rad}
                      fill={`${stroke}22`}
                      stroke={stroke}
                      strokeWidth={isNarrow ? '2' : '2.4'}
                      strokeDasharray={ann.dashed ? '4 3' : undefined}
                    />
                    {ann.label && (
                      <g transform={`translate(${pillX}, ${pillY})`}>
                        <rect
                          x={-pillW / 2}
                          y={-7.5}
                          width={pillW}
                          height={12}
                          rx={3.5}
                          fill="#0f172a"
                          fillOpacity="0.93"
                          stroke={stroke}
                          strokeWidth="0.9"
                        />
                        <text
                          x={0}
                          y={1}
                          textAnchor="middle"
                          fill={stroke}
                          fontSize={fontSz}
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
                const isNarrow = b.w < 62;
                let rx = b.x + 1.5, ry = b.y + 1.5, rw = b.w - 3, rh = b.h - 3;
                if (isPana && ann.part === 'open') {
                  rw = Math.max(12, b.w * 0.27);
                } else if (isPana && ann.part === 'close') {
                  rw = Math.max(12, b.w * 0.27);
                  rx = b.x + b.w - rw - 1.5;
                }
                const fontSz = isNarrow ? 7 : 8.2;
                const charW = isNarrow ? 4.8 : 6.0;
                const pillW = ann.label ? Math.max(28, ann.label.length * charW + 6) : 0;
                const pillX = clampPillX(rx + rw / 2 + labelDx, pillW);
                const pillY = Math.max(10, ry - 4 + labelDy);

                return (
                  <g key={ann.id}>
                    <rect
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      rx={4}
                      fill={`${stroke}1c`}
                      stroke={stroke}
                      strokeWidth={isNarrow ? '2' : '2.4'}
                      strokeDasharray={ann.dashed ? '4 3' : undefined}
                    />
                    {ann.label && (
                      <g transform={`translate(${pillX}, ${pillY})`}>
                        <rect
                          x={-pillW / 2}
                          y={-7.5}
                          width={pillW}
                          height={12}
                          rx={3.5}
                          fill="#0f172a"
                          fillOpacity="0.93"
                          stroke={stroke}
                          strokeWidth="0.9"
                        />
                        <text
                          x={0}
                          y={1}
                          textAnchor="middle"
                          fill="#f8fafc"
                          fontSize={fontSz}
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
                const isNarrow = p1.box.w < 62;
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const dist = Math.hypot(dx, dy) || 1;
                const pad = Math.min(isNarrow ? 10 : 14, dist * 0.22);
                const x1 = p1.x + (dx / dist) * pad;
                const y1 = p1.y + (dy / dist) * pad;
                const x2 = p2.x - (dx / dist) * pad;
                const y2 = p2.y - (dy / dist) * pad;
                const fontSz = isNarrow ? 7 : 8.5;
                const charW = isNarrow ? 4.8 : 6.1;
                const pillW = ann.label ? Math.max(30, ann.label.length * charW + 8) : 0;
                const mx = clampPillX((x1 + x2) / 2 + labelDx, pillW);
                const my = Math.max(10, Math.min(svgSize.h - 10, (y1 + y2) / 2 + labelDy));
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
                      strokeWidth={isNarrow ? '3.6' : '4.4'}
                      strokeLinecap="round"
                    />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={stroke}
                      strokeWidth={isNarrow ? '2' : '2.4'}
                      strokeDasharray={ann.dashed ? '5 3' : undefined}
                      strokeLinecap="round"
                      markerEnd={markerUrl}
                    />
                    {ann.label && (
                      <g transform={`translate(${mx}, ${my})`}>
                        <rect
                          x={-pillW / 2}
                          y={-7}
                          width={pillW}
                          height={13}
                          rx={4}
                          fill="#0f172a"
                          fillOpacity="0.94"
                          stroke={stroke}
                          strokeWidth="1"
                        />
                        <text
                          x={0}
                          y={2}
                          textAnchor="middle"
                          fill="#fde68a"
                          fontSize={fontSz}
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
