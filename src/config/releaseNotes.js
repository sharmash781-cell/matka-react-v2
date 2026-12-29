// Single source of truth for Jwala's "What's New" Update Changelog.
// Used by:
//  1) scripts/build_ota_bundle.mjs -> embeds `title` & `changes` into ota-version.json (shown BEFORE updating)
//  2) App.jsx WhatsNewModal -> pops up automatically on screen AFTER updating to a new version
//  3) Navbar version badge -> lets anyone reopen the changelog anytime

export const CURRENT_RELEASE = {
  version: '2.7.1',
  date: '30 Dec 2026',
  title: 'Super Clean Mobile AI & Find UI + Fit-to-Screen Charts',
  changes: [
    {
      tag: 'UI',
      text: 'Brand-new Super Clean Mobile AI Studio — sleek dark theme, single-row header, 3 clean tabs (Patterns, Analyze, Visual / Draw), swipe pattern cards & collapsible Filter drawer.'
    },
    {
      tag: 'FIX',
      text: 'Fixed Find Mobile Header Overflow — moved Split / Big Chart / Big Chat cleanly onto its own symmetric row below the market bar so the chart fits 100% edge-to-edge with zero right-side cutoff!'
    },
    {
      tag: 'FIX',
      text: 'AI Visual Chart 100% Fit-to-Screen — both 5-day and 7-day Pana & Jodi charts now fit edge-to-edge on phones with ZERO horizontal scroll and crisp DPBoss alignment.'
    },
    {
      tag: 'PRO',
      text: '1-Tap Expand Full Chart button in AI Studio + Zero-Lag Lazy-Loaded Classic 5-Scanners with 0ms LRU caches.'
    }
  ]
};
