// Public client-side configuration for Jwala Multi-Device Control.
// Uses only the safe publishable key (sb_publishable_*); zero secrets or passwords live here.
export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://acvhdizilunudgfymadb.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_BzA5Jjab0usbWfu-muDTgA_RMPbPNGg';

export const JWALA_APP_VERSION = '2.3.1';

export const OTA_MANIFEST_URL =
  'https://sharmash781-cell.github.io/matka-react-v2/ota-version.json';
