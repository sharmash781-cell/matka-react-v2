import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useChart, isRedPair, calculateCN, calculateCloseCond, calculateTotal, calculateDiffTotal, sortChartsByMarketTime, getChartDisplayName, getChartStorageKey } from '../context/ChartContext';
import { parsePanaChartText, calcPanaTotal, createEmptyPanaCell, normalizePanaCell } from '../utils/panaParser';
import { ArrowDown, Trash2, Settings2, Save, Store, PlusCircle, CheckCircle, Maximize2, Minimize2, ExternalLink, RefreshCw, RotateCcw } from 'lucide-react';

const COL_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Col 8'];
const OVERSCAN = 30;

const parseJodiTokens = (input) => {
  if (!input) return [];
  const rawTokens = input.trim().split(/[\s,\t\r\n]+/).filter(Boolean);
  const finalTokens = [];
  for (const raw of rawTokens) {
    const upper = raw.toUpperCase();
    if (raw === '**' || raw === '*' || upper === 'XX' || upper === 'X') {
      finalTokens.push(raw === '*' ? '*' : upper === 'X' ? 'X' : upper === 'XX' ? 'XX' : '**');
    } else if (raw.includes('-')) {
      finalTokens.push(raw);
    } else if (/^\d+$/.test(raw)) {
      if (raw.length === 8) {
        finalTokens.push(`${raw.slice(0,3)}-${raw.slice(3,5)}-${raw.slice(5,8)}`);
      } else {
        for (let i = 0; i < raw.length; i += 2) {
          let pair = raw.slice(i, i + 2);
          if (pair.length === 1) pair = '0' + pair;
          finalTokens.push(pair);
        }
      }
    } else {
      finalTokens.push(raw);
    }
  }
  return finalTokens;
};

