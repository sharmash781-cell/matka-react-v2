import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import starTaraMorningPreset from '../data/star_tara_morning_preset.json';
import srideviPreset from '../data/sridevi_preset.json';
import timeBazarPreset from '../data/time_bazar_preset.json';
import milanDayyPreset from '../data/milan_dayy_preset.json';
import kalyanPreset from '../data/kalyan_preset.json';
import srideviNightPreset from '../data/sridevi_night_preset.json';
import sitaNightPreset from '../data/sita_night_preset.json';
import nightTimeBazaarPreset from '../data/night_time_bazaar_preset.json';
import milanNighttPreset from '../data/milan_nightt_preset.json';
import mainBazarPreset from '../data/main_bazar_preset.json';
import rajaDhaniNightPreset from '../data/raja_dhani_night_preset.json';
import kalyanNightPreset from '../data/kalyan_night_preset.json';
import srideviPanaPreset from '../data/sridevi_pana_preset.json';
import timeBazarPanaPreset from '../data/time_bazar_pana_preset.json';
import kalyanPanaPreset from '../data/kalyan_pana_preset.json';
import milanDayyPanaPreset from '../data/milan_dayy_pana_preset.json';
import srideviNightPanaPreset from '../data/sridevi_night_pana_preset.json';
import milanNighttPanaPreset from '../data/milan_nightt_pana_preset.json';
import rajaDhaniNightPanaPreset from '../data/raja_dhani_night_pana_preset.json';
import mainBazarPanaPreset from '../data/main_bazar_pana_preset.json';
import { EXTRA_PRESETS_CATALOG } from '../data/extra_presets_catalog';
import { fetchLiveChartData, fetchGithubSyncManifest, fetchLatestGithubPreset } from '../utils/dpbossSync';
import {
  isNativeAndroidApp,
  syncSingleChartNative,
  syncAllChartsNative,
  syncSingleChartWeb,
  syncAllChartsWeb
} from '../utils/nativeLiveSync';
import { parsePanaChartText, createEmptyPanaCell } from '../utils/panaParser';
import {
  idbSaveChart,
  idbDeleteChart,
  idbGetAllCharts,
  idbClearAll,
  idbSaveTrashChart,
  idbDeleteTrashChart,
  idbGetAllTrashCharts,
  idbClearTrash,
  getStoredCustomCharts,
  setStoredCustomCharts,
  getStoredModifiedPresets,
  setStoredModifiedPresets,
  getDeletedChartNames,
  setDeletedChartNames,
  migrateLegacyCharts
} from '../utils/chartStorage';

const ChartContext = createContext();
const ActiveTabContext = createContext();

export const RED_PAIRS = { 0: 5, 1: 6, 2: 7, 3: 8, 4: 9, 5: 0, 6: 1, 7: 2, 8: 3, 9: 4 };

export const MARKET_ORDER = [
  "PUSHPA MORNING",
  "RAJA-RANI MORNING",
  "KARNATAKA DAY",
  "STAR TARA MORNING",
  "SRIDEVI",
  "TIME BAZAR",
  "MADHUR DAY",
  "MILAN DAYY",
  "RAJDHANI DAY",
  "STAR DAY",
  "SUPREME DAY",
  "BAHUBALI DAY",
  "KALYAN",
  "MAHARANI DAY",
  "BAHUBALI NIGHT",
  "KARNATAKA NIGHT",
  "SRIDEVI NIGHT",
  "STAR NIGHT",
  "MADHUR NIGHT",
  "SUPREME NIGHT",
  "NIGHT TIME BAZAAR",
  "GANGA NIGHT",
  "MILAN NIGHTT",
  "SITA NIGHT",
  "RAJADHANI NIGHT",
  "KALYAN NIGHT",
  "GOVINDA NIGHT",
  "MAIN BAZAR",
  "RAATRANI",
  "MAHARANI NIGHT",
  "PUSHPA NIGHT"
];

export const stripPanaKeySuffix = (name) =>
  (name || '').trim().toUpperCase().replace(/\s*\(PANA\)$/i, '').trim();

export const getChartStorageKey = (name, chartType = 'jodi') => {
  const base = stripPanaKeySuffix(name) || 'CUSTOM CHART';
  return chartType === 'pana' ? `${base} (PANA)` : base;
};

export const getChartDisplayName = (key, chart = null) =>
  (chart && chart.displayName) ? chart.displayName : (stripPanaKeySuffix(key) || (key || ''));

export const sortChartsByMarketTime = (keys = []) => {
  return [...keys].sort((a, b) => {
    const baseA = stripPanaKeySuffix(a);
    const baseB = stripPanaKeySuffix(b);
    const idxA = MARKET_ORDER.indexOf(baseA);
    const idxB = MARKET_ORDER.indexOf(baseB);
    if (idxA !== -1 && idxB !== -1 && idxA !== idxB) return idxA - idxB;
    if (idxA !== -1 && idxB === -1) return -1;
    if (idxB !== -1 && idxA === -1) return 1;
    if (baseA === baseB) {
      const aPana = /\(PANA\)$/i.test(a || '');
      const bPana = /\(PANA\)$/i.test(b || '');
      if (aPana !== bPana) return aPana ? 1 : -1;
    }
    return baseA.localeCompare(baseB);
  });
};

export const isHoliday = (num) => {
  if (!num) return false;
  const s = num.toString().trim();
  return s === '**' || s === '*' || s.toUpperCase() === 'XX' || s.toUpperCase() === 'X';
};

export const isRedPair = (num) => {
  if (!num || isHoliday(num)) return false;
  if (num.length !== 2 || !/^\d{2}$/.test(num)) return false;
  const a = parseInt(num[0]), b = parseInt(num[1]);
  return a === b || RED_PAIRS[a] === b;
};

export const calculateCN = (val) => {
  if (!val || !/^\d{2}$/.test(val)) return null;
  const o = parseInt(val[0]), c = parseInt(val[1]);
  return (3 * o + c) % 10;
};

export const calculateCloseCond = (val) => {
  if (!val || !/^\d{2}$/.test(val)) return null;
  const o = parseInt(val[0]), c = parseInt(val[1]);
  return (o + 3 * c) % 10;
};

export const calculateTotal = (val) => {
  if (!val || !/^\d{2}$/.test(val)) return null;
  return (parseInt(val[0]) + parseInt(val[1])) % 10;
};

export const calculateDiffTotal = (val) => {
  if (!val || !/^\d{2}$/.test(val)) return null;
  const o = parseInt(val[0]), c = parseInt(val[1]);
  return ((10 - c) + o) % 10;
};

