// Registry mapping every chart/market to its own dedicated Open/Close engine instance.
import { createKarnatakaDayOCEngine, KARNATAKA_DAY_OC_META } from './karnatakaDayOCEngine.js';
import { createSrideviOCEngine, SRIDEVI_OC_META } from './srideviOCEngine.js';
import { createTimeBazarOCEngine, TIME_BAZAR_OC_META } from './timeBazarOCEngine.js';
import { createMilanDayyOCEngine, MILAN_DAYY_OC_META } from './milanDayyOCEngine.js';
import { createKalyanOCEngine, KALYAN_OC_META } from './kalyanOCEngine.js';
import { createSrideviNightOCEngine, SRIDEVI_NIGHT_OC_META } from './srideviNightOCEngine.js';
import { createNightTimeBazaarOCEngine, NIGHT_TIME_BAZAAR_OC_META } from './nightTimeBazaarOCEngine.js';
import { createMilanNighttOCEngine, MILAN_NIGHTT_OC_META } from './milanNighttOCEngine.js';
import { createRajadhaniNightOCEngine, RAJADHANI_NIGHT_OC_META } from './rajadhaniNightOCEngine.js';
import { createKalyanNightOCEngine, KALYAN_NIGHT_OC_META } from './kalyanNightOCEngine.js';
import { createMainBazarOCEngine, MAIN_BAZAR_OC_META } from './mainBazarOCEngine.js';
import { createSitaNightOCEngine, SITA_NIGHT_OC_META } from './sitaNightOCEngine.js';
import { createStarTaraMorningOCEngine, STAR_TARA_MORNING_OC_META } from './starTaraMorningOCEngine.js';
import { createRajdhaniDayOCEngine, RAJDHANI_DAY_OC_META } from './rajdhaniDayOCEngine.js';
import { createMadhurNightOCEngine, MADHUR_NIGHT_OC_META } from './madhurNightOCEngine.js';
import { createKarnatakaNightOCEngine, KARNATAKA_NIGHT_OC_META } from './karnatakaNightOCEngine.js';
import { createGenericMarketOCEngine } from './genericMarketOCEngine.js';

const DEDICATED_OC_REGISTRY = {
  'KARNATAKA DAY': { meta: KARNATAKA_DAY_OC_META, factory: createKarnatakaDayOCEngine },
  'SRIDEVI': { meta: SRIDEVI_OC_META, factory: createSrideviOCEngine },
  'TIME BAZAR': { meta: TIME_BAZAR_OC_META, factory: createTimeBazarOCEngine },
  'MILAN DAYY': { meta: MILAN_DAYY_OC_META, factory: createMilanDayyOCEngine },
  'KALYAN': { meta: KALYAN_OC_META, factory: createKalyanOCEngine },
  'SRIDEVI NIGHT': { meta: SRIDEVI_NIGHT_OC_META, factory: createSrideviNightOCEngine },
  'NIGHT TIME BAZAAR': { meta: NIGHT_TIME_BAZAAR_OC_META, factory: createNightTimeBazaarOCEngine },
  'MILAN NIGHTT': { meta: MILAN_NIGHTT_OC_META, factory: createMilanNighttOCEngine },
  'RAJADHANI NIGHT': { meta: RAJADHANI_NIGHT_OC_META, factory: createRajadhaniNightOCEngine },
  'KALYAN NIGHT': { meta: KALYAN_NIGHT_OC_META, factory: createKalyanNightOCEngine },
  'MAIN BAZAR': { meta: MAIN_BAZAR_OC_META, factory: createMainBazarOCEngine },
  'SITA NIGHT': { meta: SITA_NIGHT_OC_META, factory: createSitaNightOCEngine },
  'STAR TARA MORNING': { meta: STAR_TARA_MORNING_OC_META, factory: createStarTaraMorningOCEngine },
  'RAJDHANI DAY': { meta: RAJDHANI_DAY_OC_META, factory: createRajdhaniDayOCEngine },
  'MADHUR NIGHT': { meta: MADHUR_NIGHT_OC_META, factory: createMadhurNightOCEngine },
  'KARNATAKA NIGHT': { meta: KARNATAKA_NIGHT_OC_META, factory: createKarnatakaNightOCEngine }
};

export const normalizeOCMarketKey = (rawName) => {
  const base = (rawName || '')
    .trim()
    .toUpperCase()
    .replace(/\s*\(PANA\)$/i, '')
    .replace(/\s+(?:PANA|PANEL)$/i, '')
    .trim();
  if (DEDICATED_OC_REGISTRY[base]) return base;
  if (base === 'TIME BAZAAR') return 'TIME BAZAR';
  if (base === 'MAIN BAZAAR') return 'MAIN BAZAR';
  if (base.includes('KARNATAKA NIGHT')) return 'KARNATAKA NIGHT';
  if (base.includes('KARNATAKA DAY')) return 'KARNATAKA DAY';
  if (base.includes('SRIDEVI NIGHT')) return 'SRIDEVI NIGHT';
  if (base.includes('SRIDEVI')) return 'SRIDEVI';
  if (base.includes('NIGHT TIME')) return 'NIGHT TIME BAZAAR';
  if (base.includes('RAJADHANI NIGHT') || base.includes('RAJDHANI NIGHT')) return 'RAJADHANI NIGHT';
  if (base.includes('RAJDHANI DAY') || base.includes('RAJADHANI DAY')) return 'RAJDHANI DAY';
  if (base.includes('MILAN DAY')) return 'MILAN DAYY';
  if (base.includes('MILAN NIGHT')) return 'MILAN NIGHTT';
  if (base.includes('KALYAN NIGHT')) return 'KALYAN NIGHT';
  if (base.includes('KALYAN')) return 'KALYAN';
  if (base.includes('SITA NIGHT')) return 'SITA NIGHT';
  if (base.includes('STAR TARA')) return 'STAR TARA MORNING';
  if (base.includes('MADHUR NIGHT')) return 'MADHUR NIGHT';
  return base || 'CUSTOM';
};

export const getMarketOCEngineMeta = (chartName) => {
  const key = normalizeOCMarketKey(chartName);
  const entry = DEDICATED_OC_REGISTRY[key];
  if (entry) return entry.meta;
  return {
    marketKey: key,
    engineName: `${key} Dedicated OC Engine`,
    badge: `${key} Multi-L2 OC Engine`,
    signature: 'Isolated online Multi-L2 Open/Close learning strictly from this chart history'
  };
};

export const createMarketOCEngine = (chartName, cols = 7) => {
  const key = normalizeOCMarketKey(chartName);
  const entry = DEDICATED_OC_REGISTRY[key];
  if (entry) return entry.factory();
  return createGenericMarketOCEngine(key, cols);
};

export const listDedicatedMarketOCEngines = () =>
  Object.values(DEDICATED_OC_REGISTRY).map((x) => x.meta);
