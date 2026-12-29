/**
 * Saved Patterns Bookmark Store + "Triggered This Week (All Markets)" Scanner
 * Persists user's favorite Smart Find formulas in localStorage (`jwala_saved_patterns_v1`).
 */
import { processFinderChat } from '../ai/finderChatEngine';

const STORAGE_KEY = 'jwala_saved_patterns_v1';

const DEFAULT_STARTER_PATTERNS = [
  {
    id: 'starter_tue_fri_8',
    name: 'Tue Open + Fri Close = 8',
    query: 'tuesday open plus friday close becomes 8'
  },
  {
    id: 'starter_08_fam_3tot',
    name: '08 Family Pakkana 3 Total',
    query: '08 family pakkana 3 total chudu'
  },
  {
    id: 'starter_120_pana_fam',
    name: '120 Pana Family',
    query: '120 pana family chudu'
  }
];

export const loadSavedPatterns = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STARTER_PATTERNS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_STARTER_PATTERNS;
  } catch (_) {
    return DEFAULT_STARTER_PATTERNS;
  }
};

export const savePatternItem = ({ name, query }) => {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) return loadSavedPatterns();
  const cleanName = (name || cleanQuery).trim().slice(0, 48);
  const existing = loadSavedPatterns();
  const deduped = existing.filter((p) => p.query.toLowerCase() !== cleanQuery.toLowerCase());
  const next = [
    { id: `pat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: cleanName, query: cleanQuery },
    ...deduped
  ].slice(0, 25);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (_) {}
  return next;
};

export const deletePatternItem = (id) => {
  const next = loadSavedPatterns().filter((p) => p.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (_) {}
  return next;
};

/**
 * Scans all saved patterns across all markets for matches occurring in the latest `recentWeeks` (default 2) weeks!
 */
export const scanSavedPatternsRecent = ({ patterns = [], charts = {}, recentWeeks = 2 }) => {
  const triggers = [];
  const allKeys = Object.keys(charts || {});

  for (const pat of patterns) {
    if (!pat?.query) continue;
    const needsPana = /\b(pana|panel|patti|sp|dp|tp|\d{3})\b/i.test(pat.query);
    const candidateKeys = allKeys.filter((k) => {
      const isP = /\(PANA\)$/i.test(k);
      return needsPana ? isP : !isP;
    });

    for (const chartKey of candidateKeys) {
      const chartObj = charts[chartKey];
      const grid = chartObj?.data || [];
      if (grid.length < 2) continue;

      const minRecentRow = Math.max(0, grid.length - recentWeeks);
      try {
        const res = processFinderChat({
          message: pat.query,
          charts,
          activeChartKey: chartKey,
          session: null
        });
        const chains = res?.nextSession?.chains || [];
        const recentChains = chains.filter((ch) =>
          Array.isArray(ch) && ch.some((node) => node.r >= minRecentRow)
        );
        if (recentChains.length > 0) {
          const latestChain = recentChains[recentChains.length - 1];
          const newestNode = latestChain[latestChain.length - 1];
          const isCurrentWeek = latestChain.some((n) => n.r === grid.length - 1);
          triggers.push({
            id: `${pat.id}_${chartKey}`,
            patternName: pat.name,
            query: pat.query,
            chartKey,
            rowNum: newestNode.r + 1,
            r: newestNode.r,
            c: newestNode.c,
            vals: latestChain.map((n) => n.val).join(' -> '),
            isCurrentWeek,
            recentCount: recentChains.length
          });
        }
      } catch (_) {
        // Ignore single-market error safely
      }
    }
  }

  // Sort current-week triggers first, then newest row
  triggers.sort((a, b) => Number(b.isCurrentWeek) - Number(a.isCurrentWeek) || b.recentCount - a.recentCount);
  return triggers;
};
