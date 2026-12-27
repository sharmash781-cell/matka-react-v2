// Dedicated Per-Market Open/Close Engine: MAIN BAZAR
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const MAIN_BAZAR_OC_META = {
  marketKey: 'MAIN BAZAR',
  engineName: 'MAIN BAZAR Dedicated OC Engine',
  badge: 'MAIN BAZAR Multi-L2 OC Engine',
  tradingCols: 5,
  signature: 'Mean-reverting frequencies (strong L2 safety), L1 O→O momentum & L6 cut-O/L1 +T Close guard'
};

export const createMainBazarOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...MAIN_BAZAR_OC_META,
    l2Grid: [0.02, 0.08, 0.25],
    lrGrid: [0.04, 0.03, 0.02],
    decay: 0.9996,
    ewmaHlShort: 200,
    ewmaHlLong: 700,
    enableFreq: true,
    enableMarkov: true,
    enableArith: true,
    enableCold35: true,
    enableInteractions: true
  });
