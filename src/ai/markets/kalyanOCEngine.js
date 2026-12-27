// Dedicated Per-Market Open/Close Engine: KALYAN
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const KALYAN_OC_META = {
  marketKey: 'KALYAN',
  engineName: 'KALYAN Dedicated OC Engine',
  badge: 'KALYAN Multi-L2 OC Engine',
  tradingCols: 6,
  signature: 'L1/L2 O→O carry, L2 CC→C, Wk6 cut-C & Mon/Diag-L1 C→O anti-repeat'
};

export const createKalyanOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...KALYAN_OC_META,
    l2Grid: [0.02, 0.08, 0.25],
    lrGrid: [0.04, 0.03, 0.02],
    decay: 0.9997,
    ewmaHlShort: 220,
    ewmaHlLong: 750,
    enableFreq: true,
    enableMarkov: true,
    enableArith: true,
    enableCold35: true,
    enableInteractions: true
  });
