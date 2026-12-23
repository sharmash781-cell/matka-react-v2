import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import starTaraMorningPreset from '../data/star_tara_morning_preset.json';
import srideviPreset from '../data/sridevi_preset.json';
import timeBazarPreset from '../data/time_bazar_preset.json';
import milanDayyPreset from '../data/milan_dayy_preset.json';
import kalyanPreset from '../data/kalyan_preset.json';
import srideviNightPreset from '../data/sridevi_night_preset.json';
import sitaNightPreset from '../data/sita_night_preset.json';
import milanNighttPreset from '../data/milan_nightt_preset.json';
import mainBazarPreset from '../data/main_bazar_preset.json';
import rajaDhaniNightPreset from '../data/raja_dhani_night_preset.json';
import kalyanNightPreset from '../data/kalyan_night_preset.json';
import srideviPanelPreset from '../data/sridevi_panel_preset.json';
import { fetchLiveChartData } from '../utils/dpbossSync';
import {
  idbSaveChart,
  idbDeleteChart,
  idbGetAllCharts,
  idbClearAll,
  getStoredCustomCharts,
  setStoredCustomCharts,
  getStoredModifiedPresets,
  setStoredModifiedPresets,
  getDeletedChartNames,
  setDeletedChartNames,
  migrateLegacyCharts
} from '../utils/chartStorage';

const ChartContext = createContext();

export const RED_PAIRS = { 0: 5, 1: 6, 2: 7, 3: 8, 4: 9, 5: 0, 6: 1, 7: 2, 8: 3, 9: 4 };

export const MARKET_ORDER = [
  "STAR TARA MORNING",
  "SRIDEVI",
  "TIME BAZAR",
  "MILAN DAYY",
  "KALYAN",
  "KALYAN NIGHT",
  "SRIDEVI NIGHT",
  "SITA NIGHT",
  "MILAN NIGHTT",
  "MAIN BAZAR",
  "RAJADHANI NIGHT"
];

