// Dedicated Per-Market Open/Close Engine: SITA NIGHT
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const SITA_NIGHT_OC_META = {
  marketKey: 'SITA NIGHT',
  engineName: 'SITA NIGHT Dedicated OC Engine',
  badge: 'SITA NIGHT Multi-L2 OC Engine',
  tradingCols: 7,
  signature: 'Strong L1/L6/L7/Wk1/Diag-R1 anti-repeat across both Open & Close'
};

export const createSitaNightOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...SITA_NIGHT_OC_META,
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
