// Dedicated Per-Market Open/Close Engine: KALYAN NIGHT
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const KALYAN_NIGHT_OC_META = {
  marketKey: 'KALYAN NIGHT',
  engineName: 'KALYAN NIGHT Dedicated OC Engine',
  badge: 'KALYAN NIGHT Multi-L2 OC Engine',
  tradingCols: 5,
  signature: 'Persistent Open frequency + L1/L2 O→O & Mon C→O carry'
};

export const createKalyanNightOCEngine = () =>
  createPerMarketOpenCloseEngine({
    ...KALYAN_NIGHT_OC_META,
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
