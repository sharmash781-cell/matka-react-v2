// Single source of truth for Jwala's "What's New" Update Changelog.
// Used by:
//  1) scripts/build_ota_bundle.mjs -> embeds `title` & `changes` into ota-version.json (shown BEFORE updating)
//  2) App.jsx WhatsNewModal -> pops up automatically on screen AFTER updating to a new version
//  3) Navbar version badge -> lets anyone reopen the changelog anytime

export const CURRENT_RELEASE = {
  version: '2.7.5',
  date: '02 Jan 2027',
  title: 'Top-10 O/C-Linked Jodis + Gap 8-14 Engine Boost + JODI SHARP Filter',
  changes: [
    {
      tag: 'PRO',
      text: 'Upgraded to Top-10 O/C-Linked Jodis (Full Top-3 Opens × Top-3 Closes 9 combos + #1 strongest outside) across Predictor (2×5 / 5×2 grid), Best Markets, 50D Testing Results & Telegram — reaching 15.1% exact (234/1550) & 55.9% Family on Last 50D!'
    },
    {
      tag: 'AI',
      text: 'Added verified Gap 8–14 SweetSpot signal inside the per-market Multi-L2 engine (boosting 7,750-draw Top-10 pass to 1094/7750 = 14.12% & Top-8 to 11.87%).'
    },
    {
      tag: 'NEW',
      text: 'Added 🎯 JODI SHARP (Top 20% O×C Concentration) badge & 1-tap filter in Best Markets, Predictor, Testing Results & Telegram — Sharp setups hit 20.3% (75/370) exact Top-10 pass on Last 50D!'
    }
  ]
};
