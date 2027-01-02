// Single source of truth for Jwala's "What's New" Update Changelog.
// Used by:
//  1) scripts/build_ota_bundle.mjs -> embeds `title` & `changes` into ota-version.json (shown BEFORE updating)
//  2) App.jsx WhatsNewModal -> pops up automatically on screen AFTER updating to a new version
//  3) Navbar version badge -> lets anyone reopen the changelog anytime

export const CURRENT_RELEASE = {
  version: '2.7.6',
  date: '02 Jan 2027',
  title: 'Top-6 O/C-Linked Jodis + Active-Cycle Gap 11–60 Boost + JODI SHARP',
  changes: [
    {
      tag: 'PRO',
      text: 'Upgraded all engines, Predictor (clean 3×2 / 2×3 grid), Best Markets, Testing Results & Telegram to Pure Top-6 O/C-Linked Jodis — sharper, cleaner 6-number picks with higher per-Jodi efficiency!'
    },
    {
      tag: 'AI',
      text: 'Added verified Active-Cycle Jodi Gap 11–60 (+10%) boost inside the 3×3 O×C box — proven across 23,250 draws (+72 exact Top-6 hits, +12 #1 hits), lifting Last 50D exact Top-6 pass to 9.94% (154/1550, 1.66× random)!'
    },
    {
      tag: 'NEW',
      text: 'Kept 🎯 JODI SHARP (Top-20% O×C Concentration) badge & 1-tap filter across Predictor, Best Markets, Testing Results & Telegram — Sharp setups hit 13.9% (51/367, 2.32× random!) exact Top-6 pass on Last 50D.'
    }
  ]
};
