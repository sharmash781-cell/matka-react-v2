/**
 * High-DPI Native HTML5 Canvas Exporter for Marked DPBoss Charts (Zero External Deps!)
 * Renders the currently visible chart slice + Bot Circles + Bot Dashed Lines + User Hand Drawings
 * into a crisp PNG and opens native Share Sheet (WhatsApp/Telegram) or downloads cleanly.
 */
import { isRedPair } from '../context/ChartContext';
import { JWALA_APP_VERSION } from '../config/supabaseConfig';

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];

export const exportMarkedChartPng = async ({
  title = 'JWALA CHART',
  activePatternLabel = '',
  displayGrid = [],
  displayDates = [],
  startRow = 0,
  visibleCount = 14,
  colsInput = 7,
  isPanaChart = false,
  hasDateCol = false,
  botCircleMap = {},
  botAnnotations = [],
  userDrawings = [],
  domHeaderOffsetPx = 68,
  domRowHeight = 52,
  domDataStartPct = 15
}) => {
  const safeStart = Math.max(0, Math.min(displayGrid.length - 1, startRow));
  const sliceRows = displayGrid.slice(safeStart, Math.min(displayGrid.length, safeStart + visibleCount));
  if (sliceRows.length === 0) return { ok: false, error: 'No rows to export.' };

  const dpr = 2;
  const numColW = 46;
  const dateColW = hasDateCol ? 116 : 0;
  const dayColW = isPanaChart ? 116 : 96;
  const width = numColW + dateColW + colsInput * dayColW;

  const bannerH = 44;
  const headerH = 34;
  const rowH = isPanaChart ? 64 : 46;
  const footerH = 30;
  const height = bannerH + headerH + sliceRows.length * rowH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // 1. Blue DPBoss Banner
  ctx.fillStyle = isPanaChart ? '#2b45a2' : '#1e3a8a';
  ctx.fillRect(0, 0, width, bannerH);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `${title} ${isPanaChart ? 'MATKA PANEL' : 'JODI CHART'} • JWALA v${JWALA_APP_VERSION}`,
    width / 2,
    bannerH / 2
  );

  // 2. Sticky Golden Header Row
  const headerY = bannerH;
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(0, headerY, width, headerH);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, headerY, numColW, headerH);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 13px Arial, sans-serif';

  ctx.strokeRect(0, headerY, numColW, headerH);
  ctx.fillText('#', numColW / 2, headerY + headerH / 2);

  if (hasDateCol) {
    ctx.strokeRect(numColW, headerY, dateColW, headerH);
    ctx.fillText('Date', numColW + dateColW / 2, headerY + headerH / 2);
  }

  for (let c = 0; c < colsInput; c++) {
    const x = numColW + dateColW + c * dayColW;
    ctx.strokeRect(x, headerY, dayColW, headerH);
    ctx.fillText(COL_HEADERS[c] || `C${c + 1}`, x + dayColW / 2, headerY + headerH / 2);
  }

  // 3. Data Rows
  const gridTopY = bannerH + headerH;
  for (let i = 0; i < sliceRows.length; i++) {
    const rIdx = safeStart + i;
    const row = sliceRows[i] || [];
    const y = gridTopY + i * rowH;
    const rowBg = isPanaChart
      ? rIdx % 2 === 0
        ? '#ffe4c4'
        : '#ffecd6'
      : rIdx % 2 === 0
      ? '#fef3c7'
      : '#fef9c3';

    // Row # cell
    ctx.fillStyle = '#fcd34d';
    ctx.fillRect(0, y, numColW, rowH);
    ctx.strokeStyle = '#475569';
    ctx.strokeRect(0, y, numColW, rowH);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText(String(rIdx + 1), numColW / 2, y + rowH / 2);

    // Date cell
    if (hasDateCol) {
      ctx.fillStyle = rIdx % 2 === 0 ? '#ffdcb3' : '#ffe6c7';
      ctx.fillRect(numColW, y, dateColW, rowH);
      ctx.strokeRect(numColW, y, dateColW, rowH);
      const dLabel = String(displayDates[rIdx] || '').trim();
      const lines = dLabel ? dLabel.split('\n') : ['—'];
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 10.5px Arial, sans-serif';
      const lineStep = 13;
      const baseTextY = y + rowH / 2 - ((lines.length - 1) * lineStep) / 2;
      lines.forEach((ln, li) => {
        ctx.fillText(ln.trim(), numColW + dateColW / 2, baseTextY + li * lineStep);
      });
    }

    // Day cells
    for (let c = 0; c < colsInput; c++) {
      const cell = row[c] || {};
      const val = (cell.val || '').toString().trim();
      const op = (cell.openPana || '').toString().trim();
      const cp = (cell.closePana || '').toString().trim();
      const red = isRedPair(val);
      const x = numColW + dateColW + c * dayColW;

      ctx.fillStyle = !isPanaChart && red ? '#fee2e2' : rowBg;
      ctx.fillRect(x, y, dayColW, rowH);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, dayColW, rowH);

      const textColor = red ? '#dc2626' : '#0f172a';
      ctx.fillStyle = textColor;

      if (isPanaChart) {
        // Open Pana vertical stack
        ctx.font = 'italic bold 12px Arial, sans-serif';
        if (op) {
          op.split('').forEach((d, di) => {
            ctx.fillText(d, x + 16, y + 17 + di * 15);
          });
        }
        // Center Jodi
        ctx.font = 'italic bold 22px Arial, sans-serif';
        if (val) ctx.fillText(val, x + dayColW / 2, y + rowH / 2 + 1);
        // Close Pana vertical stack
        ctx.font = 'italic bold 12px Arial, sans-serif';
        if (cp) {
          cp.split('').forEach((d, di) => {
            ctx.fillText(d, x + dayColW - 16, y + 17 + di * 15);
          });
        }
      } else {
        ctx.font = 'bold 22px monospace';
        if (val) ctx.fillText(val, x + dayColW / 2, y + rowH / 2 + 1);
      }

      // Bot Circle overlay
      const bc = botCircleMap[`${rIdx}_${c}`];
      if (bc) {
        ctx.save();
        ctx.strokeStyle = bc.color || '#ef4444';
        ctx.lineWidth = 3;
        if (bc.targetPart === 'openPana' && isPanaChart) {
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 4, 27, rowH - 8, 7);
          ctx.stroke();
        } else if (bc.targetPart === 'closePana' && isPanaChart) {
          ctx.beginPath();
          ctx.roundRect(x + dayColW - 30, y + 4, 27, rowH - 8, 7);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(x + dayColW / 2, y + rowH / 2, isPanaChart ? 21 : 19, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  // 4. Bot Dashed Connecting Lines (for endpoints inside visible slice)
  const colCenterX = (c) => numColW + dateColW + (c + 0.5) * dayColW;
  const rowCenterY = (r) => gridTopY + (r - safeStart + 0.5) * rowH;

  ctx.save();
  ctx.setLineDash([7, 4]);
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (const a of botAnnotations) {
    if (a.type !== 'line' || !a.from || !a.to) continue;
    if (
      (a.from.r < safeStart && a.to.r < safeStart) ||
      (a.from.r >= safeStart + sliceRows.length && a.to.r >= safeStart + sliceRows.length)
    ) {
      continue;
    }
    ctx.strokeStyle = a.color || '#ef4444';
    ctx.beginPath();
    ctx.moveTo(colCenterX(a.from.c), rowCenterY(a.from.r));
    ctx.lineTo(colCenterX(a.to.c), rowCenterY(a.to.r));
    ctx.stroke();
  }
  ctx.restore();

  // 5. User Hand-Drawn Strokes mapped cleanly to Canvas coordinates
  const mapX = (xPct) => {
    if (xPct <= domDataStartPct) return (xPct / Math.max(1, domDataStartPct)) * (numColW + dateColW);
    const rel = (xPct - domDataStartPct) / Math.max(1, 100 - domDataStartPct);
    return numColW + dateColW + rel * (colsInput * dayColW);
  };
  const mapY = (domY) => {
    const rowFloat = (domY - domHeaderOffsetPx) / Math.max(1, domRowHeight);
    return gridTopY + (rowFloat - safeStart) * rowH;
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, gridTopY, width, sliceRows.length * rowH);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const d of userDrawings) {
    ctx.strokeStyle = d.color || '#ef4444';
    ctx.lineWidth = d.strokeWidth || 3;
    if (d.type === 'pen' && d.points?.length > 1) {
      ctx.beginPath();
      d.points.forEach((p, idx) => {
        const px = mapX(p.xPct);
        const py = mapY(p.y);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    } else if (d.type === 'circle') {
      ctx.beginPath();
      ctx.arc(mapX(d.cxPct), mapY(d.cy), (d.rPx || 18) * (rowH / Math.max(1, domRowHeight)), 0, Math.PI * 2);
      ctx.stroke();
    } else if (d.type === 'line' || d.type === 'arrow') {
      const x1 = mapX(d.x1Pct), y1 = mapY(d.y1);
      const x2 = mapX(d.x2Pct), y2 = mapY(d.y2);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (d.type === 'arrow') {
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const head = 12;
        ctx.fillStyle = d.color || '#ef4444';
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
        ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // 6. Clean Footer Stamp
  const footY = gridTopY + sliceRows.length * rowH;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, footY, width, footerH);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'left';
  const leftMeta = activePatternLabel
    ? `Pattern: ${activePatternLabel}`
    : `Rows #${safeStart + 1} - #${safeStart + sliceRows.length}`;
  ctx.fillText(leftMeta.slice(0, 68), 10, footY + footerH / 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('Jwala Smart Find Studio', width - 10, footY + footerH / 2);

  // Convert to PNG Blob and trigger native Share (mobile) or Download (desktop)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return { ok: false, error: 'Failed to generate image.' };

  const safeFile = `${title.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}_R${safeStart + 1}-${safeStart + sliceRows.length}.png`;
  const file = new File([blob], safeFile, { type: 'image/png' });

  if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title: `${title} — Jwala Marked Chart`,
        text: activePatternLabel ? `${title}: ${activePatternLabel}` : `${title} marked chart`,
        files: [file]
      });
      return { ok: true, mode: 'share', fileName: safeFile };
    } catch (err) {
      if (err?.name === 'AbortError') return { ok: true, mode: 'cancelled' };
    }
  }

  // Instant download fallback
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFile;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return { ok: true, mode: 'download', fileName: safeFile };
};
