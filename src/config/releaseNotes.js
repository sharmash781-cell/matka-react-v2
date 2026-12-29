// Single source of truth for Jwala's "What's New" Update Changelog.
// Used by:
//  1) scripts/build_ota_bundle.mjs -> embeds `title` & `changes` into ota-version.json (shown BEFORE updating)
//  2) App.jsx WhatsNewModal -> pops up automatically on screen AFTER updating to a new version
//  3) Navbar version badge -> lets anyone reopen the changelog anytime

export const CURRENT_RELEASE = {
  version: '2.7.0',
  date: '30 Dec 2026',
  title: 'Saved Patterns, Chart Share, Live Sync & Turbo Startup',
  changes: [
    {
      tag: 'NEW',
      text: 'Saved Patterns Library (⭐ Save) — bookmark your favorite Find formulas in 1 tap and re-run them on any market instantly.'
    },
    {
      tag: 'PRO',
      text: 'Today Trigger Scanner (🔔 Scan Today) — scans all your saved patterns across every market for latest 2-week matches with 1-tap jump!'
    },
    {
      tag: 'DRAW',
      text: '1-Tap Share Marked Chart (📸 Share) — exports a crisp HD PNG of your marked DPBoss chart (circles, dashed lines & hand drawings) straight to WhatsApp/Telegram!'
    },
    {
      tag: 'AI',
      text: 'Live Sync Health Tracker (🟢 Live pill in top bar) — see every market\'s Open/Close status today at a glance with 1-tap live sync.'
    },
    {
      tag: 'UI',
      text: 'Turbo Code-Splitting — lazy-loaded tabs & split vendor/preset chunks for faster startup and smoother mobile performance.'
    }
  ]
};
