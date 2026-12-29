// Single source of truth for Jwala's "What's New" Update Changelog.
// Used by:
//  1) scripts/build_ota_bundle.mjs -> embeds `title` & `changes` into ota-version.json (shown BEFORE updating)
//  2) App.jsx WhatsNewModal -> pops up automatically on screen AFTER updating to a new version
//  3) Navbar version badge -> lets anyone reopen the changelog anytime

export const CURRENT_RELEASE = {
  version: '2.6.5',
  date: '29 Dec 2026',
  title: 'Smart Find AI Studio + Update Changelog',
  changes: [
    {
      tag: 'NEW',
      text: 'Auto "What\'s New" Popup — every time you update Jwala, a clear list of new features & fixes appears on screen!'
    },
    {
      tag: 'AI',
      text: 'Smart Find Chat (Tenglish, Telugu, Hindi & English) — understands step-by-step follow-ups like "08 family pakkana 3 total chudu" -> "I mean next day ney chudu" -> "53 remove chey".'
    },
    {
      tag: 'MATH',
      text: 'Cross-Day Arithmetic Equations — ask "tuesday open plus friday close becomes 8", "tuesday open friday close kalipithey 8 ayyindha", or "tue open + fri close = sat open" with automatic chart proofs.'
    },
    {
      tag: 'DRAW',
      text: 'Zero-Lag 60fps Chart Drawing Studio — Pen, Circle, Line, Arrow, Eraser, Undo/Redo, Recolor, and "Scan Drawn" on the locked DPBoss chart.'
    },
    {
      tag: 'PRO',
      text: 'Full Matka Domain Engine — SP/DP/TP Pana scan, 8-Panna Family, Motor & Cycle Patti, Interval Analyzer, Between A & B, Repeated Jodi/Pana, Voice Mic, and optional Live AI Brain (Gemini/Groq).'
    },
    {
      tag: 'UI',
      text: 'Fit-to-screen mobile DPBoss Pana & Jodi charts (zero horizontal scroll, 0px bottom gap) + 8 extra upcoming week rows below the latest week.'
    }
  ]
};
