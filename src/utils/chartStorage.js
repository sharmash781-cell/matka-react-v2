// IndexedDB and lightweight LocalStorage persistence engine for Matka Charts
// Ensures user-created charts and edits never disappear on refresh or hit 5MB quota limits.

const DB_NAME = 'MatkaChartsDB';
const DB_VERSION = 2;
const STORE_NAME = 'custom_charts';
const TRASH_STORE_NAME = 'trash_charts';

export const CUSTOM_CHARTS_KEY = 'matka_user_custom_charts_v2';
export const MODIFIED_PRESETS_KEY = 'matka_user_modified_presets_v2';
export const DELETED_CHARTS_KEY = 'deletedChartNames';

const LEGACY_STORAGE_KEYS = [
  'adminPublishedCharts_v25',
  'adminPublishedCharts_v24',
  'adminPublishedCharts_v23',
  'adminPublishedCharts_v22',
  'adminPublishedCharts_v21',
  'adminPublishedCharts_v20',
  'adminPublishedCharts_v19',
  'adminPublishedCharts_v18',
  'adminPublishedCharts_v17',
  'adminPublishedCharts_v16',
  'adminPublishedCharts_v15',
  'adminPublishedCharts_v14',
  'adminPublishedCharts_v13',
  'adminPublishedCharts_v12',
  'adminPublishedCharts_v11',
  'adminPublishedCharts_v10',
  'userStoreCharts_v3',
  'chartHistory'
];

/**
 * Open or initialize IndexedDB
 */
export const openDB = () => {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve(null);
      return;
    }
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'name' });
        }
        if (!db.objectStoreNames.contains(TRASH_STORE_NAME)) {
          db.createObjectStore(TRASH_STORE_NAME, { keyPath: 'name' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
};

/**
 * Save single chart to IndexedDB (unlimited quota)
 */
export const idbSaveChart = async (name, chartObj) => {
  try {
    const db = await openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put({ name, ...chartObj });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  } catch (e) {
    return false;
  }
};

/**
 * Delete chart from IndexedDB
 */
export const idbDeleteChart = async (name) => {
  try {
    const db = await openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(name);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  } catch (e) {
    return false;
  }
};

/**
 * Get all charts from IndexedDB
 */
export const idbGetAllCharts = async () => {
  try {
    const db = await openDB();
    if (!db) return {};
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const map = {};
          (req.result || []).forEach((item) => {
            if (item && item.name) {
              map[item.name] = item;
            }
          });
          resolve(map);
        };
        req.onerror = () => resolve({});
      } catch (err) {
        resolve({});
      }
    });
  } catch (e) {
    return {};
  }
};

/**
 * Clear all charts from IndexedDB
 */
export const idbClearAll = async () => {
  try {
    const db = await openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  } catch (e) {
    return false;
  }
};

/**
 * Save single trashed chart to IndexedDB (unlimited quota for large Pana charts)
 */
export const idbSaveTrashChart = async (name, chartObj) => {
  try {
    const db = await openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(TRASH_STORE_NAME, 'readwrite');
        const store = tx.objectStore(TRASH_STORE_NAME);
        store.put({ ...chartObj, name });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  } catch (e) {
    return false;
  }
};

/**
 * Delete trashed chart from IndexedDB
 */
export const idbDeleteTrashChart = async (name) => {
  try {
    const db = await openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(TRASH_STORE_NAME, 'readwrite');
        const store = tx.objectStore(TRASH_STORE_NAME);
        store.delete(name);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  } catch (e) {
    return false;
  }
};

/**
 * Get all trashed charts from IndexedDB
 */
export const idbGetAllTrashCharts = async () => {
  try {
    const db = await openDB();
    if (!db) return {};
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(TRASH_STORE_NAME, 'readonly');
        const store = tx.objectStore(TRASH_STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const map = {};
          (req.result || []).forEach((item) => {
            if (item && item.name) {
              map[item.name] = item;
            }
          });
          resolve(map);
        };
        req.onerror = () => resolve({});
      } catch (err) {
        resolve({});
      }
    });
  } catch (e) {
    return {};
  }
};

