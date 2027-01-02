// Single source of truth for Jwala's "What's New" Update Changelog.
// Used by:
//  1) scripts/build_ota_bundle.mjs -> embeds `title` & `changes` into ota-version.json (shown BEFORE updating)
//  2) App.jsx WhatsNewModal -> pops up automatically on screen AFTER updating to a new version
//  3) Navbar version badge -> lets anyone reopen the changelog anytime

export const CURRENT_RELEASE = {
  version: '2.7.4',
  date: '02 Jan 2027',
  title: 'O/C-Linked Top-3×Top-3 Top-8 Jodi Engine Upgrade (+38% 50D Pass Boost)',
  changes: [
    {
      tag: 'PRO',
      text: 'Upgraded Top-8 Jodi ranking to directly link Top-3 Opens × Top-3 Closes (3×3 grid → best 8 via Open×Close, Same-Day Double/Cut & Top-2 Totals), cutting noisy lag-EMA & pair-coupling drift.'
    },
    {
      tag: 'AI',
      text: 'Strictly causal walk-forward verified across 7,750 draws (31 charts × 250D): Last-50D Top-8 Exact Pass jumped from 146/1550 (9.42%) → 201/1550 (12.97%, +37.7% relative boost) with higher #1 Hit & 8-Fam rates!'
    },
    {
      tag: 'NEW',
      text: 'Synced across Jodi Predictor, Best Markets, 50D Testing Results, Anti-Reversal Audit & Telegram Top-8 Jodi snapshots automatically.'
    }
  ]
};
