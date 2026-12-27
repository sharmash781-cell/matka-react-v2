// Isolated Per-Chart Adaptive Open/Close Engine for extra & custom charts
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const createGenericMarketOCEngine = (marketKey = 'CUSTOM', cols = 7) =>
  createPerMarketOpenCloseEngine({
    marketKey,
    engineName: `${marketKey} Dedicated OC Engine`,
    badge: `${marketKey} Multi-L2 OC Engine`,
    tradingCols: cols,
    signature: 'Isolated online Multi-L2 Open/Close learning strictly from this chart history',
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
