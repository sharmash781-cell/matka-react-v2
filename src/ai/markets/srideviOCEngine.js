// Dedicated Per-Market Open/Close Engine: SRIDEVI
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const SRIDEVI_OC_META = {
  marketKey: 'SRIDEVI',
  engineName: 'SRIDEVI Dedicated OC Engine',
  badge: 'SRIDEVI Dedicated OC + Jodi Engine',
  tradingCols: 7,
  signature: 'Strong L1/L2 O→O repeat, same-parity Open carry, L4 O→C & Wk1 cut-C guard'
};

export const createSrideviOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...SRIDEVI_OC_META,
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
