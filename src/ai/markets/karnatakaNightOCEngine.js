// Dedicated Per-Market Open/Close Engine: KARNATAKA NIGHT
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const KARNATAKA_NIGHT_OC_META = {
  marketKey: 'KARNATAKA NIGHT',
  engineName: 'KARNATAKA NIGHT Dedicated OC Engine',
  badge: 'KARNATAKA NIGHT Multi-L2 OC Engine',
  tradingCols: 7,
  signature: 'Strong Wk1/L1/L2/L3/L7/Mon C→O anti-repeat, persistent Open freq & After-Double suppression'
};

export const createKarnatakaNightOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...KARNATAKA_NIGHT_OC_META,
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