/**
 * Clear all trashed charts from IndexedDB
 */
export const idbClearTrash = async () => {
  try {
    const db = await openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(TRASH_STORE_NAME, 'readwrite');
        const store = tx.objectStore(TRASH_STORE_NAME);
        store.clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  } catch (e) {
    return false;
  }
};

/**
 * Synchronous LocalStorage helpers for user-created custom charts
 */
export const getStoredCustomCharts = () => {
  try {
    const raw = localStorage.getItem(CUSTOM_CHARTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (e) {}
  return {};
};

export const setStoredCustomCharts = (charts) => {
  try {
    localStorage.setItem(CUSTOM_CHARTS_KEY, JSON.stringify(charts || {}));
  } catch (e) {}
};

/**
 * Synchronous LocalStorage helpers for modified presets
 */
export const getStoredModifiedPresets = () => {
  try {
    const raw = localStorage.getItem(MODIFIED_PRESETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (e) {}
  return {};
};

export const setStoredModifiedPresets = (presets) => {
  try {
    localStorage.setItem(MODIFIED_PRESETS_KEY, JSON.stringify(presets || {}));
  } catch (e) {}
};

/**
 * Deleted chart names tracker
 */
export const getDeletedChartNames = () => {
  try {
    const raw = localStorage.getItem(DELETED_CHARTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((n) => (typeof n === 'string' ? n.trim().toUpperCase() : ''));
      }
    }
  } catch (e) {}
  return [];
};

export const setDeletedChartNames = (arr) => {
  try {
    localStorage.setItem(DELETED_CHARTS_KEY, JSON.stringify(arr || []));
  } catch (e) {}
};

/**
 * Migrate old bloated legacy keys into clean new storage
 * Frees up 5MB of bloated localStorage while preserving any user-created charts!
 */
export const migrateLegacyCharts = (baseChartNamesSet) => {
  try {
    const migratedCustom = {};
    const migratedEdits = {};

    LEGACY_STORAGE_KEYS.forEach((key) => {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            Object.keys(parsed).forEach((chartName) => {
              const cleanName = chartName.trim().toUpperCase();
              const chart = parsed[chartName];
              if (chart && chart.data && Array.isArray(chart.data)) {
                if (!baseChartNamesSet.has(cleanName)) {
                  migratedCustom[cleanName] = chart;
                }
              }
            });
          }
        }
      } catch (e) {}
    });

    try {
      const userEditsRaw = localStorage.getItem('userCustomChartEdits');
      if (userEditsRaw) {
        const parsed = JSON.parse(userEditsRaw);
        if (parsed && typeof parsed === 'object') {
          Object.keys(parsed).forEach((chartName) => {
            const cleanName = chartName.trim().toUpperCase();
            const chart = parsed[chartName];
            if (chart && chart.data && Array.isArray(chart.data)) {
              if (!baseChartNamesSet.has(cleanName)) {
                migratedCustom[cleanName] = chart;
              }
            }
          });
        }
      }
    } catch (e) {}

    // Merge with any existing custom charts
    if (Object.keys(migratedCustom).length > 0) {
      const existing = getStoredCustomCharts();
      setStoredCustomCharts({ ...migratedCustom, ...existing });
    }
    if (Object.keys(migratedEdits).length > 0) {
      const existing = getStoredModifiedPresets();
      setStoredModifiedPresets({ ...migratedEdits, ...existing });
    }

    // Now purge bloated legacy keys to reclaim browser quota
    LEGACY_STORAGE_KEYS.forEach((key) => {
      try { localStorage.removeItem(key); } catch (e) {}
    });
    try { localStorage.removeItem('userCustomChartEdits'); } catch (e) {}
  } catch (e) {}
};
