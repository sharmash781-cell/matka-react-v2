// Dedicated Per-Market Open/Close Engine: SRIDEVI
import { createPerMarketOpenCloseEngine } from './marketOpenCloseCore.js';

export const SRIDEVI_OC_META = {
  marketKey: 'SRIDEVI',
  engineName: 'SRIDEVI Dedicated OC Engine',
  badge: 'SRIDEVI Dedicated OC + Jodi Engine',
  tradingCols: 7,
  signature: 'L1/L2 O→O repeat, same-parity Open carry, L4 O→C, Wk1 cut-C + User Mon(+T)→Sat Close'
};

// Single user-submitted SRIDEVI pattern (strictly causal & self-weighted):
// Same-week Monday +Total (exact & cut) -> Saturday Close (24.4% across 447w, z=+2.32;
// Half 1: 26.0%, Half 2: 22.8%, Last 100w: 26.5%, Last 50w: 25.0%).
const SRIDEVI_MON_TOTAL_SAT_PATTERNS = [
  {
    label: 'User Mon(+T)→Sat C',
    evalMask: (hist, gIdx, maxR, cols, targetIdx, targetR, targetC, isOpen) => {
      if (isOpen || targetC !== 5 || targetR < 0 || targetR > maxR) return 0;
      const gi = gIdx[targetR * cols];
      if (gi < 0 || gi >= targetIdx) return 0;
      const mon = hist[gi];
      if (!mon || mon.o === null || mon.cl === null || mon.o === undefined || mon.cl === undefined) return 0;
      return 1 << ((mon.o + mon.cl) % 10);
    }
  },
  {
    label: 'User Mon(+T Cut)→Sat C',
    evalMask: (hist, gIdx, maxR, cols, targetIdx, targetR, targetC, isOpen) => {
      if (isOpen || targetC !== 5 || targetR < 0 || targetR > maxR) return 0;
      const gi = gIdx[targetR * cols];
      if (gi < 0 || gi >= targetIdx) return 0;
      const mon = hist[gi];
      if (!mon || mon.o === null || mon.cl === null || mon.o === undefined || mon.cl === undefined) return 0;
      return 1 << (((mon.o + mon.cl) + 5) % 10);
    }
  }
];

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
    enableInteractions: true,
    customPatterns: SRIDEVI_MON_TOTAL_SAT_PATTERNS
  });
