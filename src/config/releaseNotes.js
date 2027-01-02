// Single source of truth for Jwala's "What's New" Update Changelog.
// Used by:
//  1) scripts/build_ota_bundle.mjs -> embeds `title` & `changes` into ota-version.json (shown BEFORE updating)
//  2) App.jsx WhatsNewModal -> pops up automatically on screen AFTER updating to a new version
//  3) Navbar version badge -> lets anyone reopen the changelog anytime

export const CURRENT_RELEASE = {
  version: '2.7.3',
  date: '02 Jan 2027',
  title: 'Top 8 Jodis Across All Engines, Best Markets, Testing & Telegram',
  changes: [
    {
      tag: 'PRO',
      text: 'Upgraded Top 3 Jodis → Top 8 Position-Strict Jodis across EVERY Jodi engine, Predictor screen (clean 2×4 mobile / 4×2 desktop grid), Copy button & Anti-Reversal Audit.'
    },
    {
      tag: 'AI',
      text: 'Best Markets & 50D Testing Results now display and audit all Top-8 Jodis (with exact, reverse & family hit tracking).'
    },
    {
      tag: 'NEW',
      text: 'Telegram Bot & Live Open/Close Alerts now show all Top 8 Jodis automatically across all 31 markets!'
    }
  ]
};