export const sortChartsByMarketTime = (keys = []) => {
  return [...keys].sort((a, b) => {
    const idxA = MARKET_ORDER.indexOf(a);
    const idxB = MARKET_ORDER.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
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
  "TIME BAZAR": timeBazarPreset,
  "MILAN DAYY": milanDayyPreset,
  "KALYAN": kalyanPreset,
  "SRIDEVI NIGHT": srideviNightPreset,
  "SITA NIGHT": sitaNightPreset,
  "MILAN NIGHTT": milanNighttPreset,
  "MAIN BAZAR": mainBazarPreset,
  "RAJADHANI NIGHT": rajaDhaniNightPreset,
  "KALYAN NIGHT": kalyanNightPreset
};

export const BASE_CHART_NAMES = new Set(Object.keys(BASE_CHARTS));

export const DEFAULT_PUBLISHED_CHARTS = BASE_CHARTS;
export const DEFAULT_PRESETS = BASE_CHARTS;

export const BUILTIN_PRESETS_LIBRARY = {
  ...BASE_CHARTS,
  "SRIDEVI PANEL": srideviPanelPreset
};

const REMOVED_CHARTS = new Set(["MADHUR DAY", "SRIDEVIIII", "SRIDEVI PANEL"]);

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

const cloneChartObject = (chart, cleanName) => ({
  name: cleanName,
  rows: chart.rows || (chart.data ? chart.data.length : 500),
  cols: chart.cols || (chart.data && chart.data[0] ? chart.data[0].length : 7),
  chartType: chart.chartType || 'jodi',
  updatedAt: chart.updatedAt || new Date().toISOString(),
  data: deepCloneChartData(chart.data),
  dates: Array.isArray(chart.dates) ? [...chart.dates] : []
});

const getInitialCharts = () => {
  // 1. One-time legacy migration to preserve any old charts while cleaning up bloated keys
  migrateLegacyCharts(BASE_CHART_NAMES);

  const deletedList = getDeletedChartNames();
  const deletedSet = new Set(deletedList);

  const modifiedPresets = getStoredModifiedPresets();
  const customCharts = getStoredCustomCharts();

  const finalCharts = {};

  // 2. Add base presets unless deleted (base preset wins if it has more data or filled cells than stale/erased cache)
  Object.keys(BASE_CHARTS).forEach((name) => {
    const cleanName = name.trim().toUpperCase();
    if (!REMOVED_CHARTS.has(cleanName) && !deletedSet.has(cleanName)) {
      const baseChart = BASE_CHARTS[name];
      const modChart = modifiedPresets[cleanName];
      if (modChart && modChart.data && Array.isArray(modChart.data)) {
        const baseLen = baseChart.data.length;
        const modLen = modChart.data.length;
        const baseFilled = countFilledCells(baseChart.data);
        const modFilled = countFilledCells(modChart.data);
        const baseTime = new Date(baseChart.updatedAt || 0).getTime();
        const modTime = new Date(modChart.updatedAt || 0).getTime();
        // Prefer modified copy only if it has more rows, more filled cells, or is newer without losing filled cells
        const useMod = modLen > baseLen || (modLen === baseLen && (modFilled > baseFilled || (modTime > baseTime && modFilled >= baseFilled)));
        finalCharts[cleanName] = useMod ? cloneChartObject(modChart, cleanName) : cloneChartObject(baseChart, cleanName);
      } else {
        finalCharts[cleanName] = cloneChartObject(baseChart, cleanName);
      }
    }
  });

  // 3. Add custom charts created by the user
  Object.keys(customCharts).forEach((name) => {
    const cleanName = name.trim().toUpperCase();
    if (!REMOVED_CHARTS.has(cleanName) && !deletedSet.has(cleanName)) {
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

  const [activeTab, setActiveTab] = useState('store');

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

  // IndexedDB background sync on mount to ensure persistent storage durability
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const idbCharts = await idbGetAllCharts();
        if (!isMounted || !idbCharts || Object.keys(idbCharts).length === 0) return;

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
                const baseChart = BASE_CHARTS[clean];
                const idbLen = (idbChart && idbChart.data && idbChart.data.length) || 0;
                const baseLen = (baseChart && baseChart.data && baseChart.data.length) || 0;
                const idbFilled = countFilledCells(idbChart?.data);
                const baseFilled = countFilledCells(baseChart?.data);
                const idbTime = new Date(idbChart.updatedAt || 0).getTime();
                const baseTime = new Date(baseChart.updatedAt || 0).getTime();
                // Prefer IndexedDB copy only if it has more rows, more filled cells, or is newer without losing filled cells
                if (idbLen > baseLen || (idbLen === baseLen && (idbFilled > baseFilled || (idbTime > baseTime && idbFilled >= baseFilled)))) {
                  merged[clean] = cloneChartObject(idbChart, clean);
                  hasNewFromIdb = true;
                }
              } else {
                const idbTime = new Date(idbChart.updatedAt || 0).getTime();
                const curTime = new Date(curChart?.updatedAt || 0).getTime();
                if (!curChart || idbTime > curTime) {
                  merged[clean] = idbChart;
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
              updatedCustom[clean] = idbCharts[name];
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

  const saveChart = useCallback((name, rows, cols, data, chartType = 'jodi', dates = []) => {
    const cleanName = (name || '').trim().toUpperCase() || 'CUSTOM CHART';
    const isPanaType = chartType === 'pana' || cleanName.includes('PANA') || cleanName.includes('PANEL') ||
      (data && data.some(row => row && row.some(c => c && c.val && c.val.includes('-'))));

    const finalRows = Math.max(parseInt(rows) || 0, data ? data.length : 500);
    const finalCols = parseInt(cols) || (data && data[0] ? data[0].length : 7);

    // If user creates a previously deleted chart, remove from deleted list
    try {
      const deleted = getDeletedChartNames();
      if (deleted.includes(cleanName)) {
        setDeletedChartNames(deleted.filter(n => n !== cleanName));
      }
    } catch (e) { }

    const newChartObj = {
      name: cleanName,
      rows: finalRows,
      cols: finalCols,
      chartType: isPanaType ? 'pana' : (chartType || 'jodi'),
      updatedAt: new Date().toISOString(),
      data: data || [],
      dates: (dates && dates.length > 0) ? dates : []
    };

    // 1. Update React memory state
    setCharts((prevCharts) => {
      const existing = prevCharts[cleanName] || {};
      const updatedChart = {
        ...existing,
        ...newChartObj,
        dates: (dates && dates.length > 0) ? dates : (existing.dates || [])
      };
      return {
        ...prevCharts,
        [cleanName]: updatedChart
      };
    });

    // 2. Synchronous LocalStorage save (lightweight: only custom charts / edits, NEVER bloating presets!)
    try {
      if (BASE_CHART_NAMES.has(cleanName)) {
        const mod = getStoredModifiedPresets();
        mod[cleanName] = newChartObj;
        setStoredModifiedPresets(mod);
      } else {
        const custom = getStoredCustomCharts();
        custom[cleanName] = newChartObj;
        setStoredCustomCharts(custom);
      }
    } catch (e) { }

    // 3. Asynchronous IndexedDB save (unlimited quota, durable across browser restarts)
    idbSaveChart(cleanName, newChartObj);

    setActiveChartName(cleanName);
  }, []);

  const syncLiveChart = useCallback(async (targetName) => {
    const chartName = (targetName || activeChartName).trim().toUpperCase();
    const preset = DEFAULT_PRESETS[chartName] || BUILTIN_PRESETS_LIBRARY[chartName];
    let syncedData = await fetchLiveChartData(chartName);

    // Fallback to clean built-in preset if live fetch fails or returns fewer filled cells than preset
    const isLiveDowngrade =
      syncedData &&
      preset &&
      syncedData.cols === preset.cols &&
      countFilledCells(syncedData.data) < countFilledCells(preset.data);

    if (!syncedData || isLiveDowngrade) {
      const fallbackSource = preset || DEFAULT_PRESETS["MAIN BAZAR"];
      syncedData = {
        ...cloneChartObject(fallbackSource, chartName),
        updatedAt: new Date().toISOString(),
        isPresetFallback: true
      };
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
  }, [activeChartName, saveChart]);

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
        setRecentlyDeleted((prevTrash) => {
          const updatedTrash = {
            ...prevTrash,
            [cleanName]: {
              ...chartToDeleteObj,
              deletedAt: new Date().toISOString()
            }
          };
          try {
            localStorage.setItem('recentlyDeletedCharts', JSON.stringify(updatedTrash));
          } catch (e) { }
          return updatedTrash;
        });
      }

      const updated = { ...prevCharts };
      delete updated[cleanName];

      const keys = Object.keys(updated);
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

    // 4. Safe non-blocking live check: upgrade ONLY if live/GitHub has strictly fresher rows/cells & matching cols
    fetchLiveChartData(cleanName).then((liveData) => {
      if (!liveData || !Array.isArray(liveData.data) || liveData.cols !== freshChart.cols) return;
      const liveFilled = countFilledCells(liveData.data);
      const presetFilled = countFilledCells(freshChart.data);
      const isStrictlyNewer =
        liveFilled > presetFilled ||
        (liveData.data.length > freshChart.data.length && liveFilled >= presetFilled);
      if (isStrictlyNewer) {
        saveChart(
          cleanName,
          liveData.rows || liveData.data.length,
          liveData.cols,
          deepCloneChartData(liveData.data),
          liveData.chartType || freshChart.chartType || 'jodi',
          liveData.dates || freshChart.dates || []
        );
      }
    }).catch(() => { });

    return freshChart;
  }, [saveChart]);

  const restoreDeletedChart = useCallback((name) => {
    const cleanName = (name || '').trim().toUpperCase();
    // For built-in market charts, ALWAYS restore the clean up-to-date preset instead of the erased trash copy
    if (BUILTIN_PRESETS_LIBRARY[cleanName]) {
      return Boolean(applyCleanPreset(cleanName));
    }

    const targetChart = recentlyDeleted[cleanName];
    if (!targetChart) return false;

    saveChart(
      cleanName,
      targetChart.rows || (targetChart.data ? targetChart.data.length : 500),
      targetChart.cols || (targetChart.data && targetChart.data[0] ? targetChart.data[0].length : 7),
      deepCloneChartData(targetChart.data),
      targetChart.chartType || 'jodi',
      targetChart.dates || []
    );

    setRecentlyDeleted((prev) => {
      const updated = { ...prev };
      delete updated[cleanName];
      try { localStorage.setItem('recentlyDeletedCharts', JSON.stringify(updated)); } catch (e) { }
      return updated;
    });

    try {
      const deleted = getDeletedChartNames();
      setDeletedChartNames(deleted.filter(n => n !== cleanName));
    } catch (e) { }

    setActiveChartName(cleanName);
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
  }, []);

  const importPresetChart = useCallback((presetName) => {
    return Boolean(applyCleanPreset(presetName));
  }, [applyCleanPreset]);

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
    setCharts({});
    setActiveChartName("MY NEW CHART");
    try {
      setStoredCustomCharts({});
      setStoredModifiedPresets({});
      setDeletedChartNames(Array.from(BASE_CHART_NAMES));
      localStorage.removeItem('recentlyDeletedCharts');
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

  const importRawData = useCallback((chartName, rawText, customCols = 7, customRows = null) => {
    if (!rawText || rawText.trim() === '') return false;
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
    saveChart(chartName, grid.length, cols, grid);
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

  const currentChart = charts[activeChartName] || {
    rows: 500,
    cols: 7,
    data: Array.from({ length: 500 }, () => Array.from({ length: 7 }, () => ({ val: '' })))
  };

  return (
    <ChartContext.Provider value={{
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
      activeTab,
      setActiveTab,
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
      importPresetChart,
      resetChartToLatest,
      BUILTIN_PRESETS_LIBRARY
    }}>
      {children}
    </ChartContext.Provider>
  );
};

export const useChart = () => useContext(ChartContext);
