// Dedicated Per-Market Open/Close Engine: MADHUR NIGHT
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const MADHUR_NIGHT_OC_META = {
  marketKey: 'MADHUR NIGHT',
  engineName: 'MADHUR NIGHT Dedicated OC Engine',
  badge: 'MADHUR NIGHT Multi-L2 OC Engine',
  tradingCols: 6,
  signature: 'L1 & Mon Close anti-repeat + Same-Week Close suppression & After-Double guard'
};

export const createMadhurNightOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...MADHUR_NIGHT_OC_META,
    l2Grid: [0.02, 0.08, 0.25],
    lrGrid: [0.04, 0.03, 0.02],
    decay: 0.9997,
    ewmaHlShort: 200,
    ewmaHlLong: 700,
    enableFreq: true,
    enableMarkov: true,
    enableArith: true,
    enableCold35: true,
    enableInteractions: true
  });
