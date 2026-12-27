// Dedicated Per-Market Open/Close Engine: SRIDEVI NIGHT
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const SRIDEVI_NIGHT_OC_META = {
  marketKey: 'SRIDEVI NIGHT',
  engineName: 'SRIDEVI NIGHT Dedicated OC Engine',
  badge: 'SRIDEVI NIGHT Multi-L2 OC Engine',
  tradingCols: 7,
  signature: 'Strong L6/Diag-R1/Mon/L1 C→O anti-repeat + persistent O/C frequency skew'
};

export const createSrideviNightOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...SRIDEVI_NIGHT_OC_META,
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
