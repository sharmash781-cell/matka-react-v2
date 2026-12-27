// Dedicated Per-Market Open/Close Engine: MILAN DAYY
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const MILAN_DAYY_OC_META = {
  marketKey: 'MILAN DAYY',
  engineName: 'MILAN DAYY Dedicated OC Engine',
  badge: 'MILAN DAYY Multi-L2 OC Engine',
  tradingCols: 6,
  signature: 'Mild L1 O→O carry, L1 C→C & L9 anti-repeat; auto-shrinks noisy digit bias'
};

export const createMilanDayyOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...MILAN_DAYY_OC_META,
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