export const ChartEditor = ({ isActive = true }) => {
  const { charts = {}, activeChartName, setActiveChartName, activeChart, saveChart, syncLiveChart, resetChartToLatest, lastAutoSyncAt, BUILTIN_PRESETS_LIBRARY = {}, setActiveTab, setLastEditedCell } = useChart();
  const hasBuiltinPreset = Boolean(BUILTIN_PRESETS_LIBRARY?.[(activeChartName || '').trim().toUpperCase()]);

  const [nameInput, setNameInput] = useState(activeChartName || 'NEW CHART');
  const [rowsInput, setRowsInput] = useState(activeChart ? activeChart.rows : 500);
  const [colsInput, setColsInput] = useState(activeChart ? activeChart.cols : 7);
  const [grid, setGrid] = useState([]);
  const [chartType, setChartType] = useState('jodi');
  const [dates, setDates] = useState([]);
  const [focusedPanaZone, setFocusedPanaZone] = useState(null); // e.g. '0-0-open' | '0-0-close'
  const [quickInput, setQuickInput] = useState('');
  const [panaPasteInput, setPanaPasteInput] = useState('');
  const [showControls, setShowControls] = useState(true);
  const [showStats, setShowStats] = useState(false);
  const [isCompact, setIsCompact] = useState(true);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const containerRef = useRef(null);
  const isPanaChart =
    chartType === 'pana' ||
    (Array.isArray(grid) &&
      grid.some(
        (row) => Array.isArray(row) && row.some((c) => c && (c.openPana || c.closePana))
      ));
  const displayTitle = getChartDisplayName(activeChartName, activeChart);

  const describeLastFilledCell = (data, cols) => {
    if (!Array.isArray(data)) return '';
    for (let r = data.length - 1; r >= 0; r--) {
      const row = data[r];
      if (!Array.isArray(row)) continue;
      for (let c = Math.min(cols || row.length, row.length) - 1; c >= 0; c--) {
        const cell = row[c];
        const v = (cell && cell.val ? String(cell.val) : '').trim();
        if (v !== '') {
          const day = COL_HEADERS[c] || `C${c + 1}`;
          return `Row #${r + 1} ${day} = ${v}`;
        }
      }
    }
    return '';
  };

  const handleSyncLiveChart = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSaveSuccessMsg(`Syncing latest live results for "${activeChartName}"...`);
    try {
      const synced = await syncLiveChart(activeChartName);
      if (synced && synced.data) {
        setGrid(synced.data);
        setRowsInput(synced.rows);
        setColsInput(synced.cols);
        const lastInfo = describeLastFilledCell(synced.data, synced.cols);
        if (synced.isLive && !synced.isPresetFallback) {
          setSaveSuccessMsg(`✅ Synced "${synced.name}" (v${synced.presetVersion || 1}) • Latest: ${lastInfo || 'N/A'}`);
        } else {
          setSaveSuccessMsg(`✅ Refreshed "${synced.name}" • Latest: ${lastInfo || 'N/A'}`);
        }
      }
      setTimeout(() => setSaveSuccessMsg(''), 6000);
    } catch (err) {
      setSaveSuccessMsg(`⚠️ Refresh failed: ${err.message || 'Check network connection'}`);
      setTimeout(() => setSaveSuccessMsg(''), 5000);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleResetToLatest = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSaveSuccessMsg(`Resetting "${activeChartName}" and fetching latest live results...`);
    try {
      const fresh = resetChartToLatest(activeChartName);
      if (fresh && fresh.data) {
        setGrid(fresh.data);
        setRowsInput(fresh.rows);
        setColsInput(fresh.cols);
      }
      const synced = await syncLiveChart(activeChartName);
      const target = (synced && synced.data) ? synced : fresh;
      if (target && target.data) {
        setGrid(target.data);
        setRowsInput(target.rows);
        setColsInput(target.cols);
        const lastInfo = describeLastFilledCell(target.data, target.cols);
        setSaveSuccessMsg(`✅ Reset & Synced "${target.name}" (v${target.presetVersion || 1}) • Latest: ${lastInfo || 'N/A'}`);
      }
      setTimeout(() => setSaveSuccessMsg(''), 6000);
    } catch (err) {
      setSaveSuccessMsg(`⚠️ Reset failed: ${err.message || 'Check network connection'}`);
      setTimeout(() => setSaveSuccessMsg(''), 5000);
    } finally {
      setIsSyncing(false);
    }
  };

  // Optimized row height allowing 12-14 rows on mobile screen (or crisp 3-digit stack for Pana)
  const rowHeight = isPanaChart
    ? (showStats ? (isMobile ? 64 : 88) : (isMobile ? 52 : 74))
    : (isCompact ? (showStats ? 54 : 34) : (showStats ? 68 : 45));

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (activeChart) {
      setNameInput(getChartDisplayName(activeChartName, activeChart));
      setRowsInput(activeChart.rows);
      setColsInput(activeChart.cols);
      setChartType(activeChart.chartType === 'pana' ? 'pana' : 'jodi');
      setDates(Array.isArray(activeChart.dates) ? activeChart.dates : []);
      setGrid(activeChart.data || []);
    } else {
      setChartType('jodi');
      setDates([]);
      initEmptyGrid(500, 7);
    }
  }, [activeChartName, activeChart]);

  useEffect(() => {
    if (!isActive) return;
    let rafId = null;
    const step = Math.max(1, rowHeight * 4);
    const updateScroll = () => {
      rafId = null;
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const rawTop = Math.max(0, -rect.top);
      const bucketed = Math.floor(rawTop / step) * step;
      setScrollTop((prev) => (prev === bucketed ? prev : bucketed));
    };
    const handleWindowScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateScroll);
    };
    window.addEventListener('scroll', handleWindowScroll, { passive: true });
    updateScroll();
    return () => {
      window.removeEventListener('scroll', handleWindowScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isActive, rowHeight]);

  const targetCols = useMemo(() => {
    const parsed = parseInt(colsInput);
    if (isNaN(parsed) || parsed < 1) return 7;
    return Math.min(8, Math.max(1, parsed));
  }, [colsInput]);

  const initEmptyGrid = (r, c) => {
    const safeC = Math.min(8, Math.max(1, parseInt(c) || 7));
    setGrid(Array.from({ length: r }, () => Array.from({ length: safeC }, () => ({ val: '' }))));
  };

  const handleCreateNewBlank = (type = 'jodi') => {
    const isPana = type === 'pana';
    const newName = `MY CHART ${Object.keys(charts).length + 1}`;
    const defaultRows = isPana ? 50 : 500;
    setNameInput(newName);
    setRowsInput(defaultRows);
    setColsInput(7);
    setChartType(isPana ? 'pana' : 'jodi');
    setDates([]);
    const emptyGrid = Array.from({ length: defaultRows }, () =>
      Array.from({ length: 7 }, () => (isPana ? createEmptyPanaCell() : { val: '' }))
    );
    setGrid(emptyGrid);
    saveChart(newName, defaultRows, 7, emptyGrid, isPana ? 'pana' : 'jodi', []);
    setSaveSuccessMsg(`Created blank ${isPana ? 'Pana' : 'Jodi'} chart "${newName}". Fill numbers & click Save to Store!`);
    setTimeout(() => setSaveSuccessMsg(''), 4000);
  };

  const handleApplyResize = () => {
    const r = Math.max(1, parseInt(rowsInput) || (isPanaChart ? 50 : 500));
    const c = Math.min(8, Math.max(1, parseInt(colsInput) || 7));
    setColsInput(c);
    setRowsInput(r);

    const newGrid = Array.from({ length: r }, (_, i) =>
      Array.from({ length: c }, (_, j) =>
        grid[i] && grid[i][j] ? grid[i][j] : (isPanaChart ? createEmptyPanaCell() : { val: '' })
      )
    );
    setGrid(newGrid);

    const cleanName = nameInput.trim().toUpperCase() || activeChartName || 'CUSTOM CHART';
    saveChart(cleanName, r, c, newGrid, chartType, dates);
    setSaveSuccessMsg(`Resized chart "${cleanName}" to ${r} Rows × ${c} Cols!`);
    setTimeout(() => setSaveSuccessMsg(''), 3000);
  };

  const displayGrid = useMemo(() => {
    if (!grid) return [];
    const cCount = targetCols;

    const normalizedGrid = grid.map(row => {
      const r = Array.isArray(row) ? [...row] : [];
      if (r.length > cCount) {
        return r.slice(0, cCount);
      }
      while (r.length < cCount) {
        r.push(isPanaChart ? createEmptyPanaCell() : { val: '' });
      }
      return r;
    });

    let lastFilledIdx = -1;
    for (let r = normalizedGrid.length - 1; r >= 0; r--) {
      if (
        normalizedGrid[r] &&
        normalizedGrid[r].some((cell) =>
          cell &&
          ((cell.val && cell.val.trim() !== '') ||
            (cell.openPana && cell.openPana.trim() !== '') ||
            (cell.closePana && cell.closePana.trim() !== ''))
        )
      ) {
        lastFilledIdx = r;
        break;
      }
    }

    const minEmptyBelow = isPanaChart ? 5 : 15;
    const requiredRows = Math.max(
      normalizedGrid.length + minEmptyBelow,
      lastFilledIdx + 1 + minEmptyBelow,
      isPanaChart ? 15 : 35
    );

    const padded = normalizedGrid.map(row => [...row]);
    while (padded.length < requiredRows) {
      padded.push(Array.from({ length: cCount }, () => (isPanaChart ? createEmptyPanaCell() : { val: '' })));
    }
    return padded;
  }, [grid, targetCols, isPanaChart]);

  const handlePanaFieldChange = (rIdx, cIdx, field, rawValue) => {
    const cCount = targetCols;
    const cleaned =
      field === 'val'
        ? rawValue.replace(/[^0-9*xX]/g, '').toUpperCase().slice(0, 2)
        : rawValue.replace(/[^0-9*]/g, '').slice(0, 3);

    let currentGrid = grid.map((row) => {
      const r = Array.isArray(row) ? row.map((cell) => normalizePanaCell(cell)) : [];
      if (r.length > cCount) return r.slice(0, cCount);
      while (r.length < cCount) r.push(createEmptyPanaCell());
      return r;
    });

    while (currentGrid.length <= rIdx) {
      currentGrid.push(Array.from({ length: cCount }, () => createEmptyPanaCell()));
    }

    const updated = currentGrid.map((row, r) =>
      row.map((cell, c) => {
        if (r !== rIdx || c !== cIdx) return cell;
        const next = { ...cell, [field]: cleaned };
        if (
          (field === 'val' && (cleaned === '**' || cleaned === 'XX')) ||
          ((field === 'openPana' || field === 'closePana') && cleaned === '***')
        ) {
          return { openPana: '', val: '**', closePana: '' };
        }
        // Auto-fill Open or Close digit of center Jodi when 3 valid digits are entered in OpenPana / ClosePana
        if (field === 'openPana' && /^\d{3}$/.test(cleaned)) {
          const openD = calcPanaTotal(cleaned);
          const existingClose = next.val && next.val.length === 2 ? next.val[1] : '';
          next.val = existingClose ? `${openD}${existingClose}` : openD;
        } else if (field === 'openPana' && cleaned === '') {
          if (!next.closePana) {
            next.val = '';
          } else if (/^\d{3}$/.test(next.closePana)) {
            next.val = '';
          }
        } else if (field === 'closePana' && /^\d{3}$/.test(cleaned)) {
          const closeD = calcPanaTotal(cleaned);
          const existingOpen = next.val && next.val.length >= 1 && /^\d/.test(next.val[0]) ? next.val[0] : '';
          next.val = existingOpen ? `${existingOpen}${closeD}` : closeD;
        } else if (field === 'closePana' && cleaned === '') {
          if (!next.openPana) {
            next.val = '';
          } else if (/^\d{3}$/.test(next.openPana)) {
            next.val = calcPanaTotal(next.openPana);
          }
        } else if (field === 'val') {
          const prevVal = (cell.val || '').trim();
          if (cleaned === '') {
            next.openPana = '';
            next.closePana = '';
          } else if (prevVal.length === 2 && cleaned.length === 1) {
            if (cleaned[0] === prevVal[0]) {
              // Close digit was deleted (e.g. '26' -> '2' or '99' -> '9'): auto-delete Close Pana
              next.closePana = '';
            } else if (cleaned[0] === prevVal[1]) {
              // Open digit was deleted (e.g. '26' -> '6'): auto-delete Open Pana
              next.openPana = '';
            } else {
              next.openPana = '';
              next.closePana = '';
            }
          } else if (cleaned.length === 1) {
            // Only 1 digit present (no close digit): clear Close Pana, and clear Open Pana if its total no longer matches
            next.closePana = '';
            if (/^\d{3}$/.test(next.openPana) && /^\d$/.test(cleaned) && calcPanaTotal(next.openPana) !== cleaned) {
              next.openPana = '';
            }
          } else if (cleaned.length === 2 && /^\d{2}$/.test(cleaned)) {
            // If either digit changed so it no longer matches its Pana total, clear that Pana
            if (/^\d{3}$/.test(next.openPana) && calcPanaTotal(next.openPana) !== cleaned[0]) {
              next.openPana = '';
            }
            if (/^\d{3}$/.test(next.closePana) && calcPanaTotal(next.closePana) !== cleaned[1]) {
              next.closePana = '';
            }
          }
        }
        return next;
      })
    );

    setGrid(updated);
    const cleanName = nameInput.trim().toUpperCase() || activeChartName || 'CUSTOM PANA CHART';
    saveChart(cleanName, updated.length, cCount, updated, 'pana', dates);
    const updatedCell = updated[rIdx]?.[cIdx];
    if (updatedCell && (updatedCell.val || updatedCell.openPana || updatedCell.closePana)) {
      setLastEditedCell({
        chartKey: getChartStorageKey(cleanName, 'pana'),
        rowNum: rIdx + 1,
        colNum: cIdx + 1,
        val: updatedCell.val || '',
        openPana: updatedCell.openPana || '',
        closePana: updatedCell.closePana || '',
        chartType: 'pana',
        updatedAt: Date.now()
      });
    }
  };

  const handlePanaCellPaste = (e, startR, startC) => {
    const text = e.clipboardData.getData('text');
    if (!text) return;
    const isMultiOrFormatted =
      /[\s\n\t]/.test(text.trim()) || text.includes('-') || /^\d{8}$/.test(text.trim());
    if (!isMultiOrFormatted) return;

    e.preventDefault();
    const parsed = parsePanaChartText(text, targetCols);
    if (!parsed.data || parsed.data.length === 0) return;

    const cCount = Math.max(targetCols, parsed.cols);
    let updated = grid.map((row) => {
      const r = Array.isArray(row) ? row.map((cell) => normalizePanaCell(cell)) : [];
      while (r.length < cCount) r.push(createEmptyPanaCell());
      return r.slice(0, cCount);
    });
    const nextDates = [...dates];

    let lastPasted = null;
    if (parsed.dates && parsed.dates.length > 0) {
      // Paste full dated week rows starting at startR
      parsed.data.forEach((pRow, offset) => {
        const rIdx = startR + offset;
        while (updated.length <= rIdx) updated.push(Array.from({ length: cCount }, () => createEmptyPanaCell()));
        updated[rIdx] = pRow.slice(0, cCount);
        nextDates[rIdx] = parsed.dates[offset] || '';
        for (let cc = cCount - 1; cc >= 0; cc--) {
          const pc = updated[rIdx][cc];
          if (pc && (pc.openPana || pc.val || pc.closePana)) {
            lastPasted = { rowNum: rIdx + 1, colNum: cc + 1, cell: pc };
            break;
          }
        }
      });
    } else {
      // Flatten parsed day cells starting at (startR, startC)
      const flatCells = parsed.data.flat();
      let curR = startR;
      let curC = startC;
      flatCells.forEach((pCell) => {
        if (!pCell.openPana && !pCell.val && !pCell.closePana) return;
        while (updated.length <= curR) updated.push(Array.from({ length: cCount }, () => createEmptyPanaCell()));
        updated[curR][curC] = { ...pCell };
        lastPasted = { rowNum: curR + 1, colNum: curC + 1, cell: pCell };
        curC++;
        if (curC >= cCount) {
          curC = 0;
          curR++;
        }
      });
    }

    setGrid(updated);
    setDates(nextDates);
    setRowsInput(updated.length);
    setColsInput(cCount);
    const cleanName = nameInput.trim().toUpperCase() || activeChartName || 'CUSTOM PANA CHART';
    saveChart(cleanName, updated.length, cCount, updated, 'pana', nextDates);
    if (lastPasted) {
      setLastEditedCell({
        chartKey: getChartStorageKey(cleanName, 'pana'),
        rowNum: lastPasted.rowNum,
        colNum: lastPasted.colNum,
        val: lastPasted.cell.val || '',
        openPana: lastPasted.cell.openPana || '',
        closePana: lastPasted.cell.closePana || '',
        chartType: 'pana',
        updatedAt: Date.now()
      });
    }
    setSaveSuccessMsg(`✅ Pasted ${parsed.rows} week(s) into "${cleanName}"!`);
    setTimeout(() => setSaveSuccessMsg(''), 4000);
  };

  const handlePanaQuickPaste = (mode = 'replace') => {
    if (!panaPasteInput.trim()) return;
    const parsed = parsePanaChartText(panaPasteInput, targetCols);
    if (!parsed.data || parsed.data.length === 0) {
      setSaveSuccessMsg('⚠️ Could not find Pana rows in pasted text.');
      setTimeout(() => setSaveSuccessMsg(''), 4000);
      return;
    }

    const cCount = Math.max(targetCols, parsed.cols);
    let nextGrid;
    let nextDates;

    if (mode === 'append') {
      // Find last filled row index
      let lastIdx = -1;
      for (let r = grid.length - 1; r >= 0; r--) {
        if (
          grid[r] &&
          grid[r].some((cell) => cell && (cell.val || cell.openPana || cell.closePana))
        ) {
          lastIdx = r;
          break;
        }
      }
      const existingRows = grid.slice(0, lastIdx + 1).map((row) => {
        const r = Array.isArray(row) ? row.map((cell) => normalizePanaCell(cell)) : [];
        while (r.length < cCount) r.push(createEmptyPanaCell());
        return r.slice(0, cCount);
      });
      const existingDates = dates.slice(0, lastIdx + 1);
      while (existingDates.length < existingRows.length) existingDates.push('');

      nextGrid = [...existingRows, ...parsed.data];
      nextDates = [...existingDates, ...(parsed.dates.length ? parsed.dates : parsed.data.map(() => ''))];
    } else {
      nextGrid = parsed.data;
      nextDates = parsed.dates || [];
    }

    setGrid(nextGrid);
    setDates(nextDates);
    setRowsInput(nextGrid.length);
    setColsInput(cCount);
    setPanaPasteInput('');
    const cleanName = nameInput.trim().toUpperCase() || activeChartName || 'CUSTOM PANA CHART';
    saveChart(cleanName, nextGrid.length, cCount, nextGrid, 'pana', nextDates);
    setSaveSuccessMsg(
      mode === 'append'
        ? `✅ Appended ${parsed.rows} week(s) to "${cleanName}" (Total: ${nextGrid.length} Rows)!`
        : `✅ Loaded ${parsed.rows} week(s) × ${cCount} cols into "${cleanName}"!`
    );
    setTimeout(() => setSaveSuccessMsg(''), 4000);
  };

  const handleCellChange = (rIdx, cIdx, value) => {
    const cCount = targetCols;
    let currentGrid = grid.map(row => {
      const r = Array.isArray(row) ? [...row] : [];
      if (r.length > cCount) return r.slice(0, cCount);
      while (r.length < cCount) r.push({ val: '' });
      return r;
    });

    while (currentGrid.length <= rIdx) {
      currentGrid.push(Array.from({ length: cCount }, () => ({ val: '' })));
    }

    let updated = currentGrid.map((row, r) =>
      row.map((cell, c) => (r === rIdx && c === cIdx) ? { val: value } : cell)
    );

    const valUpper = value.toUpperCase();
    if (value.length >= 2 || value === '*' || valUpper === 'X') {
      let nextR = rIdx, nextC = cIdx + 1;
      if (nextC >= cCount) {
        nextC = 0;
        nextR++;
      }

      if (nextR >= updated.length) {
        const emptyRow = Array.from({ length: cCount }, () => ({ val: '' }));
        updated = [...updated, emptyRow];
        setRowsInput(updated.length);
      }

      setGrid(updated);

      const cleanName = nameInput.trim().toUpperCase() || activeChartName || 'CUSTOM CHART';
      saveChart(cleanName, updated.length, cCount, updated, 'jodi', dates);
      if (value.trim() !== '') {
        setLastEditedCell({
          chartKey: getChartStorageKey(cleanName, 'jodi'),
          rowNum: rIdx + 1,
          colNum: cIdx + 1,
          val: value.trim(),
          chartType: 'jodi',
          updatedAt: Date.now()
        });
      }

      setTimeout(() => {
        const nextInput = document.getElementById(`cell-${nextR}-${nextC}`);
        if (nextInput) {
          nextInput.focus();
          if (nextInput.select) nextInput.select();
        }
      }, 15);
    } else {
      setGrid(updated);
      const cleanName = nameInput.trim().toUpperCase() || activeChartName || 'CUSTOM CHART';
      saveChart(cleanName, updated.length, cCount, updated, 'jodi', dates);
      if (value.trim() !== '') {
        setLastEditedCell({
          chartKey: getChartStorageKey(cleanName, 'jodi'),
          rowNum: rIdx + 1,
          colNum: cIdx + 1,
          val: value.trim(),
          chartType: 'jodi',
          updatedAt: Date.now()
        });
      }
    }
  };

  const handleCellPaste = (e, startR, startC) => {
    e.preventDefault();
    const tokens = parseJodiTokens(e.clipboardData.getData('text'));
    if (!tokens.length) return;
    let tIdx = 0, curR = startR, curC = startC;
    let lastPasted = null;
    const newGrid = grid.map(row => row.map(cell => ({ ...cell })));
    while (tIdx < tokens.length) {
      while (curR >= newGrid.length) {
        newGrid.push(Array.from({ length: targetCols }, () => ({ val: '' })));
      }
      const tok = tokens[tIdx++];
      newGrid[curR][curC] = { val: tok };
      if (tok && tok.trim() !== '') {
        lastPasted = { rowNum: curR + 1, colNum: curC + 1, val: tok.trim() };
      }
      if (++curC >= targetCols) { curC = 0; curR++; }
    }
    setGrid(newGrid);
    const cleanName = nameInput.trim().toUpperCase() || activeChartName || 'CUSTOM CHART';
    saveChart(cleanName, newGrid.length, targetCols, newGrid, 'jodi', dates);
    if (lastPasted) {
      setLastEditedCell({
        chartKey: getChartStorageKey(cleanName, 'jodi'),
        rowNum: lastPasted.rowNum,
        colNum: lastPasted.colNum,
        val: lastPasted.val,
        chartType: 'jodi',
        updatedAt: Date.now()
      });
    }
    document.getElementById(`cell-${curR}-${curC}`)?.focus();
  };

  const handleQuickFill = () => {
    const tokens = parseJodiTokens(quickInput);
    if (!tokens.length) return;
    let tIdx = 0;
    const updated = grid.map(row => row.map(() => tIdx < tokens.length ? { val: tokens[tIdx++] } : { val: '' }));
    setGrid(updated);
    const cleanName = nameInput.trim().toUpperCase() || activeChartName || 'CUSTOM CHART';
    saveChart(cleanName, updated.length, targetCols, updated, 'jodi', dates);
    setQuickInput('');
  };

  const handleClearAll = () => {
    const cleared = grid.map(row => row.map(() => (isPanaChart ? createEmptyPanaCell() : { val: '' })));
    setGrid(cleared);
    if (isPanaChart) setDates([]);
    const cleanName = nameInput.trim().toUpperCase() || activeChartName || (isPanaChart ? 'CUSTOM PANA CHART' : 'CUSTOM CHART');
    saveChart(cleanName, cleared.length, targetCols, cleared, isPanaChart ? 'pana' : 'jodi', isPanaChart ? [] : dates);
  };

  const handleSave = () => {
    const cleanName = nameInput.trim().toUpperCase() || displayTitle || 'CUSTOM CHART';
    saveChart(cleanName, grid.length, parseInt(colsInput) || 7, grid, chartType, dates);
    setSaveSuccessMsg(`Saved "${cleanName}" (${isPanaChart ? 'Pana' : 'Jodi'}) to Store repository! Opening Store...`);
    setTimeout(() => {
      setActiveTab('store');
    }, 600);
  };

  const lastFilledRowIndex = useMemo(() => {
    for (let r = grid.length - 1; r >= 0; r--) {
      if (grid[r]?.some(cell => cell.val && cell.val !== '')) return r;
    }
    return Math.max(0, grid.length - 1);
  }, [grid]);

  const lastFilledJodi = useMemo(() => {
    for (let r = grid.length - 1; r >= 0; r--) {
      if (grid[r]) {
        for (let c = grid[r].length - 1; c >= 0; c--) {
          if (grid[r][c]?.val && grid[r][c].val !== '') {
            return { val: grid[r][c].val, row: r + 1, col: c + 1 };
          }
        }
      }
    }
    return null;
  }, [grid]);

  const scrollToLastRow = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const elementTop = rect.top + window.scrollY;
      window.scrollTo({ top: elementTop + lastFilledRowIndex * rowHeight - 60, behavior: 'smooth' });
    }
  };

  const chartKeys = sortChartsByMarketTime(Object.keys(charts));
  const totalRows = displayGrid.length;
  const visibleHeight = typeof window !== 'undefined' ? window.innerHeight : 900;

  // Chunked virtualization: Render all rows directly for totalRows <= 250.
  // For totalRows > 250, update in 25-row chunks to eliminate per-pixel reflow jitter.
  const { startRow, endRow, topPadding, bottomPadding } = useMemo(() => {
    if (totalRows <= 250) return { startRow: 0, endRow: totalRows, topPadding: 0, bottomPadding: 0 };
    const chunkSize = 25;
    const currentChunk = Math.floor(scrollTop / (chunkSize * rowHeight));
    const s = Math.max(0, (currentChunk - 1) * chunkSize);
    const e = Math.min(totalRows, (currentChunk + 3) * chunkSize);
    return { startRow: s, endRow: e, topPadding: s * rowHeight, bottomPadding: (totalRows - e) * rowHeight };
  }, [scrollTop, totalRows, rowHeight]);

  const visibleRows = useMemo(() => displayGrid.slice(startRow, endRow), [displayGrid, startRow, endRow]);

  return (
    <div className="min-h-screen bg-transparent text-slate-100 font-poppins selection:bg-pink-500 selection:text-white pb-24">

      {/* CENTERED DESKTOP VIEW WITH SIDE MARGINS (Wider for DPBoss Pana Grid; edge-to-edge on mobile) */}
      <div className={`${isPanaChart ? 'max-w-6xl px-0 sm:px-3' : 'max-w-3xl px-1 sm:px-3'} mx-auto`}>

        {/* 1. TOP HEADER PANEL WITH STORE BUTTON BESIDE EDIT CONTROLS */}
        <div className={`my-2 ${isPanaChart ? 'mx-1.5 sm:mx-0' : ''} bg-slate-950 text-slate-100 border border-slate-800 rounded-2xl p-3 shadow-xl space-y-2`}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            
            {/* Dynamic Chart Name & Last Jodi */}
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-2xl font-black text-amber-400 uppercase tracking-wide">
                  {displayTitle}
                </h1>
                <span
                  className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-lg border uppercase ${
                    isPanaChart
                      ? 'bg-purple-500/20 border-purple-400/60 text-purple-300'
                      : 'bg-blue-500/20 border-blue-400/50 text-blue-300'
                  }`}
                >
                  {isPanaChart ? 'PANA CHART' : 'JODI CHART'}
                </span>
                {lastFilledJodi && (
                  <div className="flex items-center gap-1 bg-amber-400/20 border border-amber-400/40 text-amber-300 px-2 py-0.5 rounded-lg text-xs font-mono font-black">
                    <span>Last Jodi:</span>
                    <span className="text-amber-400 font-extrabold text-sm">{lastFilledJodi.val}</span>
                  </div>
                )}
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                {grid.length} Rows × {colsInput} Cols | Row #{lastFilledRowIndex + 1}
              </div>
            </div>

            {/* Top Action Buttons (STORE BUTTON BESIDE EDIT CONTROLS) */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setShowStats(v => !v)}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black shadow transition-all active:scale-95 border ${
                  showStats ? 'bg-indigo-950 border-indigo-500 text-indigo-200' : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                🔢 <span>Stats: {showStats ? 'ON' : 'OFF'}</span>
              </button>

              <button
                onClick={scrollToLastRow}
                className="flex items-center gap-1 bg-blue-600 hover:bg-blue-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-black shadow transition-all active:scale-95"
              >
                <ArrowDown className="w-3.5 h-3.5" /> Go to Bottom
              </button>

              <button
                onClick={() => setShowControls(v => !v)}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black shadow transition-all active:scale-95 border ${
                  showControls ? 'bg-rose-600 border-rose-500 text-white' : 'bg-slate-900 border-slate-700 text-amber-300'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                {showControls ? 'Close Controls' : 'Edit Controls'}
              </button>

              <button
                onClick={() => setActiveTab('store')}
                className="flex items-center gap-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-90 text-white px-3 py-1.5 rounded-xl text-xs font-black shadow-lg transition-all active:scale-95 border border-purple-400"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Store</span>
                <span className="bg-purple-950 text-purple-200 px-1.5 py-0.2 rounded-full text-[10px] font-mono">
                  {chartKeys.length}
                </span>
              </button>

              <button
                onClick={handleSyncLiveChart}
                disabled={isSyncing}
                title="Fetch & Auto-Fill Latest Live Results"
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black shadow-lg transition-all active:scale-95 border ${
                  isSyncing
                    ? 'bg-emerald-950 border-emerald-500 text-emerald-300'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Syncing...' : 'Refresh'}</span>
              </button>

              {hasBuiltinPreset && (
                <button
                  onClick={handleResetToLatest}
                  disabled={isSyncing}
                  title="Reset chart back to clean up-to-date rows and pull latest live results from GitHub"
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black shadow-lg transition-all active:scale-95 border bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-300 disabled:opacity-60"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>Reset Latest</span>
                </button>
              )}
              {lastAutoSyncAt && (
                <span
                  title="Last verified cloud auto-sync time"
                  className="text-[10px] font-mono text-emerald-300 bg-emerald-950/70 border border-emerald-700/60 px-2 py-1 rounded-lg"
                >
                  Sync: {new Date(lastAutoSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>
          </div>

          {/* Save Success Toast */}
          {saveSuccessMsg && (
            <div className="flex items-center justify-between bg-emerald-950 border border-emerald-500 text-emerald-200 text-xs px-3 py-2 rounded-xl font-bold animate-fadeIn">
              <span className="flex items-center gap-1.5">
                <CheckCircle className="w-4 h-4 text-emerald-400" />
                {saveSuccessMsg}
              </span>
              <button
                onClick={() => setActiveTab('store')}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black px-2.5 py-1 rounded-lg shadow flex items-center gap-1"
              >
                Open Store <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* 2. EXPANDABLE EDIT CONTROLS PANEL */}
        {showControls && (
          <div className={`mb-3 ${isPanaChart ? 'mx-1.5 sm:mx-0' : ''} bg-slate-950 text-slate-100 border-2 border-slate-700 rounded-2xl p-3 shadow-2xl space-y-3 animate-fadeIn box-border`}>
            
            {/* Quick Action: Start New Blank Jodi or Pana Chart */}
            <div className="flex items-center justify-between flex-wrap gap-2 bg-slate-900/90 border border-slate-700 rounded-xl p-2.5">
              <span className="text-xs font-black text-slate-300">Create New Blank Chart:</span>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => handleCreateNewBlank('jodi')}
                  className="flex items-center gap-1 bg-blue-600 hover:bg-blue-500 text-white font-black px-3 py-1.5 rounded-lg text-xs shadow-md transition-all active:scale-95"
                >
                  <PlusCircle className="w-4 h-4" /> + New Jodi Chart
                </button>
                <button
                  onClick={() => handleCreateNewBlank('pana')}
                  className="flex items-center gap-1 bg-purple-600 hover:bg-purple-500 text-white font-black px-3 py-1.5 rounded-lg text-xs shadow-md transition-all active:scale-95"
                >
                  <PlusCircle className="w-4 h-4" /> + New Pana Chart
                </button>
              </div>
            </div>

            {/* Chart Name Input & Save to Store */}
            <div className="bg-slate-900 border border-slate-700 rounded-xl p-3 space-y-2.5 w-full box-border">
              <div className="flex items-center justify-between flex-wrap gap-1">
                <span className="text-xs font-black text-amber-400 uppercase tracking-wider">
                  ✏️ Create / Edit Chart Name:
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  Active: {displayTitle} ({isPanaChart ? 'PANA' : 'JODI'})
                </span>
              </div>
              
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value.toUpperCase())}
                placeholder="ENTER CHART NAME (e.g. KALYAN NIGHT)"
                className="w-full bg-slate-950 border border-slate-600 text-amber-300 font-black rounded-lg px-3 py-2.5 text-xs outline-none focus:border-amber-400 uppercase tracking-wide box-border"
              />

              <button
                onClick={handleSave}
                className="w-full flex items-center justify-center gap-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:opacity-90 text-white px-4 py-2.5 rounded-lg text-xs font-black shadow-md active:scale-95 box-border"
              >
                <Save className="w-4 h-4" /> 💾 Save Chart to Store & View Card
              </button>
            </div>

            {/* Load Saved Chart Dropdown & Clear */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full">
              <div className="flex items-center gap-2 flex-1">
                <label className="text-[11px] text-slate-400 font-bold whitespace-nowrap">LOAD SAVED:</label>
                <select
                  value={activeChartName}
                  onChange={(e) => {
                    const nextKey = e.target.value;
                    setActiveChartName(nextKey);
                    setNameInput(getChartDisplayName(nextKey, charts[nextKey]));
                  }}
                  className="bg-slate-900 text-white text-xs font-extrabold rounded-lg px-3 py-2 outline-none border border-slate-700 cursor-pointer w-full"
                >
                  {chartKeys.map((name) => (
                    <option key={name} value={name}>
                      {getChartDisplayName(name, charts[name])}{charts[name]?.chartType === 'pana' ? ' [PANA]' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={handleClearAll}
                className="flex items-center justify-center gap-1 bg-red-950 border border-red-700 text-red-300 hover:bg-red-900 px-3 py-2 rounded-lg text-xs font-bold shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear Cells
              </button>
            </div>

            {/* Quick Fill Input (Jodi) OR Clean 1-Click DPBoss Paste Bar (Pana) */}
            {isPanaChart ? (
              <div className="flex flex-col sm:flex-row gap-1.5 w-full items-stretch">
                <textarea
                  rows={2}
                  value={panaPasteInput}
                  onChange={(e) => setPanaPasteInput(e.target.value)}
                  placeholder="Paste DPBoss Pana data (with DD-MM-YYYY To DD-MM-YYYY dates or 334-08-440)..."
                  className="flex-1 bg-slate-900 border border-purple-500/60 focus:border-purple-400 text-white placeholder-slate-500 rounded-xl px-3 py-2 text-[11px] font-mono outline-none min-w-0"
                />
                <div className="flex sm:flex-col gap-1.5 shrink-0 justify-end">
                  <button
                    type="button"
                    onClick={() => handlePanaQuickPaste('replace')}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-1.5 rounded-xl text-xs font-black shadow transition active:scale-95"
                  >
                    Fill Pana
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePanaQuickPaste('append')}
                    className="bg-purple-600 hover:bg-purple-500 text-white px-4 py-1.5 rounded-xl text-xs font-black shadow transition active:scale-95"
                  >
                    + Append
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-1.5 w-full">
                <input
                  type="text"
                  placeholder="Quick fill: 123456 → 12, 34, 56"
                  value={quickInput}
                  onChange={(e) => setQuickInput(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 text-white placeholder-slate-500 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-blue-500 min-w-0"
                />
                <button onClick={handleQuickFill} className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl text-xs font-bold shrink-0">Fill</button>
              </div>
            )}

            {/* Display Mode & Grid Sizing */}
            <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-slate-800">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => setShowStats(v => !v)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                    showStats ? 'bg-indigo-900 border-indigo-500 text-indigo-200' : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  🔢 {showStats ? 'Stats: ON' : 'Stats: OFF'}
                </button>
              </div>

              <div className="flex items-center gap-1.5 ml-auto">
                <span className="text-[10px] text-slate-400 font-bold">ROWS × COLS:</span>
                <input type="number" value={rowsInput} onChange={(e) => setRowsInput(e.target.value)}
                  className="w-14 bg-slate-900 border border-slate-700 text-white font-mono font-bold text-center py-1 rounded-lg text-xs" />
                <input type="number" value={colsInput} onChange={(e) => setColsInput(e.target.value)}
                  className="w-12 bg-slate-900 border border-slate-700 text-white font-mono font-bold text-center py-1 rounded-lg text-xs" />
                <button onClick={handleApplyResize} className="bg-amber-600 hover:bg-amber-500 text-white px-2.5 py-1 rounded-lg text-xs font-extrabold">Resize</button>
              </div>
            </div>
          </div>
        )}

        {/* 3. CHART TABLE GRID (Ultra-Smooth DPBoss Scrolling Engine) */}
        <div 
          ref={containerRef} 
          className={`w-full ${
            isPanaChart
              ? 'max-w-6xl bg-[#ffe4c4] border-[#475569] rounded-none sm:rounded-xl border-x-0 sm:border overflow-x-clip'
              : 'max-w-3xl bg-[#fef3c7] border-slate-400 rounded-xl border overflow-x-auto'
          } mx-auto shadow-2xl shadow-black/50 text-slate-950`}
          style={
            isPanaChart
              ? undefined
              : {
                  WebkitOverflowScrolling: 'touch',
                  willChange: 'scroll-position',
                  contain: 'content',
                  transform: 'translateZ(0)'
                }
          }
        >

          {/* Dynamic Chart Title Banner */}
          <div className={`${isPanaChart ? 'bg-[#2b45a2] border-[#1e3a8a]' : 'bg-[#1e3a8a] border-blue-950'} text-white text-center font-black py-2 px-2 text-xs sm:text-sm uppercase tracking-wider border-b-2 shadow-inner`}>
            {displayTitle} {isPanaChart ? 'MATKA PANEL RECORD' : 'JODI CHART RECORD'}
          </div>

          <table className={isPanaChart ? 'pana-chart-table' : 'w-full table-fixed white-chart-table border-collapse'}>
            {/* STICKY GOLDEN DAY HEADERS */}
            <thead className={isPanaChart ? 'sticky top-[45px] sm:top-[53px] z-30 shadow-md' : 'sticky top-0 z-30 shadow-md'}>
              <tr className={`bg-[#fbbf24] text-slate-950 border-b-2 ${isPanaChart ? 'border-[#475569]' : 'border-slate-900'}`}>
                {isPanaChart ? (
                  <>
                    <th className="pana-col-num bg-[#f59e0b] text-slate-950 text-[9px] sm:text-xs">
                      #
                    </th>
                    <th className="pana-col-date bg-[#fbbf24] text-slate-950 text-[9px] sm:text-xs">
                      Date
                    </th>
                  </>
                ) : (
                  <th
                    style={{ width: '36px', minWidth: '36px' }}
                    className="text-center border border-slate-900 bg-[#f59e0b] text-slate-950 text-[10px] sm:text-xs font-black py-1.5"
                  >
                    #
                  </th>
                )}
                {Array.from({ length: targetCols }).map((_, c) =>
                  isPanaChart ? (
                    <th key={c} className="pana-day-th bg-[#fbbf24] text-slate-950">
                      {COL_HEADERS[c] || `C${c + 1}`}
                    </th>
                  ) : (
                    <th key={c} style={{ width: `${(100 / targetCols).toFixed(2)}%` }} className="text-center border border-slate-900 text-slate-950 font-black text-xs sm:text-base py-1.5">
                      {COL_HEADERS[c] || `C${c + 1}`}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {topPadding > 0 && (
                <tr><td colSpan={isPanaChart ? targetCols + 2 : targetCols + 1} style={{ height: topPadding, padding: 0, border: 'none' }} /></tr>
              )}

              {visibleRows.map((row, relIdx) => {
                const rIdx = startRow + relIdx;
                const safeRow = row.slice(0, targetCols);
                const dateLabel = dates[rIdx] || '';

                if (isPanaChart) {
                  const rowBg = rIdx % 2 === 0 ? '#ffe4c4' : '#ffecd6';
                  return (
                    <tr key={rIdx} style={{ height: rowHeight, backgroundColor: rowBg }}>
                      {/* Row Number Column beside Date */}
                      <td className="pana-cell-num text-slate-950 bg-[#fcd34d]">
                        {rIdx + 1}
                      </td>
                      {/* Week Date Column (DPBoss style) */}
                      <td
                        className="pana-cell-date text-slate-950"
                        style={{ backgroundColor: rIdx % 2 === 0 ? '#ffdcb3' : '#ffe6c7' }}
                      >
                        {dateLabel ? (
                          <div className="flex flex-col items-center justify-center">
                            {dateLabel.split('\n').map((line, li) => (
                              <span key={li} className={line.toLowerCase() === 'to' ? 'pana-cell-date-to text-slate-800' : ''}>
                                {line}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[9px] font-bold text-slate-500">—</span>
                        )}
                      </td>

                      {safeRow.map((rawCell, cIdx) => {
                        const cell = normalizePanaCell(rawCell);
                        const red = isRedPair(cell.val);
                        const openKey = `${rIdx}-${cIdx}-open`;
                        const closeKey = `${rIdx}-${cIdx}-close`;
                        const isOpenEditing = focusedPanaZone === openKey;
                        const isCloseEditing = focusedPanaZone === closeKey;
                        const textColor = red ? 'text-[#dc2626]' : 'text-slate-950';
                        const total = showStats ? calculateTotal(cell.val) : null;
                        const diffTotal = showStats ? calculateDiffTotal(cell.val) : null;
                        const cn = showStats ? calculateCN(cell.val) : null;
                        const closeCond = showStats ? calculateCloseCond(cell.val) : null;

                        return (
                          <td
                            key={cIdx}
                            className="group hover:bg-amber-200/60 transition-colors"
                            style={{ backgroundColor: rowBg }}
                          >
                            <div className="pana-cell-inner">
                              {/* LEFT: Open Pana (vertical 3-digit stack, click to edit) */}
                              <div
                                className="pana-side-col"
                                onClick={() => setFocusedPanaZone(openKey)}
                              >
                                {isOpenEditing ? (
                                  <input
                                    autoFocus
                                    type="text"
                                    maxLength={3}
                                    value={cell.openPana}
                                    onChange={(e) => handlePanaFieldChange(rIdx, cIdx, 'openPana', e.target.value)}
                                    onPaste={(e) => handlePanaCellPaste(e, rIdx, cIdx)}
                                    onBlur={() => setFocusedPanaZone(null)}
                                    placeholder="OP"
                                    className={`pana-edit-overlay ${textColor}`}
                                  />
                                ) : cell.openPana ? (
                                  <div className={`pana-side-digits ${textColor}`}>
                                    {cell.openPana.split('').map((d, di) => (
                                      <span key={di}>{d}</span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="hidden sm:inline text-[9px] font-mono text-slate-500 opacity-0 group-hover:opacity-60 select-none transition-opacity">OP</span>
                                )}
                              </div>

                              {/* CENTER: Jodi (Open + Close) + Optional Stats Overlay */}
                              <div className={`pana-jodi-wrap ${showStats ? 'flex-col justify-between py-0.5' : ''}`}>
                                {showStats && (
                                  <div className="flex justify-between items-center w-full px-0.5 leading-none">
                                    <span className="text-emerald-800 font-black font-mono text-[8px] sm:text-[10px]">
                                      {total ?? ''}
                                    </span>
                                    <span className="text-red-700 font-black font-mono text-[8px] sm:text-[10px]">
                                      {diffTotal ?? ''}
                                    </span>
                                  </div>
                                )}
                                <input
                                  id={`cell-${rIdx}-${cIdx}`}
                                  type="text"
                                  maxLength={2}
                                  value={cell.val}
                                  onChange={(e) => handlePanaFieldChange(rIdx, cIdx, 'val', e.target.value)}
                                  onPaste={(e) => handlePanaCellPaste(e, rIdx, cIdx)}
                                  placeholder=""
                                  className={`pana-jodi-input ${textColor}`}
                                  style={showStats ? { fontSize: isMobile ? '11.5px' : undefined } : undefined}
                                />
                                {showStats && (
                                  <div className="w-full text-center leading-none">
                                    {cn !== null && closeCond !== null ? (
                                      <span className="inline-block text-[7.5px] sm:text-[10px] font-black font-mono text-slate-900 bg-amber-200/90 border border-amber-300/80 rounded px-0.5 leading-tight">
                                        {`${cn}-${closeCond}`}
                                      </span>
                                    ) : (
                                      <span className="text-[7px] opacity-0">-</span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* RIGHT: Close Pana (vertical 3-digit stack, click to edit) */}
                              <div
                                className="pana-side-col"
                                onClick={() => setFocusedPanaZone(closeKey)}
                              >
                                {isCloseEditing ? (
                                  <input
                                    autoFocus
                                    type="text"
                                    maxLength={3}
                                    value={cell.closePana}
                                    onChange={(e) => handlePanaFieldChange(rIdx, cIdx, 'closePana', e.target.value)}
                                    onPaste={(e) => handlePanaCellPaste(e, rIdx, cIdx)}
                                    onBlur={() => setFocusedPanaZone(null)}
                                    placeholder="CP"
                                    className={`pana-edit-overlay ${textColor}`}
                                  />
                                ) : cell.closePana ? (
                                  <div className={`pana-side-digits ${textColor}`}>
                                    {cell.closePana.split('').map((d, di) => (
                                      <span key={di}>{d}</span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="hidden sm:inline text-[9px] font-mono text-slate-500 opacity-0 group-hover:opacity-60 select-none transition-opacity">CP</span>
                                )}
                              </div>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                }

                return (
                  <tr key={rIdx} style={{ height: rowHeight }}>
                    {/* Row Number Column */}
                    <td className="text-center font-black text-slate-950 text-[10px] sm:text-xs bg-[#fcd34d] border border-slate-800 align-middle">
                      {rIdx + 1}
                    </td>
                    {safeRow.map((cell, cIdx) => {
                      const val = cell.val || '';
                      const total = calculateTotal(val);
                      const diffTotal = calculateDiffTotal(val);
                      const cn = calculateCN(val);
                      const closeCond = calculateCloseCond(val);
                      const red = isRedPair(val);
                      return (
                        <td
                          key={cIdx}
                          className="border border-slate-800 relative text-center align-middle transition-colors hover:bg-amber-200 p-0"
                          style={{ backgroundColor: '#fef3c7' }}
                        >
                          <div className={`flex flex-col justify-between items-center h-full w-full ${showStats ? 'py-0.5 px-0.5' : 'justify-center'}`}>
                            {/* TOP: Total (emerald left) + Diff Total (red right) */}
                            {showStats && (
                              <div className="flex justify-between items-center w-full px-1 leading-none pt-0.5">
                                <span className="text-emerald-800 font-black font-mono text-[10px] sm:text-xs">
                                  {total ?? ''}
                                </span>
                                <span className="text-red-700 font-black font-mono text-[10px] sm:text-xs">
                                  {diffTotal ?? ''}
                                </span>
                              </div>
                            )}

                            {/* MIDDLE: Jodi Number */}
                            <div className="flex items-center justify-center w-full my-auto">
                              <input
                                id={`cell-${rIdx}-${cIdx}`}
                                type="text"
                                maxLength={2}
                                value={val}
                                onChange={(e) => handleCellChange(rIdx, cIdx, e.target.value)}
                                onPaste={(e) => handleCellPaste(e, rIdx, cIdx)}
                                className={`w-full bg-transparent text-center font-black font-mono outline-none p-0 leading-none ${
                                  red ? 'text-red-600 font-black' : 'text-slate-950 font-black'
                                }`}
                                style={{
                                  fontSize: isCompact
                                    ? (showStats ? 'clamp(15px, 4vw, 22px)' : 'clamp(18px, 5.2vw, 28px)')
                                    : (showStats ? 'clamp(20px, 5vw, 30px)' : 'clamp(24px, 6.5vw, 40px)'),
                                  fontWeight: '900'
                                }}
                              />
                            </div>

                            {/* BOTTOM: Open-Close Condition Pair */}
                            {showStats && (
                              <div className="w-full text-center leading-none pb-0.5">
                                {cn !== null && closeCond !== null ? (
                                  <span className="inline-block text-[10px] sm:text-xs font-black font-mono text-slate-900 bg-amber-200/90 border border-amber-300/80 rounded px-1 shadow-xs">
                                    {`${cn}-${closeCond}`}
                                  </span>
                                ) : (
                                  <span className="text-[10px] opacity-0">-</span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}

              {bottomPadding > 0 && (
                <tr><td colSpan={isPanaChart ? targetCols + 2 : targetCols + 1} style={{ height: bottomPadding, padding: 0, border: 'none' }} /></tr>
              )}
            </tbody>
          </table>

          {/* TABLE FOOTER ACTIONS */}
          <div className="flex items-center justify-between flex-wrap gap-2 p-2 bg-[#fbbf24] border-t-2 border-slate-900 text-xs font-mono font-black text-slate-950">
            <span>Showing {displayGrid.length} Weeks</span>
            <button
              onClick={scrollToLastRow}
              className="bg-slate-900 text-amber-400 hover:bg-slate-800 px-3 py-1 rounded-lg shadow active:scale-95 transition text-xs font-mono font-black"
            >
              Go to Bottom ⬇
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
