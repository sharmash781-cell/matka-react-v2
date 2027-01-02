import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useChart, sortChartsByMarketTime, getChartDisplayName } from '../context/ChartContext';
import {
  computePositionStrictJodiPrediction,
  computePositionStrictJodiBatch,
  cutDigit,
  isRedJodi
} from '../ai/jodiPositionEngine';
import {
  Sparkles,
  RefreshCw,
  ArrowUpRight,
  ShieldCheck,
  AlertTriangle,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  Trophy,
  History,
  Ban,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'C8'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Persistent module-level caches so switching tabs (Best Markets <-> Jodi <-> History <-> Avoid O/C) is 0ms instant
const TODAY_SCAN_CACHE = new Map();
const HISTORY_30D_CACHE = new Map();
const MAX_CACHE_ENTRIES = 4;

const setBoundedCache = (map, key, val) => {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
};

// Fast O(1)-per-chart fingerprint checking only the trailing non-empty cell + length + updatedAt
const buildChartsFingerprint = (charts, jodiKeys, todayIso) => {
  const parts = [todayIso, String(jodiKeys.length)];
  for (let i = 0; i < jodiKeys.length; i++) {
    const k = jodiKeys[i];
    const ch = charts[k];
    const grid = ch?.data;
    const len = Array.isArray(grid) ? grid.length : 0;
    const cols = ch?.cols || 7;
    let lastR = -1;
    let lastC = -1;
    let lastVal = '';
    for (let r = len - 1; r >= 0 && lastR === -1; r--) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      for (let c = Math.min(cols, row.length) - 1; c >= 0; c--) {
        const v = (row[c]?.val || '').toString().trim();
        if (v !== '') {
          lastR = r;
          lastC = c;
          lastVal = v;
          break;
        }
      }
    }
    parts.push(`${k}:${len}:${ch?.updatedAt || 0}:${lastR}:${lastC}:${lastVal}`);
  }
  return parts.join('|');
};

// Double-yield scheduler: lets browser paint AND process scroll/tap input cleanly between every single market
const scheduleNextFrameTask = (fn, stateRef) => {
  stateRef.rafId = requestAnimationFrame(() => {
    stateRef.rafId = null;
    if (stateRef.cancelled) return;
    stateRef.timerId = setTimeout(() => {
      stateRef.timerId = null;
      if (stateRef.cancelled) return;
      fn();
    }, 0);
  });
};

const cancelScheduledTask = (stateRef) => {
  stateRef.cancelled = true;
  if (stateRef.rafId !== null) {
    cancelAnimationFrame(stateRef.rafId);
    stateRef.rafId = null;
  }
  if (stateRef.timerId !== null) {
    clearTimeout(stateRef.timerId);
    stateRef.timerId = null;
  }
};

const isPanaEntry = (key, ch) => {
  if (ch?.chartType === 'pana' || /\b(PANA|PANEL)\b/i.test(key || '')) return true;
  return (
    Array.isArray(ch?.data) &&
    ch.data.some(
      (row) =>
        Array.isArray(row) &&
        row.some(
          (c) =>
            c &&
            ((typeof c.openPana === 'string' && /^\d{3}$/.test(c.openPana)) ||
              (typeof c.closePana === 'string' && /^\d{3}$/.test(c.closePana)))
        )
    )
  );
};

const getTodayIST = () => {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const colIdx = (ist.getUTCDay() + 6) % 7; // 0=Mon ... 6=Sun
  const iso = ist.toISOString().slice(0, 10);
  const dayNum = String(ist.getUTCDate()).padStart(2, '0');
  const mon = MONTHS_SHORT[ist.getUTCMonth()] || '';
  return {
    colIdx,
    iso,
    dayShort: DAY_NAMES[colIdx] || 'Day',
    label: `${DAY_NAMES[colIdx] || 'Day'} ${dayNum} ${mon}`
  };
};

const isSundayOffMarket = (grid, cols) => {
  if (cols < 7) return true;
  let checked = 0;
  let holidays = 0;
  for (let r = grid.length - 1; r >= 0 && checked < 4; r--) {
    const v = (grid[r]?.[6]?.val || '').toString().trim();
    if (!v) continue;
    checked++;
    if (v === '**' || v === '*' || v === '-') holidays++;
  }
  return checked >= 3 && holidays === checked;
};

const classifyMarketForToday = (grid, cols, updatedAt, today) => {
  let lastR = -1;
  let lastC = -1;
  let lastVal = '';
  for (let r = 0; r < grid.length; r++) {
    if (!Array.isArray(grid[r])) continue;
    for (let c = 0; c < Math.min(cols, grid[r].length); c++) {
      const v = (grid[r][c]?.val || '').toString().trim();
      if (v !== '') {
        lastR = r;
        lastC = c;
        lastVal = v;
      }
    }
  }

  // Market does not play on today's weekday (e.g., 5-day market on Sat/Sun, 6-day or Sun-off market on Sun)
  if (today.colIdx >= cols) {
    return { status: 'OFF_TODAY' };
  }
  if (today.colIdx === 6 && isSundayOffMarket(grid, cols)) {
    return { status: 'OFF_TODAY' };
  }

  if (lastR === -1 || lastC === -1) {
    return { status: 'UPCOMING_TODAY', targetRow: 1, targetCol: 1, lastVal: '', isLiveOpen: false };
  }

  // Check freshness of chart update so a 7+ day stale chart with matching weekday col is never misclassified as today's result
  const updatedMs = updatedAt ? (typeof updatedAt === 'number' ? updatedAt : Date.parse(updatedAt)) : NaN;
  const ageDays = Number.isFinite(updatedMs) ? (Date.now() - updatedMs) / (24 * 3600 * 1000) : 0;
  const isRecentThisWeek = !Number.isFinite(updatedMs) || ageDays < 5;

  // Same weekday column as today
  if (lastC === today.colIdx && isRecentThisWeek) {
    if (/^\d{2}$/.test(lastVal)) {
      return {
        status: 'COMPLETED_TODAY',
        targetRow: lastR + 1,
        targetCol: lastC + 1,
        actualJodi: lastVal,
        lastVal
      };
    }
    if (/^\d$/.test(lastVal)) {
      return {
        status: 'UPCOMING_TODAY',
        targetRow: lastR + 1,
        targetCol: lastC + 1,
        lastVal,
        isLiveOpen: true,
        liveOpenDigit: lastVal
      };
    }
    if (lastVal === '**' || lastVal === '*' || lastVal === '-') {
      return { status: 'OFF_TODAY' };
    }
  }

  // Live open on a non-today col or pending next slot
  if (/^\d$/.test(lastVal)) {
    return {
      status: 'UPCOMING_TODAY',
      targetRow: lastR + 1,
      targetCol: lastC + 1,
      lastVal,
      isLiveOpen: true,
      liveOpenDigit: lastVal
    };
  }

  const nextRow = lastC >= cols - 1 ? lastR + 2 : lastR + 1;
  const nextCol = lastC >= cols - 1 ? 1 : lastC + 2;

  return {
    status: 'UPCOMING_TODAY',
    targetRow: nextRow,
    targetCol: nextCol,
    lastVal,
    isLiveOpen: false
  };
};

const evalSide2Fam = (top3Items = [], actualDigit) => {
  const digits = top3Items.map((x) => x.digit);
  const standalone = top3Items.find((x) => x.pairWith === null || x.pairWith === undefined) || null;
  const extraCut = standalone ? cutDigit(standalone.digit) : null;
  const direct = digits.includes(actualDigit);
  const cut = !direct && extraCut !== null && actualDigit === extraCut;
  return {
    digits,
    extraCut,
    direct,
    cut,
    pass: direct || cut,
    status: direct ? 'DIRECT' : cut ? 'CUT' : 'FAIL'
  };
};

