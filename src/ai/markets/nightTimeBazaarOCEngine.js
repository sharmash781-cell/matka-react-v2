// Dedicated Per-Market Open/Close Engine: NIGHT TIME BAZAAR
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const NIGHT_TIME_BAZAAR_OC_META = {
  marketKey: 'NIGHT TIME BAZAAR',
  engineName: 'NIGHT TIME BAZAAR Dedicated OC Engine',
  badge: 'NIGHT TIME BAZAAR Multi-L2 OC Engine',
  tradingCols: 6,
  signature: 'Strongest O→O/L2 O→O/C→C/C→O positive momentum + Cold-35 persistence'
};

export const createNightTimeBazaarOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...NIGHT_TIME_BAZAAR_OC_META,
    l2Grid: [0.015, 0.06, 0.2],
    lrGrid: [0.05, 0.035, 0.02],
    decay: 0.9997,
    ewmaHlShort: 180,
    ewmaHlLong: 650,
    enableFreq: true,
    enableMarkov: true,
    enableArith: true,
    enableCold35: true,
    enableInteractions: true
  });