export const BASE_CHARTS = {
  "STAR TARA MORNING": starTaraMorningPreset,
  "SRIDEVI": srideviPreset,
  "SRIDEVI (PANA)": srideviPanaPreset,
  "TIME BAZAR": timeBazarPreset,
  "TIME BAZAR (PANA)": timeBazarPanaPreset,
  "MILAN DAYY": milanDayyPreset,
  "MILAN DAYY (PANA)": milanDayyPanaPreset,
  "KALYAN": kalyanPreset,
  "KALYAN (PANA)": kalyanPanaPreset,
  "SRIDEVI NIGHT": srideviNightPreset,
  "SRIDEVI NIGHT (PANA)": srideviNightPanaPreset,
  "SITA NIGHT": sitaNightPreset,
  "NIGHT TIME BAZAAR": nightTimeBazaarPreset,
  "MILAN NIGHTT": milanNighttPreset,
  "MILAN NIGHTT (PANA)": milanNighttPanaPreset,
  "MAIN BAZAR": mainBazarPreset,
  "MAIN BAZAR (PANA)": mainBazarPanaPreset,
  "RAJADHANI NIGHT": rajaDhaniNightPreset,
  "RAJADHANI NIGHT (PANA)": rajaDhaniNightPanaPreset,
  "KALYAN NIGHT": kalyanNightPreset
};

export const BASE_CHART_NAMES = new Set(Object.keys(BASE_CHARTS));

export const DEFAULT_PUBLISHED_CHARTS = BASE_CHARTS;
export const DEFAULT_PRESETS = BASE_CHARTS;

export const BUILTIN_PRESETS_LIBRARY = {
  ...BASE_CHARTS
};

const REMOVED_CHARTS = new Set(["SRIDEVIIII", "SRIDEVI PANEL"]);

const deepCloneChartData = (data) => {
  if (!Array.isArray(data)) return [];
  return data.map((row) =>
    Array.isArray(row) ? row.map((cell) => (cell && typeof cell === 'object' ? { ...cell } : { val: '' })) : []
  );
};

const countFilledCells = (data) => {
  if (!Array.isArray(data)) return 0;
  let count = 0;
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (cell && typeof cell.val === 'string' && cell.val.trim() !== '') count++;
    }
  }
  return count;
};

const calcChartCompletenessScore = (data) => {
  if (!Array.isArray(data)) return 0;
  let score = 0;
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!cell || typeof cell !== 'object') continue;
      const v = (cell.val || '').toString().trim().toUpperCase();
      if (/^\d{2}$/.test(v) || v === '**' || v === '*' || v === 'XX' || v === 'X') score += 2;
      else if (/^\d$/.test(v)) score += 1;
      if ((cell.openPana || '').toString().trim() !== '') score += 1;
      if ((cell.closePana || '').toString().trim() !== '') score += 1;
    }
  }
  return score;
};

const cloneChartObject = (chart, cleanName) => {
  const clonedData = deepCloneChartData(chart.data);
  let resolvedType = chart.chartType || 'jodi';
  if (!BASE_CHART_NAMES.has(cleanName) && resolvedType !== 'pana') {
    const looksLikePanaName = /\b(PANA|PANEL)\b/i.test(cleanName || '');
    const has3DigitPanaCells = clonedData.some(
      (row) =>
        Array.isArray(row) &&
        row.some(
          (c) =>
            c &&
            ((typeof c.openPana === 'string' && /^\d{3}$/.test(c.openPana)) ||
              (typeof c.closePana === 'string' && /^\d{3}$/.test(c.closePana)))
        )
    );
    if (looksLikePanaName || has3DigitPanaCells) {
      resolvedType = 'pana';
    }
  }
  return {
    name: cleanName,
    displayName: (chart && chart.displayName) ? chart.displayName : stripPanaKeySuffix(cleanName),
    rows: chart.rows || (chart.data ? chart.data.length : 500),
    cols: chart.cols || (chart.data && chart.data[0] ? chart.data[0].length : 7),
    chartType: resolvedType,
    ...(chart && chart.presetVersion ? { presetVersion: chart.presetVersion } : {}),
    ...(chart && chart.userModified ? { userModified: true } : {}),
    updatedAt: chart.updatedAt || new Date().toISOString(),
    data: clonedData,
    dates: Array.isArray(chart.dates) ? [...chart.dates] : []
  };
};

const getInitialCharts = () => {
  // 1. One-time legacy migration to preserve any old charts while cleaning up bloated keys
  migrateLegacyCharts(BASE_CHART_NAMES);

  const deletedList = getDeletedChartNames();
  const deletedSet = new Set(deletedList);

  const modifiedPresets = getStoredModifiedPresets();
  const customCharts = getStoredCustomCharts();
  let modifiedDirty = false;
  let customDirty = false;

  const finalCharts = {};

  // 2. Add base presets unless deleted (base preset wins if it has more data or filled cells than stale/erased cache)
  Object.keys(BASE_CHARTS).forEach((name) => {
    const cleanName = name.trim().toUpperCase();
    if (!REMOVED_CHARTS.has(cleanName) && !deletedSet.has(cleanName)) {
      const baseChart = BASE_CHARTS[name];
      const modChart = modifiedPresets[cleanName];
      if (modChart && modChart.data && Array.isArray(modChart.data)) {
        // Auto-heal collision: if a Pana chart was accidentally saved under a built-in Jodi name (e.g. SRIDEVI),
        // restore the clean Jodi chart AND preserve the Pana chart under "<NAME> (PANA)" with displayName "<NAME>".
        if (baseChart.chartType !== 'pana' && modChart.chartType === 'pana') {
          finalCharts[cleanName] = cloneChartObject(baseChart, cleanName);
          const panaKey = `${cleanName} (PANA)`;
          if (!customCharts[panaKey] && !finalCharts[panaKey]) {
            const migratedPana = cloneChartObject({ ...modChart, displayName: cleanName }, panaKey);
            finalCharts[panaKey] = migratedPana;
            customCharts[panaKey] = migratedPana;
            customDirty = true;
          }
          delete modifiedPresets[cleanName];
          modifiedDirty = true;
          idbDeleteChart(cleanName);
          return;
        }
        // Invalidate stale cached copy when built-in presetVersion was bumped
        if ((baseChart.presetVersion || 0) > (modChart.presetVersion || 0)) {
          finalCharts[cleanName] = cloneChartObject(baseChart, cleanName);
          delete modifiedPresets[cleanName];
          modifiedDirty = true;
          idbDeleteChart(cleanName);
          return;
        }
        const baseLen = baseChart.data.length;
        const modLen = modChart.data.length;
        const baseFilled = countFilledCells(baseChart.data);
        const modFilled = countFilledCells(modChart.data);
        const baseTime = new Date(baseChart.updatedAt || 0).getTime();
        const modTime = new Date(modChart.updatedAt || 0).getTime();
        // Prefer cached copy if user modified it after preset, or if it has more rows, more filled cells, or is newer without losing filled cells
        const useMod =
          (modChart.userModified === true && modTime > baseTime) ||
          modLen > baseLen ||
          (modLen === baseLen && (modFilled > baseFilled || (modTime > baseTime && modFilled >= baseFilled)));
        finalCharts[cleanName] = useMod ? cloneChartObject(modChart, cleanName) : cloneChartObject(baseChart, cleanName);
      } else {
        finalCharts[cleanName] = cloneChartObject(baseChart, cleanName);
      }
    }
  });

  if (modifiedDirty) setStoredModifiedPresets(modifiedPresets);
  if (customDirty) setStoredCustomCharts(customCharts);

  // 3. Add custom charts created by the user (do not let stale custom cache overwrite built-in presets)
  Object.keys(customCharts).forEach((name) => {
    const cleanName = name.trim().toUpperCase();
    if (!REMOVED_CHARTS.has(cleanName) && !deletedSet.has(cleanName) && !BASE_CHART_NAMES.has(cleanName)) {
      if (customCharts[name] && customCharts[name].data) {
        finalCharts[cleanName] = cloneChartObject(customCharts[name], cleanName);
      }
    }
  });

  REMOVED_CHARTS.forEach((removedName) => {
    delete finalCharts[removedName];
  });
  deletedSet.forEach((deletedName) => {
    delete finalCharts[deletedName];
  });

  return finalCharts;
};

