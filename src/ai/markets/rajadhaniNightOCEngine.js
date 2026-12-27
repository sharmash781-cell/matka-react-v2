// Dedicated Per-Market Open/Close Engine: RAJADHANI NIGHT
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const RAJADHANI_NIGHT_OC_META = {
  marketKey: 'RAJADHANI NIGHT',
  engineName: 'RAJADHANI NIGHT Dedicated OC Engine',
  badge: 'RAJADHANI NIGHT Multi-L2 OC Engine',
  tradingCols: 5,
  signature: 'Strong L1/L4/L6/Diag-L1/Diag-R1 Close anti-repeat + cut-+T bounce'
};

export const createRajadhaniNightOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...RAJADHANI_NIGHT_OC_META,
    l2Grid: [0.015, 0.06, 0.2],
    lrGrid: [0.045, 0.03, 0.02],
    decay: 0.9997,
    ewmaHlShort: 200,
    ewmaHlLong: 700,
    enableFreq: true,
    enableMarkov: true,
    enableArith: true,
    enableCold35: true,
    enableInteractions: true
  });
