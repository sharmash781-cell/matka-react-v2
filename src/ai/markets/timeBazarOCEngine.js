// Dedicated Per-Market Open/Close Engine: TIME BAZAR
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const TIME_BAZAR_OC_META = {
  marketKey: 'TIME BAZAR',
  engineName: 'TIME BAZAR Dedicated OC Engine',
  badge: 'TIME BAZAR Multi-L2 OC Engine',
  tradingCols: 6,
  signature: 'Strong Close anti-repeat (L1/L2/L3/L5/L7 + Mon + Same-Wk C) & L6 cut-O guard'
};

export const createTimeBazarOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...TIME_BAZAR_OC_META,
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
