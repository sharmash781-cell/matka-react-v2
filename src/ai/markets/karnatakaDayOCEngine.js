// Dedicated Per-Market Open/Close Engine: KARNATAKA DAY
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const KARNATAKA_DAY_OC_META = {
  marketKey: 'KARNATAKA DAY',
  engineName: 'KARNATAKA DAY Dedicated OC Engine',
  badge: 'KARNATAKA DAY Multi-L2 OC Engine',
  tradingCols: 7,
  signature: 'Persistent Close bias + strong L2/L7/Wk1 C→O anti-repeat & L1 O→O momentum'
};

export const createKarnatakaDayOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...KARNATAKA_DAY_OC_META,
    l2Grid: [0.015, 0.06, 0.2],
    lrGrid: [0.045, 0.03, 0.02],
    decay: 0.9997,
    ewmaHlShort: 180,
    ewmaHlLong: 650,
    enableFreq: true,
    enableMarkov: true,
    enableArith: true,
    enableCold35: true,
    enableInteractions: true
  });