export const BestMarketsPanel = ({ onSelectMarket }) => {
  const { charts = {} } = useChart();
  const [filterGrade, setFilterGrade] = useState('ALL');
  const [todayInfo, setTodayInfo] = useState(() => getTodayIST());
  const [scanTick, setScanTick] = useState(0);

  const jodiKeys = useMemo(() => {
    const allSorted = sortChartsByMarketTime(Object.keys(charts || {}));
    return allSorted.filter((k) => !isPanaEntry(k, charts[k]) && Array.isArray(charts[k]?.data) && charts[k].data.length > 0);
  }, [charts]);

  const chartsFingerprint = useMemo(
    () => buildChartsFingerprint(charts, jodiKeys, todayInfo.iso),
    [charts, jodiKeys, todayInfo.iso]
  );

  // Instant 0ms hydration from module-level cache on remount / tab switch
  const cachedToday = TODAY_SCAN_CACHE.get(chartsFingerprint);
  const cachedHistory = HISTORY_30D_CACHE.get(chartsFingerprint);

  const [upcomingResults, setUpcomingResults] = useState(() => cachedToday?.upcoming || []);
  const [completedResults, setCompletedResults] = useState(() => cachedToday?.completed || []);
  const [offTodayCount, setOffTodayCount] = useState(() => cachedToday?.offCount || 0);
  const [isScanning, setIsScanning] = useState(() => !cachedToday && jodiKeys.length > 0);
  const [progress, setProgress] = useState(() =>
    cachedToday
      ? { done: jodiKeys.length, total: jodiKeys.length, currentName: '' }
      : { done: 0, total: jodiKeys.length, currentName: '' }
  );

  const [historyDays, setHistoryDays] = useState(() => cachedHistory || []);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyProgress, setHistoryProgress] = useState({ done: 0, total: 0, currentName: '' });
  const [expandedDayIso, setExpandedDayIso] = useState(null);
  const [avoidSubView, setAvoidSubView] = useState('MARKET'); // 'MARKET' | 'DAY'
  const [expandedAvoidMarket, setExpandedAvoidMarket] = useState(null);
  const [expandedAvoidDayIso, setExpandedAvoidDayIso] = useState(null);
  const runIdRef = useRef(0);
  const historyRunIdRef = useRef(0);

  const handleForceRescan = () => {
    TODAY_SCAN_CACHE.clear();
    HISTORY_30D_CACHE.clear();
    setScanTick((t) => t + 1);
  };

  useEffect(() => {
    const myRun = ++runIdRef.current;
    const today = getTodayIST();
    if (today.iso !== todayInfo.iso) {
      setTodayInfo(today);
    }

    if (jodiKeys.length === 0) {
      setUpcomingResults([]);
      setCompletedResults([]);
      setOffTodayCount(0);
      setIsScanning(false);
      setProgress({ done: 0, total: 0, currentName: '' });
      return;
    }

    const fp = buildChartsFingerprint(charts, jodiKeys, today.iso);
    const hit = TODAY_SCAN_CACHE.get(fp);
    if (hit) {
      setUpcomingResults(hit.upcoming);
      setCompletedResults(hit.completed);
      setOffTodayCount(hit.offCount);
      setProgress({ done: jodiKeys.length, total: jodiKeys.length, currentName: '' });
      setIsScanning(false);
      return;
    }

    setIsScanning(true);
    setProgress({ done: 0, total: jodiKeys.length, currentName: '' });
    const upcoming = [];
    const completed = [];
    let offCount = 0;
    let idx = 0;
    const sched = { cancelled: false, rafId: null, timerId: null };

    // Process strictly 1 market per painted frame so mobile WebView stays locked at 60fps with zero freeze
    const processOneMarket = () => {
      if (sched.cancelled || runIdRef.current !== myRun) return;
      const key = jodiKeys[idx];
      const ch = charts[key];
      const displayName = ch ? getChartDisplayName(key, ch) : key;

      if (ch && Array.isArray(ch.data)) {
        const cols = ch.cols || 7;
        const cls = classifyMarketForToday(ch.data, cols, ch.updatedAt, today);
        if (cls.status === 'OFF_TODAY') {
          offCount++;
        } else {
          try {
            const pred = computePositionStrictJodiPrediction({
              grid: ch.data,
              cols,
              chartName: key,
              targetRow: cls.targetRow,
              targetCol: cls.targetCol,
              useLiveOpen: false
            });
            if (pred && !pred.empty && pred.confidenceInfo) {
              const ci = pred.confidenceInfo;
              const avoidOpenArr = (pred.avoidOpenDigits || []).map((x) => Number(x.digit));
              const avoidCloseArr = (pred.avoidCloseDigits || []).map((x) => Number(x.digit));

              const baseItem = {
                key,
                displayName,
                nextRow: cls.targetRow,
                nextCol: cls.targetCol,
                dayLabel: DAY_NAMES[cls.targetCol - 1] || `C${cls.targetCol}`,
                lastVal: cls.lastVal || '',
                isLiveOpen: Boolean(cls.isLiveOpen),
                liveOpenDigit: cls.liveOpenDigit || null,
                mlGrade: ci.mlGrade,
                mlStrong: ci.mlStrong,
                mlLabel: ci.label,
                mlScore: ci.mlScore,
                mlZ: ci.mlZ,
                mlSummary: ci.mlSummary,
                agreeCount: ci.agreeCount,
                regimeShift: ci.regimeShift,
                regimeStatus: ci.regimeStatus,
                logLossAvg: ci.logLossAvg,
                any2FamPct: ci.any2FamPct,
                maxFailStreak: ci.maxFailStreak,
                dayPct: ci.dayPct,
                openML: ci.openML || null,
                closeML: ci.closeML || null,
                avoidOpenArr,
                avoidCloseArr,
                avoidOpen: avoidOpenArr.join(' '),
                avoidClose: avoidCloseArr.join(' '),
                redRiskInfo: pred.redRiskInfo || null,
                cooldownInfo: pred.cooldownInfo || null,
                topOpens: (pred.topOpens || []).map((x) => x.digit).join(' '),
                topCloses: (pred.topCloses || []).map((x) => x.digit).join(' '),
                top6Jodis: (pred.top6 || (pred.top10 || pred.top8 || pred.top5 || pred.top3 || []).slice(0, 6)).map((x) => x.jodi).join(' · '),
                jodiSharpInfo: pred.jodiSharpInfo || null
              };

              if (cls.status === 'COMPLETED_TODAY') {
                const actualJodi = cls.actualJodi;
                const actualO = parseInt(actualJodi[0], 10);
                const actualC = parseInt(actualJodi[1], 10);
                const openEval = evalSide2Fam(pred.topOpens || [], actualO);
                const closeEval = evalSide2Fam(pred.topCloses || [], actualC);
                const dayPass = openEval.pass || closeEval.pass;
                const dayBoth = openEval.pass && closeEval.pass;
                const dayResult = dayBoth ? 'BOTH' : dayPass ? 'PASS' : 'FAIL';
                const mlRight = ci.mlGrade === 'SKIP' ? !dayPass : dayPass;
                const top6List = (pred.top6 || (pred.top10 || pred.top8 || pred.top5 || pred.top3 || []).slice(0, 6)).map((x) => x.jodi);
                const jodiExactPass = top6List.includes(actualJodi);
                const avoidOpenPass = avoidOpenArr.length > 0 ? !avoidOpenArr.includes(actualO) : null;
                const avoidClosePass = avoidCloseArr.length > 0 ? !avoidCloseArr.includes(actualC) : null;
                const avoidBothPass =
                  avoidOpenPass !== null && avoidClosePass !== null ? avoidOpenPass && avoidClosePass : null;
                completed.push({
                  ...baseItem,
                  actualJodi,
                  actualO,
                  actualC,
                  isRed: isRedJodi(actualJodi),
                  openEval,
                  closeEval,
                  dayPass,
                  dayBoth,
                  dayResult,
                  mlRight,
                  jodiExactPass,
                  avoidOpenPass,
                  avoidClosePass,
                  avoidBothPass
                });
              } else {
                upcoming.push(baseItem);
              }
            }
          } catch (err) {
            console.error(`BestMarkets scan error for ${key}:`, err);
          }
        }
      }

      idx++;
      const sortedUpcoming = [...upcoming].sort((a, b) => b.mlZ - a.mlZ);
      const sortedCompleted = [...completed].sort((a, b) => b.mlZ - a.mlZ);
      setUpcomingResults(sortedUpcoming);
      setCompletedResults(sortedCompleted);
      setOffTodayCount(offCount);
      setProgress({ done: idx, total: jodiKeys.length, currentName: displayName });

      if (idx < jodiKeys.length) {
        scheduleNextFrameTask(processOneMarket, sched);
      } else {
        setBoundedCache(TODAY_SCAN_CACHE, fp, {
          upcoming: sortedUpcoming,
          completed: sortedCompleted,
          offCount
        });
        setIsScanning(false);
      }
    };

    scheduleNextFrameTask(processOneMarket, sched);
    return () => cancelScheduledTask(sched);
  }, [jodiKeys, charts, chartsFingerprint, scanTick, todayInfo.iso]);

  const counts = useMemo(() => {
    let play = 0, watch = 0, skip = 0, jodiSharp = 0;
    for (const r of upcomingResults) {
      if (r.mlGrade === 'PLAY') play++;
      else if (r.mlGrade === 'WATCH') watch++;
      else skip++;
      if (r.jodiSharpInfo?.isSharp) jodiSharp++;
    }
    return { play, watch, skip, jodiSharp };
  }, [upcomingResults]);

  const completedStats = useMemo(() => {
    const total = completedResults.length;
    let pass = 0, both = 0;
    let playPass = 0, playTotal = 0;
    let strongPass = 0, strongTotal = 0;
    let watchPass = 0, watchTotal = 0;
    let skipPass = 0, skipTotal = 0;
    let mlRight = 0;
    let avoidOpenPass = 0, avoidOpenTotal = 0;
    let avoidClosePass = 0, avoidCloseTotal = 0;
    let avoidBothPass = 0, avoidBothTotal = 0;
    for (const r of completedResults) {
      if (r.dayPass) pass++;
      if (r.dayBoth) both++;
      if (r.mlRight) mlRight++;
      if (r.avoidOpenPass !== null && r.avoidOpenPass !== undefined) {
        avoidOpenTotal++;
        if (r.avoidOpenPass) avoidOpenPass++;
      }
      if (r.avoidClosePass !== null && r.avoidClosePass !== undefined) {
        avoidCloseTotal++;
        if (r.avoidClosePass) avoidClosePass++;
      }
      if (r.avoidBothPass !== null && r.avoidBothPass !== undefined) {
        avoidBothTotal++;
        if (r.avoidBothPass) avoidBothPass++;
      }
      if (r.mlGrade === 'PLAY') {
        playTotal++;
        if (r.dayPass) playPass++;
        if (r.mlStrong) {
          strongTotal++;
          if (r.dayPass) strongPass++;
        }
      } else if (r.mlGrade === 'WATCH') {
        watchTotal++;
        if (r.dayPass) watchPass++;
      } else {
        skipTotal++;
        if (r.dayPass) skipPass++;
      }
    }
    const fail = total - pass;
    const pct = total > 0 ? Math.round((100 * pass) / total) : 0;
    return {
      total,
      pass,
      fail,
      both,
      pct,
      playPass,
      playTotal,
      strongPass,
      strongTotal,
      watchPass,
      watchTotal,
      skipPass,
      skipTotal,
      skipAvoided: skipTotal - skipPass,
      mlRight,
      avoidOpenPass,
      avoidOpenTotal,
      avoidClosePass,
      avoidCloseTotal,
      avoidBothPass,
      avoidBothTotal
    };
  }, [completedResults]);

  const visibleUpcoming = useMemo(() => {
    if (filterGrade === 'ALL') return upcomingResults;
    if (filterGrade === 'JODI_SHARP') return upcomingResults.filter((r) => r.jodiSharpInfo?.isSharp);
    if (filterGrade === 'RESULTS' || filterGrade === 'HISTORY' || filterGrade === 'AVOID') return [];
    return upcomingResults.filter((r) => r.mlGrade === filterGrade);
  }, [upcomingResults, filterGrade]);

  const isResultsView = filterGrade === 'RESULTS';
  const isHistoryView = filterGrade === 'HISTORY';
  const isAvoidView = filterGrade === 'AVOID';
  const needs30dHistory = isHistoryView || isAvoidView;

  // Compute last 30 calendar days of #1 Best Market, Daily Rankings & Avoid O/C Pass/Fail lazily & smoothly (1 market/frame + cached)
  useEffect(() => {
    if (!needs30dHistory) return;

    const hit = HISTORY_30D_CACHE.get(chartsFingerprint);
    if (hit) {
      setHistoryDays(hit);
      setIsHistoryLoading(false);
      setHistoryProgress({ done: jodiKeys.length, total: jodiKeys.length, currentName: '' });
      return;
    }

    if (jodiKeys.length === 0) {
      setHistoryDays([]);
      setIsHistoryLoading(false);
      return;
    }

    const myHistRun = ++historyRunIdRef.current;
    setIsHistoryLoading(true);
    setHistoryProgress({ done: 0, total: jodiKeys.length, currentName: '' });

    const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
    const todayCol = (istNow.getUTCDay() + 6) % 7; // 0=Mon..6=Sun
    const week0MonMs = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() - todayCol);
    const byDate = new Map();
    const sched = { cancelled: false, rafId: null, timerId: null };
    let kIdx = 0;

    // Process strictly 1 market per painted frame so scrolling & clicking remain 60fps smooth
    const runOneHistMarket = () => {
      if (sched.cancelled || historyRunIdRef.current !== myHistRun) return;
      const key = jodiKeys[kIdx];
      const ch = charts[key];
      const displayName = ch ? getChartDisplayName(key, ch) : key;

      if (ch && Array.isArray(ch.data) && !/PANEL/i.test(key)) {
        const grid = ch.data;
        const cols = ch.cols || (grid[0]?.length || 7);

        let lastR = -1, lastC = -1;
        for (let r = grid.length - 1; r >= 0 && lastR === -1; r--) {
          const row = grid[r];
          if (!Array.isArray(row)) continue;
          for (let c = Math.min(cols, row.length) - 1; c >= 0; c--) {
            const v = (row[c]?.val || '').toString().trim();
            if (/^\d{1,2}$/.test(v)) { lastR = r; lastC = c; break; }
          }
        }

        if (lastR !== -1) {
          const updatedMs = ch.updatedAt ? (typeof ch.updatedAt === 'number' ? ch.updatedAt : Date.parse(ch.updatedAt)) : NaN;
          const ageDays = Number.isFinite(updatedMs) ? (Date.now() - updatedMs) / (24 * 3600 * 1000) : 0;
          const lastRowWeekOff = lastC <= todayCol && ageDays < 5 ? 0 : -1;

          const cells = [];
          const minRow = Math.max(0, lastR - 7);
          for (let r = minRow; r <= lastR; r++) {
            const row = grid[r];
            if (!Array.isArray(row)) continue;
            const wkDiff = (r - lastR) + lastRowWeekOff;
            for (let c = 0; c < Math.min(cols, row.length); c++) {
              const v = (row[c]?.val || '').toString().trim();
              if (/^\d{2}$/.test(v)) {
                const dtMs = week0MonMs + (wkDiff * 7 + c) * 86400000;
                const dObj = new Date(dtMs);
                const iso = dObj.toISOString().slice(0, 10);
                if (iso > todayInfo.iso) continue;
                const label = `${DAY_NAMES[(dObj.getUTCDay() + 6) % 7]} ${String(dObj.getUTCDate()).padStart(2, '0')} ${MONTHS_SHORT[dObj.getUTCMonth()]}`;
                cells.push({ r, c, o: parseInt(v[0], 10), cl: parseInt(v[1], 10), val: v, iso, label });
              }
            }
          }

          if (cells.length > 0) {
            try {
              const batchMap = computePositionStrictJodiBatch({
                grid,
                cols,
                chartName: key,
                targetCells: cells
              });
              for (const cell of cells) {
                const res = batchMap.get(`${cell.r}_${cell.c}`);
                if (!res || res.empty || !res.confidenceInfo) continue;
                const ci = res.confidenceInfo;
                const oEval = evalSide2Fam(res.topOpens || [], cell.o);
                const cEval = evalSide2Fam(res.topCloses || [], cell.cl);
                const dayPass = oEval.pass || cEval.pass;
                const dayBoth = oEval.pass && cEval.pass;
                const avoidOpenArr = (res.avoidOpenDigits || []).map((x) => Number(x.digit));
                const avoidCloseArr = (res.avoidCloseDigits || []).map((x) => Number(x.digit));
                const avoidOpenPass = avoidOpenArr.length > 0 ? !avoidOpenArr.includes(cell.o) : null;
                const avoidClosePass = avoidCloseArr.length > 0 ? !avoidCloseArr.includes(cell.cl) : null;
                const avoidBothPass =
                  avoidOpenPass !== null && avoidClosePass !== null ? avoidOpenPass && avoidClosePass : null;

                if (!byDate.has(cell.iso)) byDate.set(cell.iso, { iso: cell.iso, label: cell.label, items: [] });
                byDate.get(cell.iso).items.push({
                  key,
                  displayName,
                  actualJodi: cell.val,
                  actualO: cell.o,
                  actualC: cell.cl,
                  isRed: isRedJodi(cell.val),
                  topOpens: (res.topOpens || []).map((x) => x.digit).join(' '),
                  topCloses: (res.topCloses || []).map((x) => x.digit).join(' '),
                  avoidOpenArr,
                  avoidCloseArr,
                  avoidOpen: avoidOpenArr.join(' '),
                  avoidClose: avoidCloseArr.join(' '),
                  avoidOpenPass,
                  avoidClosePass,
                  avoidBothPass,
                  redRiskInfo: res.redRiskInfo || null,
                  mlZ: ci.mlZ,
                  mlScore: ci.mlScore,
                  mlGrade: ci.mlGrade,
                  mlStrong: ci.mlStrong,
                  mlLabel: ci.label,
                  oEval,
                  cEval,
                  dayPass,
                  dayBoth
                });
              }
            } catch (err) {
              console.error(`BestMarkets history error for ${key}:`, err);
            }
          }
        }
      }

      kIdx++;
      setHistoryProgress({ done: kIdx, total: jodiKeys.length, currentName: displayName });

      if (kIdx < jodiKeys.length) {
        scheduleNextFrameTask(runOneHistMarket, sched);
      } else {
        const daysList = Array.from(byDate.values())
          .filter((d) => d.items.length >= 3)
          .sort((a, b) => b.iso.localeCompare(a.iso))
          .slice(0, 30)
          .map((d) => {
            const ranked = [...d.items].sort((a, b) => b.mlZ - a.mlZ);
            const pass = ranked.filter((x) => x.dayPass).length;
            const top3 = ranked.slice(0, 3);
            const top3Pass = top3.filter((x) => x.dayPass).length;
            let avoidOpenPass = 0, avoidOpenTotal = 0;
            let avoidClosePass = 0, avoidCloseTotal = 0;
            let avoidBothPass = 0, avoidBothTotal = 0;
            for (const x of ranked) {
              if (x.avoidOpenPass !== null) {
                avoidOpenTotal++;
                if (x.avoidOpenPass) avoidOpenPass++;
              }
              if (x.avoidClosePass !== null) {
                avoidCloseTotal++;
                if (x.avoidClosePass) avoidClosePass++;
              }
              if (x.avoidBothPass !== null) {
                avoidBothTotal++;
                if (x.avoidBothPass) avoidBothPass++;
              }
            }
            return {
              iso: d.iso,
              label: d.label,
              total: ranked.length,
              pass,
              fail: ranked.length - pass,
              pct: Math.round((100 * pass) / ranked.length),
              top1: ranked[0],
              top3Pass,
              top3Total: top3.length,
              avoidOpenPass,
              avoidOpenTotal,
              avoidClosePass,
              avoidCloseTotal,
              avoidBothPass,
              avoidBothTotal,
              ranked
            };
          });
        setBoundedCache(HISTORY_30D_CACHE, chartsFingerprint, daysList);
        setHistoryDays(daysList);
        setIsHistoryLoading(false);
      }
    };

    scheduleNextFrameTask(runOneHistMarket, sched);
    return () => cancelScheduledTask(sched);
  }, [needs30dHistory, chartsFingerprint, jodiKeys, charts, todayInfo.iso, scanTick]);

  const historySummary = useMemo(() => {
    let days = historyDays.length;
    let top1Pass = 0, top3Pass = 0, top3Total = 0, allPass = 0, allTotal = 0;
    for (const d of historyDays) {
      if (d.top1?.dayPass) top1Pass++;
      top3Pass += d.top3Pass;
      top3Total += d.top3Total;
      allPass += d.pass;
      allTotal += d.total;
    }
    const top1Pct = days > 0 ? parseFloat(((100 * top1Pass) / days).toFixed(1)) : 0;
    const top3Pct = top3Total > 0 ? parseFloat(((100 * top3Pass) / top3Total).toFixed(1)) : 0;
    const allPct = allTotal > 0 ? parseFloat(((100 * allPass) / allTotal).toFixed(1)) : 0;
    const edgePp = parseFloat((top1Pct - allPct).toFixed(1));
    return { days, top1Pass, top1Fail: days - top1Pass, top1Pct, top3Pass, top3Fail: top3Total - top3Pass, top3Pct, allPass, allFail: allTotal - allPass, allTotal, allPct, edgePp };
  }, [historyDays]);

  // Unified Avoid O/C Pass/Fail Audit (30D): overall KPIs + per-market drill-down
  const avoidAudit = useMemo(() => {
    let openPass = 0, openTotal = 0;
    let closePass = 0, closeTotal = 0;
    let bothPass = 0, bothTotal = 0;
    const marketMap = new Map();

    for (const day of historyDays) {
      for (const item of day.ranked) {
        if (item.avoidOpenPass !== null) {
          openTotal++;
          if (item.avoidOpenPass) openPass++;
        }
        if (item.avoidClosePass !== null) {
          closeTotal++;
          if (item.avoidClosePass) closePass++;
        }
        if (item.avoidBothPass !== null) {
          bothTotal++;
          if (item.avoidBothPass) bothPass++;
        }
        if (!marketMap.has(item.key)) {
          marketMap.set(item.key, {
            key: item.key,
            displayName: item.displayName,
            openPass: 0,
            openTotal: 0,
            closePass: 0,
            closeTotal: 0,
            bothPass: 0,
            bothTotal: 0,
            draws: []
          });
        }
        const m = marketMap.get(item.key);
        if (item.avoidOpenPass !== null) {
          m.openTotal++;
          if (item.avoidOpenPass) m.openPass++;
        }
        if (item.avoidClosePass !== null) {
          m.closeTotal++;
          if (item.avoidClosePass) m.closePass++;
        }
        if (item.avoidBothPass !== null) {
          m.bothTotal++;
          if (item.avoidBothPass) m.bothPass++;
        }
        m.draws.push({
          iso: day.iso,
          label: day.label,
          actualJodi: item.actualJodi,
          actualO: item.actualO,
          actualC: item.actualC,
          isRed: item.isRed,
          avoidOpenArr: item.avoidOpenArr,
          avoidCloseArr: item.avoidCloseArr,
          avoidOpen: item.avoidOpen,
          avoidClose: item.avoidClose,
          avoidOpenPass: item.avoidOpenPass,
          avoidClosePass: item.avoidClosePass,
          avoidBothPass: item.avoidBothPass
        });
      }
    }

    const openPct = openTotal > 0 ? parseFloat(((100 * openPass) / openTotal).toFixed(1)) : 0;
    const closePct = closeTotal > 0 ? parseFloat(((100 * closePass) / closeTotal).toFixed(1)) : 0;
    const bothPct = bothTotal > 0 ? parseFloat(((100 * bothPass) / bothTotal).toFixed(1)) : 0;
    const openEdge = parseFloat((openPct - 80).toFixed(1));
    const closeEdge = parseFloat((closePct - 80).toFixed(1));
    const bothEdge = parseFloat((bothPct - 64).toFixed(1));

    const markets = Array.from(marketMap.values())
      .map((m) => ({
        ...m,
        openFail: m.openTotal - m.openPass,
        closeFail: m.closeTotal - m.closePass,
        bothFail: m.bothTotal - m.bothPass,
        openPct: m.openTotal > 0 ? parseFloat(((100 * m.openPass) / m.openTotal).toFixed(1)) : 0,
        closePct: m.closeTotal > 0 ? parseFloat(((100 * m.closePass) / m.closeTotal).toFixed(1)) : 0,
        bothPct: m.bothTotal > 0 ? parseFloat(((100 * m.bothPass) / m.bothTotal).toFixed(1)) : 0
      }))
      .sort((a, b) => b.bothPct - a.bothPct || b.openPct - a.openPct);

    return {
      days: historyDays.length,
      openPass,
      openFail: openTotal - openPass,
      openTotal,
      openPct,
      openEdge,
      closePass,
      closeFail: closeTotal - closePass,
      closeTotal,
      closePct,
      closeEdge,
      bothPass,
      bothFail: bothTotal - bothPass,
      bothTotal,
      bothPct,
      bothEdge,
      markets
    };
  }, [historyDays]);

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div className="glass-panel rounded-3xl p-4 sm:p-5 border border-emerald-500/35 bg-gradient-to-br from-slate-950/95 via-slate-900/95 to-emerald-950/35 shadow-2xl space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
                Today&apos;s Best Markets (ML Signal Scanner)
              </h2>
              <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-200 text-[10px] font-mono font-black">
                {todayInfo.label}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Only today&apos;s remaining markets stay in Play/Watch/Skip. Markets already completed today move automatically into <span className="text-sky-300 font-bold">Results</span> (never jumping to tomorrow).
            </p>
          </div>
          <button
            type="button"
            disabled={isScanning}
            onClick={handleForceRescan}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-black text-slate-200 hover:border-emerald-400/60 hover:text-white active:scale-95 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin text-emerald-400' : ''}`} />
            {isScanning ? `Scanning ${progress.done}/${progress.total}...` : 'Rescan All'}
          </button>
        </div>

        {/* Smooth 1-market-per-frame progress strip (never blocks scrolling or taps) */}
        {isScanning && progress.total > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300/90">
              <span>
                Smooth scan: {progress.done}/{progress.total}
                {progress.currentName ? ` • ${progress.currentName}` : ''}
              </span>
              <span>{Math.round((100 * progress.done) / progress.total)}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-150"
                style={{ width: `${Math.min(100, Math.round((100 * progress.done) / progress.total))}%` }}
              />
            </div>
          </div>
        )}

        {/* Summary & Filter Cards (PLAY / WATCH / SKIP / RESULTS) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => setFilterGrade(filterGrade === 'PLAY' ? 'ALL' : 'PLAY')}
            className={`rounded-2xl p-2.5 sm:p-3 border text-left transition active:scale-98 ${
              filterGrade === 'PLAY'
                ? 'bg-emerald-900/50 border-emerald-400 shadow-lg shadow-emerald-950/50'
                : 'bg-emerald-950/35 border-emerald-500/35 hover:border-emerald-400/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> PLAY
              </span>
              <span className="text-[9px] font-mono text-emerald-200/80">68.6% bench</span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono mt-0.5">{counts.play}</div>
          </button>

          <button
            type="button"
            onClick={() => setFilterGrade(filterGrade === 'WATCH' ? 'ALL' : 'WATCH')}
            className={`rounded-2xl p-2.5 sm:p-3 border text-left transition active:scale-98 ${
              filterGrade === 'WATCH'
                ? 'bg-amber-900/45 border-amber-400 shadow-lg shadow-amber-950/50'
                : 'bg-amber-950/30 border-amber-500/35 hover:border-amber-400/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" /> WATCH
              </span>
              <span className="text-[9px] font-mono text-amber-200/80">64.7% bench</span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono mt-0.5">{counts.watch}</div>
          </button>

          <button
            type="button"
            onClick={() => setFilterGrade(filterGrade === 'SKIP' ? 'ALL' : 'SKIP')}
            className={`rounded-2xl p-2.5 sm:p-3 border text-left transition active:scale-98 ${
              filterGrade === 'SKIP'
                ? 'bg-rose-900/45 border-rose-400 shadow-lg shadow-rose-950/50'
                : 'bg-rose-950/30 border-rose-500/35 hover:border-rose-400/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-300 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> SKIP
              </span>
              <span className="text-[9px] font-mono text-rose-200/80">Noisy / Flip</span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono mt-0.5">{counts.skip}</div>
          </button>

          <button
            type="button"
            onClick={() => setFilterGrade(filterGrade === 'RESULTS' ? 'ALL' : 'RESULTS')}
            className={`rounded-2xl p-2.5 sm:p-3 border text-left transition active:scale-98 ${
              filterGrade === 'RESULTS'
                ? 'bg-sky-900/50 border-sky-400 shadow-lg shadow-sky-950/50'
                : 'bg-sky-950/35 border-sky-500/35 hover:border-sky-400/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-sky-300 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> RESULTS
              </span>
              <span className="text-[9px] font-mono text-sky-200/85">
                {completedStats.total > 0 ? `${completedStats.pass}P/${completedStats.fail}F` : 'Done Today'}
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white font-mono mt-0.5">{completedStats.total}</div>
          </button>
        </div>

        {/* Filter Bar: All | Play | Watch | Skip | Results | History (30D) | Avoid O/C (30D) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black">
            {[
              ['ALL', `All (${upcomingResults.length})`],
              ['PLAY', `PLAY (${counts.play})`],
              ['JODI_SHARP', `🎯 Jodi Sharp (${counts.jodiSharp})`],
              ['WATCH', `WATCH (${counts.watch})`],
              ['SKIP', `SKIP (${counts.skip})`],
              ['RESULTS', `Today Results (${completedResults.length})`],
              ['HISTORY', 'History (30D)'],
              ['AVOID', 'Avoid O/C (30D)']
            ].map(([g, label]) => (
              <button
                key={g}
                type="button"
                onClick={() => setFilterGrade(g)}
                className={`px-2.5 py-1 rounded-lg border uppercase transition inline-flex items-center gap-1 ${
                  filterGrade === g
                    ? g === 'AVOID'
                      ? 'bg-rose-500/30 border-rose-400 text-rose-100 shadow'
                      : g === 'JODI_SHARP'
                      ? 'bg-fuchsia-500/30 border-fuchsia-400 text-fuchsia-100 shadow'
                      : g === 'HISTORY'
                      ? 'bg-purple-500/30 border-purple-400 text-purple-100 shadow'
                      : g === 'RESULTS'
                      ? 'bg-sky-500/30 border-sky-400 text-sky-100 shadow'
                      : 'bg-sky-500/25 border-sky-400 text-sky-100'
                    : g === 'AVOID'
                    ? 'bg-rose-950/40 border-rose-500/40 text-rose-300 hover:text-white'
                    : g === 'JODI_SHARP'
                    ? 'bg-fuchsia-950/40 border-fuchsia-500/40 text-fuchsia-300 hover:text-white'
                    : g === 'HISTORY'
                    ? 'bg-purple-950/40 border-purple-500/40 text-purple-300 hover:text-white'
                    : g === 'RESULTS'
                    ? 'bg-sky-950/40 border-sky-500/40 text-sky-300 hover:text-white'
                    : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {g === 'HISTORY' && <History className="w-3 h-3" />}
                {g === 'AVOID' && <Ban className="w-3 h-3" />}
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
            <span>
              Today: <strong className="text-white">{upcomingResults.length + completedResults.length}</strong> total
              {completedResults.length > 0 && (
                <> • <strong className="text-emerald-300">{completedStats.pass}P</strong>/<strong className="text-rose-300">{completedStats.fail}F</strong></>
              )}
            </span>
            {offTodayCount > 0 && (
              <span className="text-slate-500">({offTodayCount} off)</span>
            )}
          </div>
        </div>
      </div>

      {/* #5 TOP 1 BEST MARKET OF THE DAY SPOTLIGHT */}
      {!isScanning && upcomingResults.length > 0 && !isResultsView && !isHistoryView && !isAvoidView && (() => {
        const top1 = upcomingResults[0];
        if (!top1) return null;
        return (
          <button
            type="button"
            onClick={() => onSelectMarket && onSelectMarket(top1.key)}
            className="w-full text-left glass-panel rounded-3xl p-4 border-2 border-emerald-400/60 bg-gradient-to-r from-emerald-950/60 via-slate-900/95 to-sky-950/40 shadow-2xl shadow-emerald-950/40 hover:brightness-110 transition active:scale-[0.99]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                  <Trophy className="w-3 h-3" /> #1 BEST MARKET TODAY
                </span>
                <span className="text-base sm:text-lg font-black text-white">{top1.displayName}</span>
                <span className="text-[11px] font-mono text-slate-400">W{top1.nextRow}·{top1.dayLabel}</span>
                {top1.cooldownInfo?.isCooldown && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/55 text-amber-200 text-[9.5px] font-mono font-black">
                    ⚡ {top1.cooldownInfo.label}
                  </span>
                )}
                {top1.redRiskInfo?.isTrap && (
                  <span className="px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/60 text-rose-200 text-[9.5px] font-mono font-black">
                    ⚠ {top1.redRiskInfo.label} ({top1.redRiskInfo.probPct}%)
                  </span>
                )}
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/70 text-emerald-200 text-xs font-mono font-black">
                {top1.mlLabel} • {top1.mlScore}/99
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 font-mono text-xs">
              <div className="bg-slate-950/75 rounded-xl px-2.5 py-1.5 border border-emerald-500/30">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] text-emerald-400 font-bold uppercase">Open</span>
                  {top1.openML && (
                    <span className={`text-[8px] font-black px-1 rounded ${
                      top1.openML.grade === 'PLAY' ? 'bg-emerald-500/25 text-emerald-200' : top1.openML.grade === 'SKIP' ? 'bg-rose-500/25 text-rose-200' : 'bg-amber-500/20 text-amber-200'
                    }`}>
                      {top1.openML.strong ? 'STRONG' : top1.openML.grade}
                    </span>
                  )}
                </div>
                <span className="text-white font-black block mt-0.5">{top1.topOpens}</span>
              </div>
              <div className="bg-slate-950/75 rounded-xl px-2.5 py-1.5 border border-blue-500/30">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] text-blue-400 font-bold uppercase">Close</span>
                  {top1.closeML && (
                    <span className={`text-[8px] font-black px-1 rounded ${
                      top1.closeML.grade === 'PLAY' ? 'bg-emerald-500/25 text-emerald-200' : top1.closeML.grade === 'SKIP' ? 'bg-rose-500/25 text-rose-200' : 'bg-amber-500/20 text-amber-200'
                    }`}>
                      {top1.closeML.strong ? 'STRONG' : top1.closeML.grade}
                    </span>
                  )}
                </div>
                <span className="text-white font-black block mt-0.5">{top1.topCloses}</span>
              </div>
              <div className="bg-slate-950/75 rounded-xl px-2.5 py-1.5 border border-rose-500/30">
                <span className="text-[9px] text-rose-300 font-bold uppercase block">Avoid O / C</span>
                <span className="text-rose-200 font-black block mt-0.5">
                  {top1.avoidOpen || '—'} <span className="text-slate-500">/</span> {top1.avoidClose || '—'}
                </span>
              </div>
              <div className="bg-slate-950/75 rounded-xl px-2.5 py-1.5 border border-purple-500/30">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9px] text-purple-300 font-bold uppercase">Top-6 Jodi</span>
                  {top1.jodiSharpInfo?.isSharp && (
                    <span className="text-[8px] font-black px-1 rounded bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/50">
                      🎯 SHARP
                    </span>
                  )}
                </div>
                <span className="text-purple-100 font-black block mt-0.5 text-[10.5px] leading-snug break-words">{top1.top6Jodis}</span>
              </div>
            </div>
          </button>
        );
      })()}

      {/* BODY */}
      {isAvoidView ? (
        /* UNIFIED AVOID OPEN & CLOSE PASS/FAIL AUDIT (LAST 30 DAYS) */
        <div className="space-y-3">
          {isHistoryLoading ? (
            <div className="glass-panel rounded-2xl p-6 text-center border border-rose-500/35 space-y-2.5">
              <RefreshCw className="w-6 h-6 text-rose-400 animate-spin mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                Auditing Avoid Open &amp; Close Pass/Fail ({historyProgress.done}/{historyProgress.total}
                {historyProgress.currentName ? ` • ${historyProgress.currentName}` : ''})...
              </p>
              {historyProgress.total > 0 && (
                <div className="max-w-xs mx-auto h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all duration-150"
                    style={{ width: `${Math.min(100, Math.round((100 * historyProgress.done) / historyProgress.total))}%` }}
                  />
                </div>
              )}
            </div>
          ) : avoidAudit.openTotal === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center border border-slate-800 space-y-2">
              <Ban className="w-7 h-7 text-rose-400 mx-auto" />
              <p className="text-sm font-black text-white">No Avoid O/C audit history available yet.</p>
            </div>
          ) : (
            <>
              {/* Clear Pass/Fail Rule Legend */}
              <div className="glass-panel rounded-2xl px-3.5 py-2.5 border border-rose-500/30 bg-rose-950/20 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-mono font-black text-[10px]">
                    ✓ PASS
                  </span>
                  <span className="text-slate-200 font-semibold">
                    Avoided digits did <strong className="text-emerald-300">NOT</strong> hit (safe skip)
                  </span>
                  <span className="text-slate-600">•</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/50 text-rose-200 font-mono font-black text-[10px]">
                    ✕ FAIL
                  </span>
                  <span className="text-slate-300">An avoided digit hit</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  Random baseline: 80% per side • 64% both
                </span>
              </div>

              {/* 4 Avoid O/C KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="glass-panel rounded-2xl p-3 border border-emerald-500/40 bg-emerald-950/25">
                  <p className="text-[9.5px] font-black uppercase tracking-wider text-emerald-300">Avoid Open (2)</p>
                  <p className="text-xl font-black font-mono text-white mt-0.5">
                    {avoidAudit.openPass}P / {avoidAudit.openFail}F
                  </p>
                  <p className="text-[10px] font-mono text-emerald-300 font-bold">
                    {avoidAudit.openPct}% safe ({avoidAudit.openEdge >= 0 ? '+' : ''}{avoidAudit.openEdge}% vs 80%)
                  </p>
                </div>
                <div className="glass-panel rounded-2xl p-3 border border-sky-500/40 bg-sky-950/25">
                  <p className="text-[9.5px] font-black uppercase tracking-wider text-sky-300">Avoid Close (2)</p>
                  <p className="text-xl font-black font-mono text-white mt-0.5">
                    {avoidAudit.closePass}P / {avoidAudit.closeFail}F
                  </p>
                  <p className="text-[10px] font-mono text-sky-300 font-bold">
                    {avoidAudit.closePct}% safe ({avoidAudit.closeEdge >= 0 ? '+' : ''}{avoidAudit.closeEdge}% vs 80%)
                  </p>
                </div>
                <div className="glass-panel rounded-2xl p-3 border border-purple-500/40 bg-purple-950/25">
                  <p className="text-[9.5px] font-black uppercase tracking-wider text-purple-300">Both O&amp;C Safe</p>
                  <p className="text-xl font-black font-mono text-white mt-0.5">
                    {avoidAudit.bothPass}P / {avoidAudit.bothFail}F
                  </p>
                  <p className="text-[10px] font-mono text-purple-200 font-bold">
                    {avoidAudit.bothPct}% ({avoidAudit.bothEdge >= 0 ? '+' : ''}{avoidAudit.bothEdge}% vs 64%)
                  </p>
                </div>
                <div className="glass-panel rounded-2xl p-3 border border-rose-500/35 bg-slate-950/75">
                  <p className="text-[9.5px] font-black uppercase tracking-wider text-rose-300">Edge vs Random</p>
                  <p className={`text-lg sm:text-xl font-black font-mono mt-0.5 ${avoidAudit.openEdge >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {avoidAudit.openEdge >= 0 ? '+' : ''}{avoidAudit.openEdge}% O
                  </p>
                  <p className="text-[10px] font-mono text-slate-300 font-bold">
                    {avoidAudit.closeEdge >= 0 ? '+' : ''}{avoidAudit.closeEdge}% C • {avoidAudit.openTotal} draws
                  </p>
                </div>
              </div>

              {/* Sub-view Switcher: By Market | By Day */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-950/90 border border-slate-800 text-[10px] font-black">
                  <button
                    type="button"
                    onClick={() => setAvoidSubView('MARKET')}
                    className={`px-3 py-1 rounded-lg uppercase transition ${
                      avoidSubView === 'MARKET'
                        ? 'bg-rose-500/30 border border-rose-400/70 text-rose-100'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    By Market ({avoidAudit.markets.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvoidSubView('DAY')}
                    className={`px-3 py-1 rounded-lg uppercase transition ${
                      avoidSubView === 'DAY'
                        ? 'bg-rose-500/30 border border-rose-400/70 text-rose-100'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    By Day ({avoidAudit.days}D)
                  </button>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  Tap any {avoidSubView === 'MARKET' ? 'market' : 'day'} to inspect every avoided Open &amp; Close
                </span>
              </div>

              {avoidSubView === 'MARKET' ? (
                <div className="space-y-2">
                  {avoidAudit.markets.map((m) => {
                    const isOpen = expandedAvoidMarket === m.key;
                    return (
                      <div key={m.key} className="glass-panel rounded-2xl border border-slate-800 overflow-hidden bg-slate-950/75">
                        <button
                          type="button"
                          onClick={() => setExpandedAvoidMarket(isOpen ? null : m.key)}
                          className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-900/70 transition"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs sm:text-sm font-black text-white">{m.displayName}</span>
                            <span className="text-[10px] font-mono text-slate-400">({m.openTotal} draws)</span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap font-mono text-[10px]">
                            <span className={`px-2 py-0.5 rounded-lg border font-black ${
                              m.openPct >= 80
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            }`}>
                              O: {m.openPass}P/{m.openFail}F ({m.openPct}%)
                            </span>
                            <span className={`px-2 py-0.5 rounded-lg border font-black ${
                              m.closePct >= 80
                                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            }`}>
                              C: {m.closePass}P/{m.closeFail}F ({m.closePct}%)
                            </span>
                            <span className={`px-2 py-0.5 rounded-lg border font-black ${
                              m.bothPct >= 64
                                ? 'bg-purple-500/20 border-purple-400/50 text-purple-200'
                                : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                            }`}>
                              Both: {m.bothPct}%
                            </span>
                            {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="border-t border-slate-800/90 px-3 py-2.5 bg-slate-950/90 overflow-x-auto">
                            <div className="flex items-center justify-between mb-2 text-[10px]">
                              <span className="font-mono text-slate-400">
                                Last {m.draws.length} draws • Green ✓ = avoided digit stayed away
                              </span>
                              {onSelectMarket && (
                                <button
                                  type="button"
                                  onClick={() => onSelectMarket(m.key)}
                                  className="inline-flex items-center gap-0.5 text-emerald-300 hover:text-emerald-200 font-black"
                                >
                                  Open Chart <ArrowUpRight className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                            <table className="w-full text-left font-mono text-[11px]">
                              <thead className="text-[9.5px] uppercase text-slate-500 border-b border-slate-800">
                                <tr>
                                  <th className="py-1.5 pr-2">Date</th>
                                  <th className="py-1.5 px-2 text-center">Actual</th>
                                  <th className="py-1.5 px-2">Avoid Open (2)</th>
                                  <th className="py-1.5 px-2">Avoid Close (2)</th>
                                  <th className="py-1.5 pl-2 text-right">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/60">
                                {m.draws.map((dr) => (
                                  <tr key={`${m.key}_${dr.iso}`}>
                                    <td className="py-1.5 pr-2 text-slate-300 whitespace-nowrap">{dr.label}</td>
                                    <td className="py-1.5 px-2 text-center">
                                      <span className={`font-black ${dr.isRed ? 'text-rose-300' : 'text-white'}`}>{dr.actualJodi}</span>
                                    </td>
                                    <td className="py-1.5 px-2 whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded font-black ${
                                        dr.avoidOpenPass ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                                      }`}>
                                        {dr.avoidOpen} {dr.avoidOpenPass ? '✓' : `✕ (${dr.actualO})`}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-2 whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded font-black ${
                                        dr.avoidClosePass ? 'bg-sky-500/15 text-sky-300' : 'bg-rose-500/20 text-rose-300'
                                      }`}>
                                        {dr.avoidClose} {dr.avoidClosePass ? '✓' : `✕ (${dr.actualC})`}
                                      </span>
                                    </td>
                                    <td className="py-1.5 pl-2 text-right whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-black ${
                                        dr.avoidBothPass
                                          ? 'bg-emerald-500/25 text-emerald-200'
                                          : dr.avoidOpenPass || dr.avoidClosePass
                                          ? 'bg-amber-500/20 text-amber-200'
                                          : 'bg-rose-500/25 text-rose-200'
                                      }`}>
                                        {dr.avoidBothPass
                                          ? '✓ BOTH SAFE'
                                          : dr.avoidOpenPass
                                          ? 'O ✓ / C ✕'
                                          : dr.avoidClosePass
                                          ? 'O ✕ / C ✓'
                                          : '✕ BOTH HIT'}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  {historyDays.map((d) => {
                    const isOpen = expandedAvoidDayIso === d.iso;
                    const oPct = d.avoidOpenTotal > 0 ? Math.round((100 * d.avoidOpenPass) / d.avoidOpenTotal) : 0;
                    const cPct = d.avoidCloseTotal > 0 ? Math.round((100 * d.avoidClosePass) / d.avoidCloseTotal) : 0;
                    return (
                      <div key={`avoid_${d.iso}`} className="glass-panel rounded-2xl border border-slate-800 overflow-hidden bg-slate-950/75">
                        <button
                          type="button"
                          onClick={() => setExpandedAvoidDayIso(isOpen ? null : d.iso)}
                          className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-900/70 transition"
                        >
                          <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
                            <span className="font-black text-white min-w-[82px]">{d.label}</span>
                            <span className="text-[10px] text-slate-400">{d.total} mkts</span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap font-mono text-[10px]">
                            <span className={`px-2 py-0.5 rounded-lg border font-black ${
                              oPct >= 80
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            }`}>
                              Avoid O: {d.avoidOpenPass}/{d.avoidOpenTotal} ({oPct}%)
                            </span>
                            <span className={`px-2 py-0.5 rounded-lg border font-black ${
                              cPct >= 80
                                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            }`}>
                              Avoid C: {d.avoidClosePass}/{d.avoidCloseTotal} ({cPct}%)
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-purple-500/15 border border-purple-400/40 text-purple-200 font-black">
                              Both: {d.avoidBothPass}/{d.avoidBothTotal}
                            </span>
                            {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="border-t border-slate-800/90 px-3 py-2.5 bg-slate-950/90 overflow-x-auto">
                            <table className="w-full text-left font-mono text-[11px]">
                              <thead className="text-[9.5px] uppercase text-slate-500 border-b border-slate-800">
                                <tr>
                                  <th className="py-1.5 pr-2">Market</th>
                                  <th className="py-1.5 px-2 text-center">Actual</th>
                                  <th className="py-1.5 px-2">Avoid Open</th>
                                  <th className="py-1.5 px-2">Avoid Close</th>
                                  <th className="py-1.5 pl-2 text-right">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/60">
                                {d.ranked.map((item) => (
                                  <tr key={`ad_${d.iso}_${item.key}`}>
                                    <td className="py-1.5 pr-2 font-poppins font-bold text-white whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() => onSelectMarket && onSelectMarket(item.key)}
                                        className="hover:text-emerald-300 transition text-left"
                                      >
                                        {item.displayName}
                                      </button>
                                    </td>
                                    <td className="py-1.5 px-2 text-center">
                                      <span className={`font-black ${item.isRed ? 'text-rose-300' : 'text-white'}`}>{item.actualJodi}</span>
                                    </td>
                                    <td className="py-1.5 px-2 whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded font-black ${
                                        item.avoidOpenPass ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                                      }`}>
                                        {item.avoidOpen} {item.avoidOpenPass ? '✓' : '✕'}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-2 whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded font-black ${
                                        item.avoidClosePass ? 'bg-sky-500/15 text-sky-300' : 'bg-rose-500/20 text-rose-300'
                                      }`}>
                                        {item.avoidClose} {item.avoidClosePass ? '✓' : '✕'}
                                      </span>
                                    </td>
                                    <td className="py-1.5 pl-2 text-right whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-black ${
                                        item.avoidBothPass
                                          ? 'bg-emerald-500/25 text-emerald-200'
                                          : item.avoidOpenPass || item.avoidClosePass
                                          ? 'bg-amber-500/20 text-amber-200'
                                          : 'bg-rose-500/25 text-rose-200'
                                      }`}>
                                        {item.avoidBothPass
                                          ? '✓ BOTH SAFE'
                                          : item.avoidOpenPass
                                          ? 'O ✓ / C ✕'
                                          : item.avoidClosePass
                                          ? 'O ✕ / C ✓'
                                          : '✕ BOTH HIT'}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      ) : isHistoryView ? (
        /* SEPARATE #1 BEST MARKET & DAILY RANKING HISTORY (LAST 30 DAYS) */
        <div className="space-y-3">
          {isHistoryLoading ? (
            <div className="glass-panel rounded-2xl p-6 text-center border border-purple-500/35 space-y-2.5">
              <RefreshCw className="w-6 h-6 text-purple-400 animate-spin mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                Building 30-day History &amp; Daily Ranking ({historyProgress.done}/{historyProgress.total}
                {historyProgress.currentName ? ` • ${historyProgress.currentName}` : ''})...
              </p>
              {historyProgress.total > 0 && (
                <div className="max-w-xs mx-auto h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 to-sky-400 transition-all duration-150"
                    style={{ width: `${Math.min(100, Math.round((100 * historyProgress.done) / historyProgress.total))}%` }}
                  />
                </div>
              )}
            </div>
          ) : historyDays.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center border border-slate-800 space-y-2">
              <History className="w-7 h-7 text-purple-400 mx-auto" />
              <p className="text-sm font-black text-white">No multi-market history available yet.</p>
            </div>
          ) : (
            <>
              {/* 30D Summary KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="glass-panel rounded-2xl p-3 border border-emerald-500/40 bg-emerald-950/25">
                  <p className="text-[9.5px] font-black uppercase tracking-wider text-emerald-300">#1 Best Pick (30D)</p>
                  <p className="text-xl font-black font-mono text-white mt-0.5">
                    {historySummary.top1Pass}P / {historySummary.top1Fail}F
                  </p>
                  <p className="text-[10px] font-mono text-emerald-300 font-bold">{historySummary.top1Pct}% across {historySummary.days} days</p>
                </div>
                <div className="glass-panel rounded-2xl p-3 border border-sky-500/35 bg-sky-950/20">
                  <p className="text-[9.5px] font-black uppercase tracking-wider text-sky-300">Top-3 Ranked (30D)</p>
                  <p className="text-xl font-black font-mono text-white mt-0.5">
                    {historySummary.top3Pass}P / {historySummary.top3Fail}F
                  </p>
                  <p className="text-[10px] font-mono text-sky-300 font-bold">{historySummary.top3Pct}% (top 3/day)</p>
                </div>
                <div className="glass-panel rounded-2xl p-3 border border-slate-700 bg-slate-950/65">
                  <p className="text-[9.5px] font-black uppercase tracking-wider text-slate-400">All Markets Avg</p>
                  <p className="text-xl font-black font-mono text-white mt-0.5">
                    {historySummary.allPass}P / {historySummary.allFail}F
                  </p>
                  <p className="text-[10px] font-mono text-slate-300">{historySummary.allPct}% ({historySummary.allTotal} draws)</p>
                </div>
                <div className="glass-panel rounded-2xl p-3 border border-purple-500/40 bg-purple-950/25">
                  <p className="text-[9.5px] font-black uppercase tracking-wider text-purple-300">#1 Rank Edge</p>
                  <p className={`text-xl font-black font-mono mt-0.5 ${historySummary.edgePp >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {historySummary.edgePp >= 0 ? '+' : ''}{historySummary.edgePp}%
                  </p>
                  <p className="text-[10px] font-mono text-purple-200/80">#1 vs All Markets</p>
                </div>
              </div>

              {/* Day-by-Day Expandable History List */}
              <div className="space-y-2">
                {historyDays.map((d) => {
                  const isOpen = expandedDayIso === d.iso;
                  const t1 = d.top1;
                  return (
                    <div key={d.iso} className="glass-panel rounded-2xl border border-slate-800 overflow-hidden bg-slate-950/75">
                      <button
                        type="button"
                        onClick={() => setExpandedDayIso(isOpen ? null : d.iso)}
                        className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-900/70 transition"
                      >
                        <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
                          <span className="font-black text-white min-w-[82px]">{d.label}</span>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-700 text-[10px] text-slate-300 font-bold">
                            {d.total} mkts • {d.pass}P/{d.fail}F ({d.pct}%)
                          </span>
                          {t1 && (
                            <span className="inline-flex items-center gap-1.5 text-[11px]">
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-200">
                                #1
                              </span>
                              <span className="font-poppins font-black text-white">{t1.displayName}</span>
                              <span className="text-[10px] text-slate-400">({t1.mlStrong ? 'SP' : t1.mlGrade} {t1.mlScore})</span>
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${t1.isRed ? 'bg-rose-500/20 text-rose-200' : 'bg-slate-800 text-white'}`}>
                                {t1.actualJodi}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {t1 && (
                            <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-mono font-black ${
                              t1.dayBoth
                                ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-100'
                                : t1.dayPass
                                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                                : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                            }`}>
                              {t1.dayBoth ? '✓ BOTH' : t1.dayPass ? '✓ PASS' : '✕ FAIL'}
                            </span>
                          )}
                          {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="border-t border-slate-800/90 px-3 py-2.5 bg-slate-950/90 overflow-x-auto">
                          <table className="w-full text-left font-mono text-[11px]">
                            <thead className="text-[9.5px] uppercase text-slate-500 border-b border-slate-800">
                              <tr>
                                <th className="py-1.5 pr-2">Rank</th>
                                <th className="py-1.5 px-2">Market</th>
                                <th className="py-1.5 px-2">ML Signal</th>
                                <th className="py-1.5 px-2">Open / Close</th>
                                <th className="py-1.5 px-2">Avoid O / C</th>
                                <th className="py-1.5 px-2 text-center">Actual</th>
                                <th className="py-1.5 pl-2 text-right">Result</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60">
                              {d.ranked.map((item, rIdx) => (
                                <tr key={`${d.iso}_${item.key}`} className={rIdx === 0 ? 'bg-emerald-950/20' : ''}>
                                  <td className="py-1.5 pr-2 font-black text-slate-300">#{rIdx + 1}</td>
                                  <td className="py-1.5 px-2 font-poppins font-bold text-white whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => onSelectMarket && onSelectMarket(item.key)}
                                      className="hover:text-emerald-300 transition text-left"
                                    >
                                      {item.displayName}
                                    </button>
                                  </td>
                                  <td className="py-1.5 px-2 whitespace-nowrap">
                                    <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-black ${
                                      item.mlGrade === 'PLAY'
                                        ? 'bg-emerald-500/20 text-emerald-200'
                                        : item.mlGrade === 'SKIP'
                                        ? 'bg-rose-500/20 text-rose-200'
                                        : 'bg-amber-500/20 text-amber-200'
                                    }`}>
                                      {item.mlStrong ? 'SP' : item.mlGrade} {item.mlScore}
                                    </span>
                                  </td>
                                  <td className="py-1.5 px-2 whitespace-nowrap text-slate-300">
                                    <span className={item.oEval.pass ? 'text-emerald-300 font-black' : ''}>O:{item.topOpens}</span>{' '}
                                    <span className="text-slate-600">|</span>{' '}
                                    <span className={item.cEval.pass ? 'text-blue-300 font-black' : ''}>C:{item.topCloses}</span>
                                  </td>
                                  <td className="py-1.5 px-2 whitespace-nowrap text-[10px]">
                                    <span className={item.avoidOpenPass ? 'text-emerald-300 font-bold' : 'text-rose-400 font-black'}>
                                      O:{item.avoidOpen} {item.avoidOpenPass ? '✓' : '✕'}
                                    </span>{' '}
                                    <span className="text-slate-600">|</span>{' '}
                                    <span className={item.avoidClosePass ? 'text-sky-300 font-bold' : 'text-rose-400 font-black'}>
                                      C:{item.avoidClose} {item.avoidClosePass ? '✓' : '✕'}
                                    </span>
                                  </td>
                                  <td className="py-1.5 px-2 text-center">
                                    <span className={`font-black ${item.isRed ? 'text-rose-300' : 'text-white'}`}>{item.actualJodi}</span>
                                  </td>
                                  <td className="py-1.5 pl-2 text-right whitespace-nowrap">
                                    <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-black ${
                                      item.dayBoth
                                        ? 'bg-emerald-500/25 text-emerald-200'
                                        : item.dayPass
                                        ? 'bg-amber-500/20 text-amber-200'
                                        : 'bg-rose-500/20 text-rose-300'
                                    }`}>
                                      {item.dayBoth ? '✓ BOTH' : item.dayPass ? '✓ PASS' : '✕ FAIL'}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : isScanning && upcomingResults.length === 0 && completedResults.length === 0 ? (
        <div className="glass-panel rounded-2xl p-8 text-center border border-slate-800 space-y-2">
          <RefreshCw className="w-7 h-7 text-emerald-400 animate-spin mx-auto" />
          <p className="text-sm font-bold text-slate-200">
            Scanning {progress.done} / {progress.total} markets with ML Quality Classifier...
          </p>
        </div>
      ) : isResultsView ? (
        /* TODAY'S COMPLETED RESULTS VIEW */
        <div className="space-y-3">
          {completedResults.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center border border-slate-800 space-y-2">
              <Clock className="w-7 h-7 text-sky-400 mx-auto" />
              <p className="text-sm font-black text-white">No completed results yet for {todayInfo.label}</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                As each market posts its full 2-digit result today, it will automatically move out of Play/Watch/Skip and appear here with its Pass/Fail &amp; ML check.
              </p>
            </div>
          ) : (
            <>
              {/* Today's Completed Scoreboard Strip */}
              <div className="glass-panel px-4 py-3 rounded-2xl border border-sky-500/35 bg-slate-950/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                    {todayInfo.label} Done ({completedStats.total}):
                  </span>
                  <span className={`px-2 py-0.5 rounded-lg border font-black ${
                    completedStats.pct >= 65
                      ? 'bg-emerald-950/70 border-emerald-400/55 text-emerald-200'
                      : completedStats.pct >= 50
                      ? 'bg-amber-950/60 border-amber-400/50 text-amber-200'
                      : 'bg-rose-950/60 border-rose-400/50 text-rose-200'
                  }`}>
                    {completedStats.pass}P / {completedStats.fail}F ({completedStats.pct}%)
                  </span>
                  {completedStats.playTotal > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 font-bold">
                      PLAY: {completedStats.playPass}/{completedStats.playTotal}
                    </span>
                  )}
                  {completedStats.watchTotal > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-amber-950/45 border border-amber-500/35 text-amber-200 font-bold">
                      WATCH: {completedStats.watchPass}/{completedStats.watchTotal}
                    </span>
                  )}
                  {completedStats.skipTotal > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-rose-950/45 border border-rose-500/35 text-rose-200 font-bold">
                      SKIP: {completedStats.skipPass}/{completedStats.skipTotal} ({completedStats.skipAvoided} avoided ✓)
                    </span>
                  )}
                  {completedStats.avoidOpenTotal > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-purple-950/45 border border-purple-500/40 text-purple-200 font-bold">
                      Avoid O: {completedStats.avoidOpenPass}/{completedStats.avoidOpenTotal} • C: {completedStats.avoidClosePass}/{completedStats.avoidCloseTotal}
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-slate-400">
                  ML Accuracy: <strong className="text-white">{completedStats.mlRight}/{completedStats.total}</strong>
                </span>
              </div>

              {/* Completed Market Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {completedResults.map((m, i) => {
                  const mlBadgeLabel = m.mlStrong ? 'STRONG PLAY' : m.mlGrade;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => onSelectMarket && onSelectMarket(m.key)}
                      className={`text-left rounded-2xl p-3.5 border transition active:scale-[0.99] hover:brightness-110 ${
                        m.dayBoth
                          ? 'bg-gradient-to-br from-emerald-950/60 via-slate-950/90 to-slate-900/90 border-emerald-400/55'
                          : m.dayPass
                          ? 'bg-gradient-to-br from-emerald-950/35 via-slate-950/90 to-slate-900/90 border-emerald-500/35'
                          : 'bg-gradient-to-br from-rose-950/35 via-slate-950/90 to-slate-900/90 border-rose-500/35'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                              #{i + 1}
                            </span>
                            <span className="text-sm font-black text-white truncate">{m.displayName}</span>
                            <span className="text-[10px] font-mono text-slate-400">
                              W{m.nextRow}·{m.dayLabel}
                            </span>
                            <span className={`px-2 py-0.5 rounded-lg border text-xs font-mono font-black ${
                              m.isRed
                                ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                                : 'bg-slate-800 border-slate-600 text-white'
                            }`}>
                              {m.actualJodi}
                            </span>
                          </div>
                          <p className="text-[10px] font-mono text-slate-400 mt-1 leading-snug break-words">
                            {m.mlSummary}
                          </p>
                        </div>

                        <div className="flex flex-col items-end shrink-0 gap-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-mono font-black uppercase ${
                              m.dayBoth
                                ? 'bg-emerald-500/25 border-emerald-400/75 text-emerald-100'
                                : m.dayPass
                                ? 'bg-amber-500/20 border-amber-400/65 text-amber-200'
                                : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                            }`}
                          >
                            {m.dayPass ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                            {m.dayBoth ? 'BOTH PASS' : m.dayPass ? 'PASS' : 'FAIL'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-lg border text-[9.5px] font-mono font-black ${
                              m.mlRight
                                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                                : 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                            }`}
                          >
                            {mlBadgeLabel} {m.mlRight ? '✓' : '✕'} • {m.mlScore}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 mt-2.5 pt-2 border-t border-slate-800/80 font-mono text-[10px]">
                        <div className={`rounded-lg px-2 py-1 border ${
                          m.openEval.pass ? 'bg-emerald-950/45 border-emerald-500/40' : 'bg-slate-900/80 border-slate-800/80'
                        }`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[8.5px] text-emerald-400 font-bold uppercase">Open ({m.actualO})</span>
                            <span className={`text-[8px] font-black ${m.openEval.pass ? 'text-emerald-300' : 'text-rose-400'}`}>
                              {m.openEval.direct ? '✓ Dir' : m.openEval.cut ? '✓ Cut' : '✕'}
                            </span>
                          </div>
                          <span className="text-white font-black text-xs block mt-0.5">
                            {m.topOpens}
                            {m.openEval.extraCut !== null && (
                              <span className="text-[9px] text-slate-400 font-normal"> (+{m.openEval.extraCut})</span>
                            )}
                          </span>
                        </div>
                        <div className={`rounded-lg px-2 py-1 border ${
                          m.closeEval.pass ? 'bg-blue-950/45 border-blue-500/40' : 'bg-slate-900/80 border-slate-800/80'
                        }`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[8.5px] text-blue-400 font-bold uppercase">Close ({m.actualC})</span>
                            <span className={`text-[8px] font-black ${m.closeEval.pass ? 'text-emerald-300' : 'text-rose-400'}`}>
                              {m.closeEval.direct ? '✓ Dir' : m.closeEval.cut ? '✓ Cut' : '✕'}
                            </span>
                          </div>
                          <span className="text-white font-black text-xs block mt-0.5">
                            {m.topCloses}
                            {m.closeEval.extraCut !== null && (
                              <span className="text-[9px] text-slate-400 font-normal"> (+{m.closeEval.extraCut})</span>
                            )}
                          </span>
                        </div>
                        <div className={`rounded-lg px-2 py-1 border ${
                          m.jodiExactPass ? 'bg-purple-950/45 border-purple-400/50' : 'bg-slate-900/80 border-slate-800/80'
                        }`}>
                          <span className="block text-[8.5px] text-purple-300 font-bold uppercase">
                            Top-6 Jodi {m.jodiExactPass ? '★ HIT' : ''} {m.jodiSharpInfo?.isSharp ? '🎯' : ''}
                          </span>
                          <span className="text-slate-200 font-bold text-[10px] block mt-0.5 leading-snug break-words">
                            {m.top6Jodis}
                          </span>
                        </div>
                      </div>
                      {m.avoidOpenPass !== null && (
                        <div className="mt-2 pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                          <span className="text-[9px] uppercase font-black text-slate-400">Avoid Audit:</span>
                          <div className="flex items-center gap-2">
                            <span className={`px-1.5 py-0.5 rounded font-black ${
                              m.avoidOpenPass ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                            }`}>
                              O: {m.avoidOpen} {m.avoidOpenPass ? '✓ PASS' : '✕ FAIL'}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded font-black ${
                              m.avoidClosePass ? 'bg-sky-500/15 text-sky-300' : 'bg-rose-500/20 text-rose-300'
                            }`}>
                              C: {m.avoidClose} {m.avoidClosePass ? '✓ PASS' : '✕ FAIL'}
                            </span>
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : visibleUpcoming.length === 0 ? (
        <div className="glass-panel rounded-2xl p-8 text-center border border-slate-800 space-y-2.5">
          <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
          <p className="text-sm font-black text-white">
            {upcomingResults.length === 0
              ? `All markets for ${todayInfo.label} are completed!`
              : `No remaining ${filterGrade} markets left for ${todayInfo.label}.`}
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {upcomingResults.length === 0
              ? 'Next day markets will appear here automatically tomorrow.'
              : 'Completed markets are in Results so tomorrow’s draws never mix into today.'}
          </p>
          {completedResults.length > 0 && (
            <button
              type="button"
              onClick={() => setFilterGrade('RESULTS')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/60 text-sky-200 text-xs font-black hover:bg-sky-500/30 transition active:scale-95"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> View Today&apos;s Results ({completedResults.length})
            </button>
          )}
        </div>
      ) : (
        /* UPCOMING MARKETS FOR TODAY */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleUpcoming.map((m, i) => {
            const isPlay = m.mlGrade === 'PLAY';
            const isSkip = m.mlGrade === 'SKIP';
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => onSelectMarket && onSelectMarket(m.key)}
                className={`text-left rounded-2xl p-3.5 border transition active:scale-[0.99] hover:brightness-110 ${
                  isPlay
                    ? 'bg-gradient-to-br from-emerald-950/55 via-slate-950/90 to-slate-900/90 border-emerald-500/45'
                    : isSkip
                    ? 'bg-slate-950/75 border-rose-500/30 opacity-75 hover:opacity-100'
                    : 'bg-slate-950/85 border-amber-500/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        #{i + 1}
                      </span>
                      <span className="text-sm font-black text-white truncate">{m.displayName}</span>
                      <span className="text-[10px] font-mono text-slate-400">
                        W{m.nextRow}·{m.dayLabel}
                      </span>
                      {m.isLiveOpen && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/60 text-sky-200 text-[9px] font-mono font-black">
                          LIVE OPEN: {m.liveOpenDigit}
                        </span>
                      )}
                      {m.cooldownInfo?.isCooldown && (
                        <span
                          title="3+ consecutive recent fails (historically rebounds ~66.7%, watch carefully)"
                          className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-amber-200 text-[9px] font-mono font-black"
                        >
                          ⚡ {m.cooldownInfo.label}
                        </span>
                      )}
                      {m.redRiskInfo?.isTrap && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/60 text-rose-200 text-[9px] font-mono font-black">
                          ⚠ {m.redRiskInfo.label} {m.redRiskInfo.probPct}%
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] font-mono text-slate-400 mt-1 leading-snug break-words">
                      {m.mlSummary}
                    </p>
                  </div>

                  <div className="flex flex-col items-end shrink-0 gap-1">
                    <span
                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase tracking-wide ${
                        isPlay
                          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                          : isSkip
                          ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                          : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      }`}
                    >
                      {m.mlLabel} • {m.mlScore}
                    </span>
                    <span className="text-[9px] font-mono text-slate-400 flex items-center gap-0.5">
                      Open <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 mt-2.5 pt-2 border-t border-slate-800/80 font-mono text-[10px]">
                  <div className="bg-slate-900/80 rounded-lg px-2 py-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[8.5px] text-emerald-400 font-bold uppercase">Open</span>
                      {m.openML && (
                        <span className={`text-[7.5px] font-black px-1 rounded ${
                          m.openML.grade === 'PLAY' ? 'bg-emerald-500/25 text-emerald-200' : m.openML.grade === 'SKIP' ? 'bg-rose-500/25 text-rose-200' : 'bg-amber-500/20 text-amber-200'
                        }`}>
                          {m.openML.strong ? 'STRONG' : m.openML.grade}
                        </span>
                      )}
                    </div>
                    <span className="text-white font-black text-xs block mt-0.5">{m.topOpens}</span>
                  </div>
                  <div className="bg-slate-900/80 rounded-lg px-2 py-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[8.5px] text-blue-400 font-bold uppercase">Close</span>
                      {m.closeML && (
                        <span className={`text-[7.5px] font-black px-1 rounded ${
                          m.closeML.grade === 'PLAY' ? 'bg-emerald-500/25 text-emerald-200' : m.closeML.grade === 'SKIP' ? 'bg-rose-500/25 text-rose-200' : 'bg-amber-500/20 text-amber-200'
                        }`}>
                          {m.closeML.strong ? 'STRONG' : m.closeML.grade}
                        </span>
                      )}
                    </div>
                    <span className="text-white font-black text-xs block mt-0.5">{m.topCloses}</span>
                  </div>
                  <div className="bg-slate-900/80 rounded-lg px-2 py-1">
                    <span className="block text-[8.5px] text-rose-300 font-bold uppercase">Avoid O / C</span>
                    <span className="text-rose-200 font-black text-[10px] block mt-0.5">
                      {m.avoidOpen || '—'} <span className="text-slate-500">/</span> {m.avoidClose || '—'}
                    </span>
                  </div>
                </div>
                {m.top6Jodis && (
                  <div className={`mt-1.5 rounded-lg px-2 py-1 font-mono text-[10px] flex items-center justify-between gap-2 border ${
                    m.jodiSharpInfo?.isSharp
                      ? 'bg-fuchsia-950/35 border-fuchsia-500/45'
                      : 'bg-purple-950/30 border-purple-500/25'
                  }`}>
                    <span className="text-[8.5px] text-purple-300 font-bold uppercase shrink-0 flex items-center gap-1">
                      Top-6 Jodi
                      {m.jodiSharpInfo?.isSharp && (
                        <span className="px-1 rounded bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/55 text-[7.5px] font-black">
                          🎯 SHARP {m.jodiSharpInfo.massPct}%
                        </span>
                      )}
                    </span>
                    <span className="text-purple-100 font-black text-[10.5px] text-right leading-snug">{m.top6Jodis}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
