// Single source of truth for Jwala's "What's New" Update Changelog.
// Used by:
//  1) scripts/build_ota_bundle.mjs -> embeds `title` & `changes` into ota-version.json (shown BEFORE updating)
//  2) App.jsx WhatsNewModal -> pops up automatically on screen AFTER updating to a new version
//  3) Navbar version badge -> lets anyone reopen the changelog anytime

export const CURRENT_RELEASE = {
  version: '2.7.2',
  date: '02 Jan 2027',
  title: 'Double-Total ±1 Pattern Card (Kalyan, Kalyan Night, Main Bazar & Milan Night)',
  changes: [
    {
      tag: 'NEW',
      text: 'Added Double-Total ±1 Pattern card right below Top-2 Totals for KALYAN, KALYAN NIGHT, MAIN BAZAR & MILAN NIGHT (Yesterday Total → ×2 → +1/-1 & Cuts in big bold digits).'
    },
    {
      tag: 'PRO',
      text: 'Automatically skips market holidays & leave days (e.g. Fri→Mon or Sat→Mon) so the calculation always uses the real previous completed bracket.'
    },
    {
      tag: 'AI',
      text: 'All 39 Core + Extra charts (including Bahubali, Pushpa, Raja-Rani, Madhur, Supreme, Maharani & Raatrani) now stay auto-synced every 30 minutes.'
    }
  ]
};