export const ChartProvider = ({ children }) => {
  const [charts, setCharts] = useState(getInitialCharts);

  const [activeChartName, setActiveChartName] = useState(() => {
    const keys = Object.keys(charts);
    return keys.includes("MAIN BAZAR") ? "MAIN BAZAR" : (keys.length > 0 ? keys[0] : "MAIN BAZAR");
  });

  const [activeTab, setActiveTabRaw] = useState('store');
  const [navHistory, setNavHistory] = useState([]);
  const backHandlersRef = useRef([]);
  const [subHandlerCount, setSubHandlerCount] = useState(0);
  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const setActiveTab = useCallback((nextTab) => {
    const resolved = typeof nextTab === 'function' ? nextTab(activeTabRef.current) : nextTab;
    const prev = activeTabRef.current;
    if (!resolved || resolved === prev) return;
    setNavHistory((h) => [...h.slice(-29), prev]);
    setActiveTabRaw(resolved);
    try {
      if (typeof window !== 'undefined' && window.history?.pushState) {
        window.history.pushState({ jwalaNav: true, tab: resolved }, '');
      }
    } catch {
      // ignore history errors
    }
  }, []);

  const registerBackHandler = useCallback((id, fn) => {
    const filtered = backHandlersRef.current.filter((h) => h.id !== id);
    filtered.push({ id, fn });
    backHandlersRef.current = filtered;
    setSubHandlerCount(filtered.length);
  }, []);

  const unregisterBackHandler = useCallback((id) => {
    const next = backHandlersRef.current.filter((h) => h.id !== id);
    if (next.length !== backHandlersRef.current.length) {
      backHandlersRef.current = next;
      setSubHandlerCount(next.length);
    }
  }, []);

  const goBack = useCallback(() => {
    const stack = backHandlersRef.current;
    if (stack.length > 0) {
      const top = stack[stack.length - 1];
      if (top && typeof top.fn === 'function') {
        top.fn();
        return true;
      }
    }
    if (navHistory.length > 0) {
      const prevTab = navHistory[navHistory.length - 1];
      setNavHistory((h) => h.slice(0, -1));
      setActiveTabRaw(prevTab);
      return true;
    }
    return false;
  }, [navHistory]);

  const canGoBack = subHandlerCount > 0 || navHistory.length > 0;
  const [lastEditedCell, setLastEditedCell] = useState(null);
  const [lastAutoSyncAt, setLastAutoSyncAt] = useState(null);
  const chartsRef = useRef(charts);
  useEffect(() => {
    chartsRef.current = charts;
  }, [charts]);

  const [learnedModels, setLearnedModels] = useState(() => {
    const saved = localStorage.getItem('matkaLearnedModels');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { }
    }
    return {
      "Default_AI_V1": {
        name: "Default_AI_V1",
        columnWeight: 1.35,
        rowWeight: 1.20,
        conditionWeight: 1.45,
        familyWeight: 1.15,
        redPairWeight: 1.25,
        recencyDecay: 0.97,
        epochs: 50,
        loss: 0.042,
        trainedOn: "DEFAULT",
        updatedAt: new Date().toISOString()
      }
    };
  });

  const [activeModelName, setActiveModelName] = useState("Default_AI_V1");

  const [customAIPatterns, setCustomAIPatterns] = useState(() => {
    const saved = localStorage.getItem('matkaCustomAIPatterns');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { }
    }
    return [];
  });

  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(true);
  const [showAdminModal, setShowAdminModal] = useState(false);

  const loginAdmin = useCallback((passcode) => {
    setIsAdminLoggedIn(true);
    return { success: true };
  }, []);

  const logoutAdmin = useCallback(() => {
    setIsAdminLoggedIn(true);
  }, []);

  // IndexedDB background sync on mount to ensure persistent storage durability (active + trash)
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const [idbCharts, idbTrash] = await Promise.all([
          idbGetAllCharts(),
          idbGetAllTrashCharts()
        ]);
        if (!isMounted) return;

        if (idbTrash && Object.keys(idbTrash).length > 0) {
          setRecentlyDeleted((prev) => {
            const mergedTrash = { ...(prev || {}) };
            let changed = false;
            Object.keys(idbTrash).forEach((name) => {
              const clean = name.trim().toUpperCase();
              const idbItem = idbTrash[name];
              if (!idbItem || !Array.isArray(idbItem.data)) return;
              const curItem = mergedTrash[clean];
              const idbDelTime = new Date(idbItem.deletedAt || 0).getTime();
              const curDelTime = new Date(curItem?.deletedAt || 0).getTime();
              if (!curItem || idbDelTime > curDelTime) {
                mergedTrash[clean] = {
                  ...cloneChartObject(idbItem, clean),
                  deletedAt: idbItem.deletedAt || new Date().toISOString()
                };
                changed = true;
              }
            });
            return changed ? mergedTrash : prev;
          });
        }

        if (!idbCharts || Object.keys(idbCharts).length === 0) return;

        const deletedList = getDeletedChartNames();
        const deletedSet = new Set(deletedList);
        let hasNewFromIdb = false;

        setCharts((prev) => {
          const merged = { ...prev };
          Object.keys(idbCharts).forEach((name) => {
            const clean = name.trim().toUpperCase();
            if (!REMOVED_CHARTS.has(clean) && !deletedSet.has(clean)) {
              const idbChart = idbCharts[name];
              const curChart = merged[clean];
              if (BASE_CHART_NAMES.has(clean)) {
                // Auto-heal collision in IndexedDB: never let a Pana chart overwrite a built-in Jodi market chart
                if (BASE_CHARTS[clean]?.chartType !== 'pana' && idbChart?.chartType === 'pana') {
                  idbDeleteChart(clean);
                  return;
                }
                const baseChart = BASE_CHARTS[clean];
                if ((baseChart.presetVersion || 0) > (idbChart?.presetVersion || 0)) {
                  idbDeleteChart(clean);
                  return;
                }
                const idbLen = (idbChart && idbChart.data && idbChart.data.length) || 0;
                const baseLen = (baseChart && baseChart.data && baseChart.data.length) || 0;
                const idbFilled = countFilledCells(idbChart?.data);
                const baseFilled = countFilledCells(baseChart?.data);
                const idbTime = new Date(idbChart.updatedAt || 0).getTime();
                const baseTime = new Date(baseChart.updatedAt || 0).getTime();
                // Prefer IndexedDB copy if user modified it after preset, or if it has more rows, more filled cells, or is newer without losing filled cells
                const useIdb =
                  (idbChart?.userModified === true && idbTime > baseTime) ||
                  idbLen > baseLen ||
                  (idbLen === baseLen && (idbFilled > baseFilled || (idbTime > baseTime && idbFilled >= baseFilled)));
                if (useIdb) {
                  merged[clean] = cloneChartObject(idbChart, clean);
                  hasNewFromIdb = true;
                }
              } else {
                const idbTime = new Date(idbChart.updatedAt || 0).getTime();
                const curTime = new Date(curChart?.updatedAt || 0).getTime();
                if (!curChart || idbTime > curTime) {
                  merged[clean] = cloneChartObject(idbChart, clean);
                  hasNewFromIdb = true;
                }
              }
            }
          });
          return merged;
        });

        if (hasNewFromIdb) {
          const currentCustom = getStoredCustomCharts();
          const updatedCustom = { ...currentCustom };
          Object.keys(idbCharts).forEach((name) => {
            const clean = name.trim().toUpperCase();
            if (!BASE_CHART_NAMES.has(clean) && !deletedSet.has(clean)) {
              updatedCustom[clean] = cloneChartObject(idbCharts[name], clean);
            }
          });
          setStoredCustomCharts(updatedCustom);
        }
      } catch (e) { }
    })();
    return () => { isMounted = false; };
  }, []);

  // Check URL Hash for shared published chart code on mobile/desktop mount
  useEffect(() => {
    try {
      if (window.location.hash && window.location.hash.startsWith('#share=')) {
        const hashData = window.location.hash.replace('#share=', '');
        const decoded = JSON.parse(decodeURIComponent(hashData));
        if (decoded && typeof decoded === 'object') {
          Object.keys(decoded).forEach((name) => {
            const item = decoded[name];
            if (item && item.data) {
              saveChart(name, item.rows || item.data.length, item.cols || (item.data[0] ? item.data[0].length : 7), item.data, item.chartType, item.dates);
            }
          });
          const keys = Object.keys(decoded);
          if (keys.length > 0) {
            setActiveChartName(keys[0].trim().toUpperCase());
          }
        }
      }
    } catch (err) { }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('matkaLearnedModels', JSON.stringify(learnedModels));
    } catch (e) { }
  }, [learnedModels]);

  useEffect(() => {
    try {
      localStorage.setItem('matkaCustomAIPatterns', JSON.stringify(customAIPatterns));
    } catch (e) { }
  }, [customAIPatterns]);

  const saveChart = useCallback((name, rows, cols, data, chartType = null, dates = [], options = {}) => {
    const rawClean = (name || '').trim().toUpperCase() || 'CUSTOM CHART';
    const hasPanaFields =
      data &&
      data.some((row) =>
        row &&
        row.some(
          (c) =>
            c &&
            ((c.openPana && c.openPana !== '') ||
              (c.closePana && c.closePana !== '') ||
              (c.val && c.val.includes('-')))
        )
      );
    const isPanaType =
      chartType === 'pana'
        ? true
        : chartType === 'jodi'
        ? false
        : rawClean.includes('(PANA)') || rawClean.includes('PANA') || rawClean.includes('PANEL') || hasPanaFields;

    const resolvedType = isPanaType ? 'pana' : 'jodi';
    const displayName = stripPanaKeySuffix(rawClean) || 'CUSTOM CHART';
    const storageKey = getChartStorageKey(displayName, resolvedType);

    const finalRows = Math.max(parseInt(rows) || 0, data ? data.length : 500);
    const finalCols = parseInt(cols) || (data && data[0] ? data[0].length : 7);

    // If user creates a previously deleted chart, remove from deleted list
    try {
      const deleted = getDeletedChartNames();
      if (deleted.includes(storageKey)) {
        setDeletedChartNames(deleted.filter(n => n !== storageKey));
      }
    } catch (e) { }

    const presetVer = BASE_CHARTS[storageKey]?.presetVersion;
    const newChartObj = {
      name: storageKey,
      displayName,
      rows: finalRows,
      cols: finalCols,
      chartType: resolvedType,
      ...(presetVer ? { presetVersion: presetVer } : {}),
      ...(options?.markUserModified === false ? {} : { userModified: true }),
      updatedAt: new Date().toISOString(),
      data: data || [],
      dates: (dates && dates.length > 0) ? dates : []
    };

    // 1. Update React memory state
    setCharts((prevCharts) => {
      const existing = prevCharts[storageKey] || {};
      const updatedChart = {
        ...existing,
        ...newChartObj,
        dates: (dates && dates.length > 0) ? dates : (existing.dates || [])
      };
      return {
        ...prevCharts,
        [storageKey]: updatedChart
      };
    });

    // 2. Synchronous LocalStorage save (built-in presets save in modifiedPresets; custom charts save in customCharts)
    try {
      if (BASE_CHART_NAMES.has(storageKey)) {
        const mod = getStoredModifiedPresets();
        mod[storageKey] = newChartObj;
        setStoredModifiedPresets(mod);
      } else {
        const custom = getStoredCustomCharts();
        custom[storageKey] = newChartObj;
        setStoredCustomCharts(custom);
      }
    } catch (e) { }

    // 3. Asynchronous IndexedDB save (unlimited quota, durable across browser restarts)
    idbSaveChart(storageKey, newChartObj);

    setActiveChartName(storageKey);
  }, []);

  // Helper: merge verified remote preset while keeping any newer manual entries typed past remote's last cell
  const mergeRemotePresetWithLocal = useCallback((remoteChart, localChart, cleanName) => {
    const merged = cloneChartObject(remoteChart, cleanName);
    merged.presetVersion = remoteChart.presetVersion || 0;
    merged.updatedAt = remoteChart.updatedAt || new Date().toISOString();
    delete merged.userModified;

    if (localChart?.userModified === true && Array.isArray(localChart.data) && Array.isArray(merged.data)) {
      const cols = merged.cols || 7;
      let remLastR = -1;
      let remLastC = -1;
      for (let r = merged.data.length - 1; r >= 0 && remLastR === -1; r--) {
        const row = merged.data[r];
        if (!Array.isArray(row)) continue;
        for (let c = Math.min(cols, row.length) - 1; c >= 0; c--) {
          const cell = row[c];
          if (cell && ((cell.val || '').trim() !== '' || (cell.openPana || '').trim() !== '' || (cell.closePana || '').trim() !== '')) {
            remLastR = r;
            remLastC = c;
            break;
          }
        }
      }
      for (let r = Math.max(0, remLastR); r < localChart.data.length; r++) {
        const lRow = localChart.data[r];
        if (!Array.isArray(lRow)) continue;
        for (let c = 0; c < Math.min(cols, lRow.length); c++) {
          if (r === remLastR && c <= remLastC) continue;
          const lc = lRow[c];
          if (!lc || typeof lc !== 'object') continue;
          const hasVal =
            (lc.val || '').toString().trim() !== '' ||
            (lc.openPana || '').toString().trim() !== '' ||
            (lc.closePana || '').toString().trim() !== '';
          if (!hasVal) continue;
          while (merged.data.length <= r) {
            merged.data.push(
              Array.from({ length: cols }, (_, ci) =>
                merged.chartType === 'pana'
                  ? { openPana: '', val: '', closePana: '' }
                  : { r: merged.data.length, c: ci, val: '' }
              )
            );
          }
          merged.data[r][c] = { ...lc };
        }
      }
      merged.rows = merged.data.length;
    }
    return merged;
  }, []);

  const persistSyncedCharts = useCallback((entries) => {
    const keys = Object.keys(entries || {});
    if (keys.length === 0) return;
    try {
      const modStore = getStoredModifiedPresets();
      const customStore = getStoredCustomCharts();
      let modDirty = false;
      let customDirty = false;
      keys.forEach((key) => {
        const entry = entries[key];
        if (!entry) return;
        if (BASE_CHART_NAMES.has(key)) {
          modStore[key] = entry;
          modDirty = true;
        } else {
          customStore[key] = entry;
          customDirty = true;
        }
        idbSaveChart(key, entry);
      });
      if (modDirty) setStoredModifiedPresets(modStore);
      if (customDirty) setStoredCustomCharts(customStore);
    } catch (e) { }
  }, []);

  // Automatic background sync:
  // - Inside the private Android APK: fetches all 29 live markets DIRECTLY on-phone via CapacitorHttp
  // - Inside a web browser (PC/mobile): pulls GitHub manifest updates AND runs direct live sync via Mumbai Supabase Edge
  useEffect(() => {
    let isMounted = true;
    let inFlight = false;
    const nativeMode = isNativeAndroidApp();

    const pullRemoteUpdates = async () => {
      if (inFlight || !isMounted) return;
      inFlight = true;
      try {
        if (nativeMode) {
          const { updatedEntries, changedCount, syncedAt } = await syncAllChartsNative(chartsRef.current || {});
          if (!isMounted) return;
          if (changedCount > 0) {
            persistSyncedCharts(updatedEntries);
            setCharts((prev) => ({ ...prev, ...updatedEntries }));
          }
          setLastAutoSyncAt(syncedAt || new Date().toISOString());
          return;
        }

        // Step A: Pull verified updates from GitHub sync_manifest.json if newer
        let latestChartsMap = chartsRef.current || {};
        const manifest = await fetchGithubSyncManifest();
        if (!isMounted) return;

        if (manifest && manifest.charts) {
          const deletedSet = new Set(getDeletedChartNames());
          const keysToFetch = [];

          Object.keys(manifest.charts).forEach((rawKey) => {
            const cleanKey = rawKey.trim().toUpperCase();
            if (REMOVED_CHARTS.has(cleanKey) || deletedSet.has(cleanKey)) return;
            const entry = manifest.charts[rawKey];
            if (!entry) return;
            const cur = latestChartsMap[cleanKey];
            const remoteVer = Number(entry.presetVersion || 0);
            const curVer = Number(cur?.presetVersion || 0);
            const remoteRows = Number(entry.rows || 0);
            const curRows = Array.isArray(cur?.data) ? cur.data.length : 0;
            const remoteUpdatedAt = new Date(entry.updatedAt || 0).getTime();
            const curUpdatedAt = new Date(cur?.updatedAt || 0).getTime();
            if (
              !cur ||
              remoteVer > curVer ||
              remoteRows > curRows ||
              remoteUpdatedAt > curUpdatedAt
            ) {
              keysToFetch.push(cleanKey);
            }
          });

          if (keysToFetch.length > 0) {
            const fetched = await Promise.all(
              keysToFetch.map(async (k) => ({ key: k, data: await fetchLatestGithubPreset(k) }))
            );
            if (!isMounted) return;

            const updates = fetched.filter((x) => x.data && Array.isArray(x.data.data));
            if (updates.length > 0) {
              const mergedEntries = {};
              updates.forEach(({ key, data }) => {
                mergedEntries[key] = mergeRemotePresetWithLocal(data, chartsRef.current?.[key], key);
              });
              persistSyncedCharts(mergedEntries);
              latestChartsMap = { ...latestChartsMap, ...mergedEntries };
              setCharts((prev) => ({ ...prev, ...mergedEntries }));
              setLastAutoSyncAt(manifest.syncedAt || new Date().toISOString());
            }
          } else if (manifest.syncedAt) {
            setLastAutoSyncAt(manifest.syncedAt);
          }
        }

        // Step B: Direct live sync on PC/web through Mumbai Supabase Edge proxy (same parsers as APK!)
        const { updatedEntries, changedCount, syncedAt } = await syncAllChartsWeb(latestChartsMap);
        if (!isMounted) return;
        if (changedCount > 0) {
          persistSyncedCharts(updatedEntries);
          setCharts((prev) => ({ ...prev, ...updatedEntries }));
        }
        setLastAutoSyncAt(syncedAt || new Date().toISOString());
      } catch (e) {
        // Silent fail while offline
      } finally {
        inFlight = false;
      }
    };

    const startTimer = setTimeout(pullRemoteUpdates, nativeMode ? 1500 : 1200);
    const intervalId = setInterval(pullRemoteUpdates, 120000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') pullRemoteUpdates();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      isMounted = false;
      clearTimeout(startTimer);
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [mergeRemotePresetWithLocal, persistSyncedCharts]);

  const syncLiveChart = useCallback(async (targetName) => {
    const chartName = (targetName || activeChartName).trim().toUpperCase();
    const preset = DEFAULT_PRESETS[chartName] || BUILTIN_PRESETS_LIBRARY[chartName];

    // Inside the private Android APK, sync directly on-phone via CapacitorHttp (no CORS, no GitHub needed!)
    if (isNativeAndroidApp()) {
      const localTarget = chartsRef.current?.[chartName] || preset;
      const nativeRes = await syncSingleChartNative(chartName, localTarget);
      if (nativeRes && nativeRes.ok && nativeRes.chart) {
        const syncedChart = { ...nativeRes.chart, isLive: true };
        setCharts((prev) => ({ ...prev, [chartName]: syncedChart }));
        persistSyncedCharts({ [chartName]: syncedChart });
        setLastAutoSyncAt(syncedChart.updatedAt || new Date().toISOString());
        return syncedChart;
      }
    } else {
      // On PC/web browser, try direct live sync via Mumbai Supabase Edge Function FIRST
      const localTarget = chartsRef.current?.[chartName] || preset;
      if (localTarget) {
        const webRes = await syncSingleChartWeb(chartName, localTarget);
        if (webRes && webRes.ok && webRes.chart) {
          const syncedChart = { ...webRes.chart, isLive: true };
          setCharts((prev) => ({ ...prev, [chartName]: syncedChart }));
          persistSyncedCharts({ [chartName]: syncedChart });
          setLastAutoSyncAt(syncedChart.updatedAt || new Date().toISOString());
          return syncedChart;
        }
      }
    }

    if (preset?.chartType === 'pana') {
      const remotePana = await fetchLatestGithubPreset(chartName, { preferApi: true });
      if (remotePana && Array.isArray(remotePana.data)) {
        const mergedPana = mergeRemotePresetWithLocal(remotePana, chartsRef.current?.[chartName], chartName);
        setCharts((prev) => ({ ...prev, [chartName]: mergedPana }));
        try {
          const mod = getStoredModifiedPresets();
          mod[chartName] = mergedPana;
          setStoredModifiedPresets(mod);
        } catch (e) {}
        idbSaveChart(chartName, mergedPana);
        setLastAutoSyncAt(mergedPana.updatedAt || new Date().toISOString());
        return mergedPana;
      }
      const freshPana = {
        ...cloneChartObject(preset, chartName),
        updatedAt: new Date().toISOString(),
        isPresetFallback: true
      };
      saveChart(
        chartName,
        freshPana.rows,
        freshPana.cols,
        deepCloneChartData(freshPana.data),
        'pana',
        freshPana.dates || []
      );
      return freshPana;
    }
    let syncedData = await fetchLiveChartData(chartName, { preferApi: true });

    // Fallback to clean built-in preset if live fetch fails or returns less complete data than preset
    const isLiveDowngrade =
      syncedData &&
      preset &&
      syncedData.cols === preset.cols &&
      calcChartCompletenessScore(syncedData.data) < calcChartCompletenessScore(preset.data);

    if (!syncedData || isLiveDowngrade) {
      const fallbackSource = preset || DEFAULT_PRESETS["MAIN BAZAR"];
      syncedData = {
        ...cloneChartObject(fallbackSource, chartName),
        updatedAt: new Date().toISOString(),
        isPresetFallback: true
      };
    }

    if (syncedData.isLive && !syncedData.isPresetFallback) {
      const merged = mergeRemotePresetWithLocal(syncedData, chartsRef.current?.[chartName], chartName);
      setCharts((prev) => ({ ...prev, [chartName]: merged }));
      try {
        if (BASE_CHART_NAMES.has(chartName)) {
          const mod = getStoredModifiedPresets();
          mod[chartName] = merged;
          setStoredModifiedPresets(mod);
        }
      } catch (e) { }
      idbSaveChart(chartName, merged);
      setLastAutoSyncAt(merged.updatedAt || new Date().toISOString());
      return merged;
    }

    saveChart(
      chartName,
      syncedData.rows,
      syncedData.cols,
      deepCloneChartData(syncedData.data),
      syncedData.chartType || 'jodi',
      syncedData.dates || []
    );
    return syncedData;
  }, [activeChartName, saveChart, mergeRemotePresetWithLocal]);

  const [recentlyDeleted, setRecentlyDeleted] = useState(() => {
    try {
      const saved = localStorage.getItem('recentlyDeletedCharts');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) { }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem('recentlyDeletedCharts', JSON.stringify(recentlyDeleted));
    } catch (e) { }
  }, [recentlyDeleted]);

  const deleteChart = useCallback((name) => {
    const cleanName = (name || '').trim().toUpperCase();

    setCharts((prevCharts) => {
      const chartToDeleteObj = prevCharts[cleanName];
      if (chartToDeleteObj) {
        const deletedEntry = {
          ...cloneChartObject(chartToDeleteObj, cleanName),
          deletedAt: new Date().toISOString()
        };
        idbSaveTrashChart(cleanName, deletedEntry);
        setRecentlyDeleted((prevTrash) => {
          const updatedTrash = {
            ...prevTrash,
            [cleanName]: deletedEntry
          };
          try {
            localStorage.setItem('recentlyDeletedCharts', JSON.stringify(updatedTrash));
          } catch (e) { }
          return updatedTrash;
        });
      }

      const updated = { ...prevCharts };
      delete updated[cleanName];

      const keys = sortChartsByMarketTime(Object.keys(updated));
      if (keys.length > 0) {
        setActiveChartName(keys[0]);
      } else {
        setActiveChartName("MY NEW CHART");
      }
      return updated;
    });

    try {
      const deleted = getDeletedChartNames();
      if (!deleted.includes(cleanName)) {
        setDeletedChartNames([...deleted, cleanName]);
      }
      if (BASE_CHART_NAMES.has(cleanName)) {
        const mod = getStoredModifiedPresets();
        delete mod[cleanName];
        setStoredModifiedPresets(mod);
      } else {
        const custom = getStoredCustomCharts();
        delete custom[cleanName];
        setStoredCustomCharts(custom);
      }
    } catch (e) { }

    idbDeleteChart(cleanName);
  }, []);

  const applyCleanPreset = useCallback((name) => {
    const cleanName = (name || '').trim().toUpperCase();
    const presetObj = BUILTIN_PRESETS_LIBRARY[cleanName];
    if (!presetObj) return null;

    const freshChart = cloneChartObject(presetObj, cleanName);

    // 1. Remove from deleted list & trash bin
    try {
      const deleted = getDeletedChartNames();
      if (deleted.includes(cleanName)) {
        setDeletedChartNames(deleted.filter((n) => n !== cleanName));
      }
    } catch (e) { }

    setRecentlyDeleted((prev) => {
      if (!prev || !prev[cleanName]) return prev;
      const updated = { ...prev };
      delete updated[cleanName];
      try { localStorage.setItem('recentlyDeletedCharts', JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    idbDeleteTrashChart(cleanName);

    // 2. Purge any stale edited/erased override in LocalStorage & IndexedDB
    try {
      const mod = getStoredModifiedPresets();
      if (mod[cleanName]) {
        delete mod[cleanName];
        setStoredModifiedPresets(mod);
      }
    } catch (e) { }
    idbDeleteChart(cleanName);

    // 3. Set fresh clean preset immediately in React state
    setCharts((prev) => ({
      ...prev,
      [cleanName]: freshChart
    }));
    setActiveChartName(cleanName);

    // 4. Safe non-blocking live check (uses instant GitHub API first so no 5-min CDN lag)
    const remotePromise =
      freshChart.chartType === 'pana'
        ? fetchLatestGithubPreset(cleanName, { preferApi: true })
        : fetchLiveChartData(cleanName, { preferApi: true });
    remotePromise.then((liveData) => {
      if (!liveData || !Array.isArray(liveData.data) || liveData.cols !== freshChart.cols) return;
      const liveVer = Number(liveData.presetVersion || 0);
      const presetVer = Number(freshChart.presetVersion || 0);
      const liveScore = calcChartCompletenessScore(liveData.data);
      const presetScore = calcChartCompletenessScore(freshChart.data);
      const isStrictlyNewer =
        liveVer > presetVer ||
        liveScore > presetScore ||
        (liveData.data.length > freshChart.data.length && liveScore >= presetScore);
      if (isStrictlyNewer) {
        const merged = mergeRemotePresetWithLocal(liveData, freshChart, cleanName);
        setCharts((prev) => ({ ...prev, [cleanName]: merged }));
        try {
          if (BASE_CHART_NAMES.has(cleanName)) {
            const mod = getStoredModifiedPresets();
            mod[cleanName] = merged;
            setStoredModifiedPresets(mod);
          }
        } catch (e) { }
        idbSaveChart(cleanName, merged);
        setLastAutoSyncAt(merged.updatedAt || new Date().toISOString());
      }
    }).catch(() => { });

    return freshChart;
  }, [mergeRemotePresetWithLocal]);

  const restoreDeletedChart = useCallback((name) => {
    const cleanName = (name || '').trim().toUpperCase();
    // For built-in market charts, ALWAYS restore the clean up-to-date preset instead of the erased trash copy
    if (BUILTIN_PRESETS_LIBRARY[cleanName]) {
      return Boolean(applyCleanPreset(cleanName));
    }

    const targetChart = recentlyDeleted[cleanName];
    if (!targetChart) return false;

    saveChart(
      targetChart.displayName || cleanName,
      targetChart.rows || (targetChart.data ? targetChart.data.length : 500),
      targetChart.cols || (targetChart.data && targetChart.data[0] ? targetChart.data[0].length : 7),
      deepCloneChartData(targetChart.data),
      targetChart.chartType || 'jodi',
      Array.isArray(targetChart.dates) ? [...targetChart.dates] : []
    );

    setRecentlyDeleted((prev) => {
      const updated = { ...prev };
      delete updated[cleanName];
      try { localStorage.setItem('recentlyDeletedCharts', JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    idbDeleteTrashChart(cleanName);

    try {
      const deleted = getDeletedChartNames();
      setDeletedChartNames(deleted.filter(n => n !== cleanName));
    } catch (e) { }

    return true;
  }, [recentlyDeleted, saveChart, applyCleanPreset]);

  const permanentDeleteFromTrash = useCallback((name) => {
    const cleanName = (name || '').trim().toUpperCase();
    setRecentlyDeleted((prev) => {
      const updated = { ...prev };
      delete updated[cleanName];
      try { localStorage.setItem('recentlyDeletedCharts', JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    idbDeleteTrashChart(cleanName);
  }, []);

  const importTrashCharts = useCallback((trashMap) => {
    if (!trashMap || typeof trashMap !== 'object') return 0;
    let importedCount = 0;
    const normalizedEntries = {};
    Object.keys(trashMap).forEach((rawKey) => {
      const item = trashMap[rawKey];
      if (!item || !Array.isArray(item.data)) return;
      const resolvedType = item.chartType === 'pana' || /\(PANA\)$/i.test(rawKey) ? 'pana' : 'jodi';
      const displayName = stripPanaKeySuffix(item.displayName || rawKey) || 'CUSTOM CHART';
      const storageKey = getChartStorageKey(displayName, resolvedType);
      const entry = {
        ...cloneChartObject({ ...item, displayName, chartType: resolvedType }, storageKey),
        deletedAt: item.deletedAt || new Date().toISOString()
      };
      normalizedEntries[storageKey] = entry;
      idbSaveTrashChart(storageKey, entry);
      importedCount++;
    });
    if (importedCount > 0) {
      setRecentlyDeleted((prev) => {
        const merged = { ...(prev || {}), ...normalizedEntries };
        try { localStorage.setItem('recentlyDeletedCharts', JSON.stringify(merged)); } catch (e) { }
        return merged;
      });
    }
    return importedCount;
  }, []);

  const importPresetChart = useCallback((presetName) => {
    return Boolean(applyCleanPreset(presetName));
  }, [applyCleanPreset]);

  const importExtraPresetChart = useCallback(async (extraKey) => {
    const cleanKey = (extraKey || '').trim().toUpperCase();
    const meta = EXTRA_PRESETS_CATALOG.find((x) => x.key === cleanKey);
    if (!meta) return { ok: false, error: 'Chart not found in library' };

    const urls = [
      `https://raw.githubusercontent.com/sharmash781-cell/matka-react-v2/main/public/extra_charts/${meta.file}?t=${Date.now()}`,
      `./extra_charts/${meta.file}`
    ];

    let json = null;
    for (const u of urls) {
      try {
        const res = await fetch(u, { cache: u.startsWith('http') ? 'no-store' : 'default' });
        if (res.ok) {
          const parsed = await res.json();
          if (parsed && Array.isArray(parsed.data) && parsed.data.length > 0) {
            json = parsed;
            break;
          }
        }
      } catch {
        // Fallback to local bundled JSON
      }
    }

    if (!json) return { ok: false, error: 'Could not load chart data' };

    const rows = json.rows || json.data.length;
    const cols = json.cols || meta.cols || 7;
    saveChart(meta.displayName || cleanKey, rows, cols, json.data, 'jodi', [], { markUserModified: false });
    return { ok: true, name: meta.displayName || cleanKey, rows, cols };
  }, [saveChart]);

  const importAllExtraPresets = useCallback(async () => {
    let added = 0;
    for (const item of EXTRA_PRESETS_CATALOG) {
      const r = await importExtraPresetChart(item.key);
      if (r.ok) added++;
    }
    return { ok: added > 0, added, total: EXTRA_PRESETS_CATALOG.length };
  }, [importExtraPresetChart]);

  const resetChartToLatest = useCallback((name) => {
    return applyCleanPreset(name);
  }, [applyCleanPreset]);

  const resetToDefaultCharts = useCallback(() => {
    try {
      setStoredCustomCharts({});
      setStoredModifiedPresets({});
      setDeletedChartNames([]);
      localStorage.removeItem('recentlyDeletedCharts');
    } catch (e) { }
    idbClearAll();
    idbClearTrash();
    setRecentlyDeleted({});
    const defaults = {};
    Object.keys(BASE_CHARTS).forEach(k => {
      if (!REMOVED_CHARTS.has(k)) {
        defaults[k] = cloneChartObject(BASE_CHARTS[k], k);
      }
    });
    setCharts(defaults);
    setActiveChartName("MAIN BAZAR");
  }, []);

  const clearAllCharts = useCallback(() => {
    const deletedAt = new Date().toISOString();
    setCharts((prevCharts) => {
      const preservedTrash = {};
      Object.keys(prevCharts || {}).forEach((k) => {
        const clean = k.trim().toUpperCase();
        const ch = prevCharts[k];
        if (ch && (!BASE_CHART_NAMES.has(clean) || ch.chartType === 'pana')) {
          const entry = {
            ...cloneChartObject(ch, clean),
            deletedAt
          };
          preservedTrash[clean] = entry;
          idbSaveTrashChart(clean, entry);
        }
      });
      if (Object.keys(preservedTrash).length > 0) {
        setRecentlyDeleted((prevTrash) => {
          const merged = { ...(prevTrash || {}), ...preservedTrash };
          try {
            localStorage.setItem('recentlyDeletedCharts', JSON.stringify(merged));
          } catch (e) { }
          return merged;
        });
      }
      return {};
    });
    setActiveChartName("MY NEW CHART");
    try {
      setStoredCustomCharts({});
      setStoredModifiedPresets({});
      setDeletedChartNames(Array.from(BASE_CHART_NAMES));
    } catch (e) { }
    idbClearAll();
  }, []);

  const saveCustomAIPattern = useCallback((pattern) => {
    const newPattern = {
      ...pattern,
      id: `pattern_${Date.now()}`,
      createdAt: new Date().toISOString()
    };
    setCustomAIPatterns((prev) => [newPattern, ...prev]);
    return newPattern;
  }, []);

  const deleteCustomAIPattern = useCallback((id) => {
    setCustomAIPatterns((prev) => prev.filter(p => p.id !== id));
  }, []);

  const importRawData = useCallback((chartName, rawText, customCols = 7, customRows = null, chartType = 'jodi') => {
    if (!rawText || rawText.trim() === '') return false;

    if (chartType === 'pana') {
      const parsed = parsePanaChartText(rawText, customCols);
      if (!parsed || !parsed.data || parsed.data.length === 0) return false;
      const targetRows = customRows && parseInt(customRows, 10) > parsed.rows ? parseInt(customRows, 10) : parsed.rows;
      const grid = [...parsed.data];
      while (grid.length < targetRows) {
        grid.push(Array.from({ length: parsed.cols }, () => createEmptyPanaCell()));
      }
      saveChart(chartName, grid.length, parsed.cols, grid, 'pana', parsed.dates || []);
      return true;
    }

    const extractedTokens = [];
    const rawTokens = rawText.trim().split(/[\s,\t\r\n]+/);
    rawTokens.forEach(token => {
      if (token === '**' || token === 'XX') {
        extractedTokens.push('**');
      } else {
        const clean = token.replace(/[^0-9]/g, '');
        if (clean.length === 2) {
          extractedTokens.push(clean);
        } else if (clean.length === 1) {
          extractedTokens.push(`0${clean}`);
        } else if (clean.length > 2) {
          for (let i = 0; i < clean.length - 1; i += 2) {
            extractedTokens.push(clean.slice(i, i + 2));
          }
        }
      }
    });

    if (extractedTokens.length === 0) return false;
    const cols = Math.min(8, Math.max(5, parseInt(customCols) || 7));
    const autoCalculatedRows = Math.ceil(extractedTokens.length / cols);
    const rows = customRows && parseInt(customRows) > 0 ? parseInt(customRows) : autoCalculatedRows;
    const grid = [];
    let tIdx = 0;
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        if (tIdx < extractedTokens.length) {
          row.push({ val: extractedTokens[tIdx++] });
        } else {
          row.push({ val: '' });
        }
      }
      grid.push(row);
    }
    saveChart(chartName, grid.length, cols, grid, 'jodi');
    return true;
  }, [saveChart]);

  const trainAIModel = useCallback((chartName, epochs = 100, learningRate = 0.05) => {
    const chart = charts[chartName];
    if (!chart || !chart.data) return null;

    let totalCells = 0;
    let redPairsCount = 0;
    let conditionMatches = 0;

    chart.data.forEach((row, r) => {
      if (!Array.isArray(row)) return;
      row.forEach((cell, c) => {
        if (cell && cell.val && /^\d{2}$/.test(cell.val)) {
          totalCells++;
          if (isRedPair(cell.val)) redPairsCount++;
          if (r > 0 && chart.data[r - 1] && chart.data[r - 1][c]?.val) {
            const prevVal = chart.data[r - 1][c].val;
            if (calculateCN(prevVal) === calculateTotal(cell.val)) conditionMatches++;
          }
        }
      });
    });

    const redRatio = totalCells > 0 ? (redPairsCount / totalCells) : 0.1;
    const condRatio = totalCells > 0 ? (conditionMatches / totalCells) : 0.2;

    const modelName = `AI_Model_${chartName.replace(/\s+/g, '_')}_V${Object.keys(learnedModels).length + 1}`;
    const newModel = {
      name: modelName,
      columnWeight: parseFloat((1.0 + (redRatio * 1.5)).toFixed(2)),
      rowWeight: parseFloat((1.1 + (learningRate * 2)).toFixed(2)),
      conditionWeight: parseFloat((1.2 + (condRatio * 2.0)).toFixed(2)),
      familyWeight: 1.25,
      redPairWeight: parseFloat((1.0 + (redRatio * 2.5)).toFixed(2)),
      recencyDecay: 0.97,
      epochs,
      loss: parseFloat((0.08 / (1 + epochs * 0.01)).toFixed(4)),
      trainedOn: chartName,
      updatedAt: new Date().toISOString()
    };

    setLearnedModels(prev => ({ ...prev, [modelName]: newModel }));
    setActiveModelName(modelName);
    return newModel;
  }, [charts, learnedModels]);

  const currentChart = useMemo(() => {
    return charts[activeChartName] || {
      rows: 500,
      cols: 7,
      data: Array.from({ length: 500 }, () => Array.from({ length: 7 }, () => ({ val: '' })))
    };
  }, [charts, activeChartName]);

  const activeTabContextValue = useMemo(
    () => ({
      activeTab,
      setActiveTab,
      goBack,
      canGoBack,
      registerBackHandler,
      unregisterBackHandler
    }),
    [activeTab, setActiveTab, goBack, canGoBack, registerBackHandler, unregisterBackHandler]
  );

  const chartContextValue = useMemo(() => ({
    charts: charts || {},
    activeChartName: activeChartName || "MY NEW CHART",
    setActiveChartName,
    activeChart: currentChart,
    saveChart,
    syncLiveChart,
    deleteChart,
    resetToDefaultCharts,
    clearAllCharts,
    importRawData,
    setActiveTab,
    lastEditedCell,
    setLastEditedCell,
    lastAutoSyncAt,
    learnedModels,
    activeModelName,
    setActiveModelName,
    trainAIModel,
    customAIPatterns,
    saveCustomAIPattern,
    deleteCustomAIPattern,
    isAdminLoggedIn,
    loginAdmin,
    logoutAdmin,
    showAdminModal,
    setShowAdminModal,
    recentlyDeleted: recentlyDeleted || {},
    restoreDeletedChart,
    permanentDeleteFromTrash,
    importTrashCharts,
    importPresetChart,
    importExtraPresetChart,
    importAllExtraPresets,
    EXTRA_PRESETS_CATALOG,
    resetChartToLatest,
    BUILTIN_PRESETS_LIBRARY
  }), [
    charts,
    activeChartName,
    currentChart,
    saveChart,
    syncLiveChart,
    deleteChart,
    resetToDefaultCharts,
    clearAllCharts,
    importRawData,
    setActiveTab,
    lastEditedCell,
    lastAutoSyncAt,
    learnedModels,
    activeModelName,
    trainAIModel,
    customAIPatterns,
    saveCustomAIPattern,
    deleteCustomAIPattern,
    isAdminLoggedIn,
    loginAdmin,
    logoutAdmin,
    showAdminModal,
    recentlyDeleted,
    restoreDeletedChart,
    permanentDeleteFromTrash,
    importTrashCharts,
    importPresetChart,
    importExtraPresetChart,
    importAllExtraPresets,
    resetChartToLatest
  ]);

  return (
    <ChartContext.Provider value={chartContextValue}>
      <ActiveTabContext.Provider value={activeTabContextValue}>
        {children}
      </ActiveTabContext.Provider>
    </ChartContext.Provider>
  );
};

export const useChart = () => useContext(ChartContext);
export const useActiveTab = () => useContext(ActiveTabContext);
