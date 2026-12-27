// Dedicated Per-Market Open/Close Engine: RAJDHANI DAY
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const RAJDHANI_DAY_OC_META = {
  marketKey: 'RAJDHANI DAY',
  engineName: 'RAJDHANI DAY Dedicated OC Engine',
  badge: 'RAJDHANI DAY Multi-L2 OC Engine',
  tradingCols: 6,
  signature: 'Extreme L1 C→C anti-repeat (5.8%), Mon C→C guard, After-Double suppression & O/C regime adaptation'
};

export const createRajdhaniDayOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...RAJDHANI_DAY_OC_META,
    l2Grid: [0.015, 0.06, 0.2],
    lrGrid: [0.05, 0.035, 0.02],
    decay: 0.9996,
    ewmaHlShort: 180,
    ewmaHlLong: 650,
    enableFreq: true,
    enableMarkov: true,
    enableArith: true,
    enableCold35: true,
    enableInteractions: true
  });
