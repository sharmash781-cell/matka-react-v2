// Dedicated Per-Market Open/Close Engine: STAR TARA MORNING
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const STAR_TARA_MORNING_OC_META = {
  marketKey: 'STAR TARA MORNING',
  engineName: 'STAR TARA MORNING Dedicated OC Engine',
  badge: 'STAR TARA MORNING Multi-L2 OC Engine',
  tradingCols: 7,
  signature: 'Strong Wk1/L7/L6 Open anti-repeat + Close frequency persistence'
};

export const createStarTaraMorningOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...STAR_TARA_MORNING_OC_META,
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
