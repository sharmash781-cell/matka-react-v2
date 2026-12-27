// Dedicated Per-Market Open/Close Engine: MILAN NIGHTT
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const MILAN_NIGHTT_OC_META = {
  marketKey: 'MILAN NIGHTT',
  engineName: 'MILAN NIGHTT Dedicated OC Engine',
  badge: 'MILAN NIGHTT Multi-L2 OC Engine',
  tradingCols: 6,
  signature: 'Persistent Close frequency + Mon O→C & L10/L12 anti-repeat; auto-shrinks noise'
};

export const createMilanNighttOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...MILAN_NIGHTT_OC_META,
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
