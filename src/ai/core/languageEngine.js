/**
 * Unified Multilingual Semantic & Typo Normalization Engine (AI Studio + Find)
 * Pure ES module (works identically in Browser and Node.js evaluation scripts).
 *
 * Covers:
 * - Telugu Unicode script + digits + Tenglish (Telugu in English letters)
 * - Hindi / Hinglish Matka vocabulary
 * - Fast-typing mobile typos & phonetic edit-distance fuzzy correction
 * - User-taught custom glossary (`jwala_user_glossary_v1`) when available
 * - Compound multi-clause command splitting (protects pairs like "connect 69 and 32")
 *
 * Zero API cost, 0ms latency, strictly isolated from locked Predictor modules.
 */

export const USER_GLOSSARY_KEY = 'jwala_user_glossary_v1';

export const loadUserGlossarySafe = () => {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(USER_GLOSSARY_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (_) {
    return {};
  }
};

export const saveUserGlossarySafe = (term, meaning) => {
  const k = String(term || '').toLowerCase().trim();
  const v = String(meaning || '').toLowerCase().trim();
  if (!k || !v) return loadUserGlossarySafe();
  const cur = loadUserGlossarySafe();
  cur[k] = v;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(USER_GLOSSARY_KEY, JSON.stringify(cur));
    }
  } catch (_) {}
  return cur;
};

const TELUGU_DIGITS = ['౦', '౧', '౨', '౩', '౪', '౫', '౬', '౭', '౮', '౯'];

const TELUGU_SCRIPT_REPLACEMENTS = [
  ['సోమవారం', ' mon '],
  ['మంగళవారం', ' tue '],
  ['బుధవారం', ' wed '],
  ['గురువారం', ' thu '],
  ['శుక్రవారం', ' fri '],
  ['శనివారం', ' sat '],
  ['ఆదివారం', ' sun '],
  ['కింద', ' kindha '],
  ['క్రింద', ' kindha '],
  ['పైన', ' paina '],
  ['పక్కన', ' pakkana '],
  ['దగ్గర', ' pakkana '],
  ['చేరువ', ' pakkana '],
  ['తరువాత', ' taruvatha '],
  ['తర్వాత', ' taruvatha '],
  ['ముందు', ' mundu '],
  ['ముందే', ' mundu '],
  ['వారం', ' week '],
  ['వారము', ' week '],
  ['వరుస', ' week '],
  ['పానా', ' pana '],
  ['పన్నా', ' pana '],
  ['రెడ్ జంట', ' red pair '],
  ['ఎరుపు', ' red '],
  ['జోడీ', ' jodi '],
  ['జంట', ' twin '],
  ['అంకె', ' digit '],
  ['ఎన్ని', ' count '],
  ['ఎక్కడ', ' ekkada '],
  ['వచ్చింది', ' vachindi '],
  ['ఏమి', ' em '],
  ['ఏ', ' em '],
  ['మొత్తం', ' total '],
  ['కూడిక', ' total '],
  ['తిరగేసి', ' reverse '],
  ['తిరిగి', ' reverse '],
  ['తిరగి', ' reverse '],
  ['అదే', ' same '],
  ['సమానం', ' same '],
  ['ఒకే', ' same '],
  ['కట్', ' cut '],
  ['వ్యతిరేకం', ' cut '],
  ['తీసేయ్', ' remove '],
  ['చూపించు', ' highlight '],
  ['చూడు', ' chudu '],
  ['రంగు', ' color '],
  ['కలుపు', ' connect '],
  ['గీత', ' line '],
  ['బాణం', ' arrow '],
  ['దీని', ' dani '],
  ['ఈ', ' ee '],
  ['మరియు', ' and '],
  ['ఇంకా', ' and '],
  ['పెద్దది', ' larger '],
  ['చిన్నది', ' smaller '],
  ['ఆకుపచ్చ', ' green '],
  ['నీలం', ' blue '],
  ['పసుపు', ' yellow '],
  ['దాచిపెట్టు', ' hide ']
];

const HINDI_REGEX_MAP = [
  [/\b(somvar|sombaar)\b/gi, 'mon'],
  [/\b(mangalvar|mangalbaar)\b/gi, 'tue'],
  [/\b(budhvar|budhbaar)\b/gi, 'wed'],
  [/\b(guruvar|gurvar|brihaspativar)\b/gi, 'thu'],
  [/\b(shukravar|sukravar|shukra)\b/gi, 'fri'],
  [/\b(shanivar|sanivar)\b/gi, 'sat'],
  [/\b(ravivar|itvar)\b/gi, 'sun'],
  [/\b(niche|neeche|neche|neechey)\b/gi, 'kindha'],
  [/\b(upar|oopar|uppar)\b/gi, 'paina'],
  [/\b(bagal|baju|baaju)\b/gi, 'pakkana'],
  [/\b(pehle|pahle|pehele)\b/gi, 'mundu'],
  [/\b(baad|bad\s*mein|baad\s*mein|agla|agle)\b/gi, 'taruvatha'],
  [/\b(kya\s*aaya|kya\s*aya|kaun\s*aaya)\b/gi, 'em vachindi'],
  [/\b(kitni\s*baar|kitne\s*baar|kitna)\b/gi, 'count'],
  [/\b(kahan|kaha)\b/gi, 'ekkada'],
  [/\b(anke|ankh|ank)\b/gi, 'digit'],
  [/\b(paanalo|panalo)\b/gi, 'pana lo'],
  [/\b(padithe|padindhi|padindi|paddadi)\b/gi, 'unnaya'],
  [/\b(hatao|hatado|nikalo|mita\s*do|mitao)\b/gi, 'remove'],
  [/\b(dikhao|dikhado|batao)\b/gi, 'chudu'],
  [/\b(jodo|jod\s*do|milao)\b/gi, 'connect'],
  [/\b(rang|colour)\b/gi, 'color'],
  [/\b(hara|hare)\b/gi, 'green'],
  [/\b(laal|lal)\b/gi, 'red'],
  [/\b(neela|nila)\b/gi, 'blue'],
  [/\b(peela|pila)\b/gi, 'yellow'],
  [/\b(chhupa|chupa|chupao|chhupao)\b/gi, 'hide'],
  [/\b(bada|bdaa|badi)\b/gi, 'larger'],
  [/\b(chhota|chota|choti)\b/gi, 'smaller'],
  [/\b(sirf|keval)\b/gi, 'only'],
  [/\b(sab|saare|sare)\b/gi, 'all'],
  [/\b(teer)\b/gi, 'arrow'],
  [/\b(lakir|lakeer)\b/gi, 'line'],
  [/\b(beech\s*mein|bich\s*me)\b/gi, 'between']
];

const TYPO_REGEX_MAP = [
  [/\b(cahart|cahrt|chrt)\b/gi, 'chart'],
  [/\b(opne|opn|opeen)\b/gi, 'open'],
  [/\b(clsoe|clse|cloes|clos)\b/gi, 'close'],
  [/\b(fmaily|fami|famly|faml|faimly|kutumbam)\b/gi, 'family'],
  [/\b(totla|toal|tottal|totel|mottam|motham|mothamy|kudika|berij|bereej)\b/gi, 'total'],
  [/\b(pakkna|pakana|pakkane|pakkaney|pakkalo|pakka|pakkanna|daggara|cheruva)\b/gi, 'pakkana'],
  [/\b(kidha|kindh|kindhey|kindane|kinda|krinda|krindha|krindhaa)\b/gi, 'kindha'],
  [/\b(painey|meedha|medha|meeda)\b/gi, 'paina'],
  [/\b(mundhu|mundhey|mundhe|venaka|venuka)\b/gi, 'mundu'],
  [/\b(tarvata|tarwata|tharuwatha|tharvata|tharuvatha|taruvata)\b/gi, 'taruvatha'],
  [/\b(remvoe|rmove|reomve|remov|teesey|tesey|tisey|theesey|tiseyy|teese|tese)\b/gi, 'remove'],
  [/\b(cricle|cirle|circl|gundu|round)\b/gi, 'circle'],
  [/\b(highlite|hilight|hightlight|higlight|hilite|hylight)\b/gi, 'highlight'],
  [/\b(emrald|emerld|emerlad)\b/gi, 'emerald'],
  [/\b(verttical|verticl|verticle|vartical)\b/gi, 'vertical'],
  [/\b(horizntal|horizontl|horizantal)\b/gi, 'horizontal'],
  [/\b(diag|diagnol|diagonl|moola)\b/gi, 'diagonal'],
  [/\b(crss|cros)\b/gi, 'cross'],
  [/\b(arow|arows|arrw|arrws)\b/gi, 'arrow'],
  [/\b(twim|twinn|twinz|janta)\b/gi, 'twin'],
  [/\b(panna|patta|paana|penal|panal)\b/gi, 'pana'],
  [/\b(ekada|ekkda|ekkadaina|ekadaina)\b/gi, 'ekkada'],
  [/\b(unaya|unai|unnai|undha|undhaa|unda|undaa|vachinda|vachindha|ochinda|ochindha|paddada|padinda|paddaya)\b/gi, 'unnaya'],
  [/\b(choodu|chudhu|chupiy|chupettu|chupinchu|chupinchey|choopinchu|chupinchoo)\b/gi, 'chudu'],
  [/\b(palti|falti|ulta|ultha|tirigi|tiragesi|rev)\b/gi, 'reverse'],
  [/\b(theeda|teda|diffrence|differnce|farak|faruk)\b/gi, 'diff'],
  [/\b(madhyalo|madhya|madhyana)\b/gi, 'between'],
  [/\b(adhe|ade|okate|okatey|samanam|malli)\b/gi, 'same'],
  [/\b(repet|repated|reapeted|repaet|repeted)\b/gi, 'repeated'],
  [/\b(erupu|redd)\b/gi, 'red'],
  [/\b(andhulo|dhanlo|danlo|dhantlo|dantlo)\b/gi, 'andulo'],
  [/\b(ekuva|ekkuva|more|most|highest|frequent)\b/gi, 'most'],
  [/\b(takkuva|takuva|less|least|rare|cold)\b/gi, 'least'],
  [/\b(sari|sarlu|times|count|enni)\b/gi, 'count'],
  [/\b(connet|conect|conncet|kalupu)\b/gi, 'connect'],
  [/\b(anni\s*charts|all\s*charts|anni\s*games|all\s*games|all\s*markets)\b/gi, 'all charts'],
  [/\b(somavaramu|somavaram|sombharam|sombharamu)\b/gi, 'mon'],
  [/\b(mangalavaramu|mangalavaram|mangal)\b/gi, 'tue'],
  [/\b(budhavaramu|budhavaram|budhvarm|budha|budh)\b/gi, 'wed'],
  [/\b(guruvaramu|guruvaram|gurvar|guru)\b/gi, 'thu'],
  [/\b(sukravaramu|sukravaram|shukravaram)\b/gi, 'fri'],
  [/\b(sanivaramu|sanivaram|shanivaram|sani)\b/gi, 'sat'],
  [/\b(adivaramu|adivaram|aadivaram|aadi)\b/gi, 'sun']
];

const FUZZY_VOCAB = [
  'highlight', 'connect', 'remove', 'arrow', 'arrows', 'line', 'lines',
  'circle', 'mark', 'hide', 'show', 'only', 'vertical', 'horizontal',
  'diagonal', 'cross', 'repeated', 'exact', 'color', 'change', 'emerald',
  'green', 'cyan', 'blue', 'amber', 'yellow', 'purple', 'pink', 'red',
  'orange', 'larger', 'smaller', 'label', 'right', 'left', 'undo', 'redo',
  'reset', 'restore', 'analyze', 'family', 'total', 'reverse', 'open',
  'close', 'jodi', 'pana', 'pakkana', 'kindha', 'paina', 'taruvatha',
  'mundu', 'between', 'monday', 'tuesday', 'wednesday', 'thursday',
  'friday', 'saturday', 'sunday'
];

const FUZZY_VOCAB_SET = new Set(FUZZY_VOCAB);

/**
 * Standard Levenshtein edit distance (fast, zero allocations beyond two rows).
 */
export const levenshteinDistance = (a = '', b = '') => {
  const s = String(a);
  const t = String(b);
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  let prev = new Int32Array(t.length + 1);
  let cur = new Int32Array(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    cur[0] = i;
    const sc = s.charCodeAt(i - 1);
    for (let j = 1; j <= t.length; j++) {
      const cost = sc === t.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev; prev = cur; cur = tmp;
  }
  return prev[t.length];
};

/**
 * Light phonetic skeleton for Indian English / Tenglish / Hinglish spelling drift.
 * E.g. "faimly" / "phamily" -> "fml", "highlite" / "hilite" -> "hlt".
 */
export const phoneticKey = (word = '') => {
  let w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';
  w = w
    .replace(/ph/g, 'f')
    .replace(/gh/g, 'g')
    .replace(/kh/g, 'k')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/bh/g, 'b')
    .replace(/sh/g, 's')
    .replace(/ck/g, 'k')
    .replace(/([a-z])\1+/g, '$1');
  if (w.length <= 2) return w;
  return w[0] + w.slice(1).replace(/[aeiouyw]/g, '');
};

const FUZZY_PHONETIC_INDEX = new Map();
for (const word of FUZZY_VOCAB) {
  const pk = phoneticKey(word);
  if (!FUZZY_PHONETIC_INDEX.has(pk)) FUZZY_PHONETIC_INDEX.set(pk, word);
}

/**
 * Resolves unseen typo/phonetic tokens only when safe (alpha length >= 5, distance <= 2 or exact phonetic key).
 * Never touches digits, short abbreviations (mon/tue/red/cut/wk), or already-valid words.
 */
export const fuzzyCanonicalizeToken = (tok = '') => {
  if (!tok || tok.length < 5 || !/^[a-z]+$/.test(tok)) return tok;
  if (FUZZY_VOCAB_SET.has(tok)) return tok;

  // Avoid rewriting common chart/English words unrelated to commands
  const skip = new Set([
    'chart', 'charts', 'market', 'markets', 'kalyan', 'sridevi', 'milan',
    'bazar', 'bazaar', 'night', 'morning', 'karnataka', 'rajadhani',
    'maharani', 'digit', 'digits', 'numbers', 'number', 'pattern', 'patterns',
    'repeat', 'repeats', 'bracket', 'brackets', 'check', 'select', 'selected',
    'filter', 'clear', 'clean', 'delete', 'paint', 'move', 'shift', 'scale',
    'zoom', 'bigger', 'compact', 'normal', 'value', 'values', 'white',
    'single', 'double', 'triple', 'motor', 'cycle', 'patti', 'sangam',
    'latest', 'first', 'second', 'third', 'today', 'yesterday', 'tomorrow',
    'count', 'where', 'which', 'about', 'after', 'before', 'every', 'other',
    'above', 'below', 'under', 'there', 'their', 'these', 'those', 'table',
    'month', 'weeks', 'close', 'opens', 'jodis', 'panas', 'makes', 'shows'
  ]);
  if (skip.has(tok)) return tok;

  const pk = phoneticKey(tok);
  if (pk.length >= 3 && FUZZY_PHONETIC_INDEX.has(pk)) {
    const candidate = FUZZY_PHONETIC_INDEX.get(pk);
    if (levenshteinDistance(tok, candidate) <= 2) return candidate;
  }

  let best = tok;
  let bestDist = 3;
  for (const word of FUZZY_VOCAB) {
    if (Math.abs(word.length - tok.length) > 2) continue;
    const maxAllowed = word.length >= 7 ? 2 : 1;
    const d = levenshteinDistance(tok, word);
    if (d <= maxAllowed && d < bestDist) {
      bestDist = d;
      best = word;
    }
  }
  return best;
};

/**
 * Main shared multilingual normalizer.
 * Safe in both Browser and Node.js.
 */
export const normalizeMultilingualText = (text = '', options = {}) => {
  const { userGlossary = null, enableFuzzy = true } = options;
  let s = String(text || '').toLowerCase().trim();
  if (!s) return '';

  // 1. User-taught glossary first (domain overrides)
  const gloss = userGlossary && typeof userGlossary === 'object' ? userGlossary : loadUserGlossarySafe();
  for (const [term, meaning] of Object.entries(gloss)) {
    if (!term || !meaning) continue;
    try {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), meaning);
    } catch (_) {}
  }

  // 2. Telugu Unicode digits & script terms
  for (let idx = 0; idx < TELUGU_DIGITS.length; idx++) {
    if (s.includes(TELUGU_DIGITS[idx])) s = s.replaceAll(TELUGU_DIGITS[idx], String(idx));
  }
  for (const [te, rep] of TELUGU_SCRIPT_REPLACEMENTS) {
    if (s.includes(te)) s = s.replaceAll(te, rep);
  }

  // 3. Hindi / Hinglish terms
  for (const [re, rep] of HINDI_REGEX_MAP) {
    s = s.replace(re, rep);
  }

  // 4. Common mobile typos & Tenglish variants
  for (const [re, rep] of TYPO_REGEX_MAP) {
    s = s.replace(re, rep);
  }

  // 5. Spoken single-digit words (Telugu + English + Hindi) near Matka keywords
  const wordDigits = [
    ['zero|sunna|shunya', '0'],
    ['one|okati|oka|ek', '1'],
    ['two|rendu|do', '2'],
    ['three|moodu|mudu|teen', '3'],
    ['four|nalugu|naalugu|char|chaar', '4'],
    ['five|aidu|ayidu|paanch|panch', '5'],
    ['six|aaru|aru|chhe', '6'],
    ['seven|edu|yedu|saat', '7'],
    ['eight|enimidi|yenimidi|aath', '8'],
    ['nine|tommidi|thommidi|nau', '9']
  ];
  for (const [pat, dig] of wordDigits) {
    s = s.replace(new RegExp(`\\b(?:${pat})\\b(?=\\s*(?:total|open|close|diff|gap|up|down|day|week))`, 'g'), dig);
    s = s.replace(new RegExp(`(?<=\\b(?:total|open|close|diff|gap)\\s*)(?:${pat})\\b`, 'g'), dig);
  }

  // 6. Merge spaced 2-digit numbers like "5 4" when followed by Matka terms
  s = s.replace(
    /\b(\d)\s+(\d)\b(?=\s*(?:lo|ki|ni|ko|open|close|pana|jodi|circle|mark|family|cut|reverse|ekkada|unnaya|scan|connect|line|pakkana|kindha|paina|next|remove|chudu))/g,
    '$1$2'
  );

  // 7. Optional phonetic + edit-distance cleanup for unseen typos
  if (enableFuzzy) {
    s = s
      .split(/\s+/)
      .map((tok) => fuzzyCanonicalizeToken(tok))
      .join(' ');
  }

  return s.replace(/\s+/g, ' ').trim();
};

/**
 * Splits compound multi-step natural language commands into ordered atomic clauses.
 * Protects internal pair expressions like:
 *   - "connect 69 and 32"
 *   - "draw line between Wk 90 Wed and Wk 91 Tue"
 *   - "draw arrow from 12 to 45"
 * Splits on:
 *   - "," / ";" / "+"
 *   - "then" / "also" / "after that" / "next"
 *   - "and" (only when NOT joining two numbers/coordinates inside a connect/between clause)
 *   - Telugu/Hindi connectors: "chesi" / "taruvatha" / "mariyu" / "inkaa" / "aur" / "phir"
 */
export const splitCompoundCommand = (rawText = '') => {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return [];

  // Mask protected "and" inside "connect X and Y" / "between X and Y" / "link X and Y"
  let masked = cleaned
    .replace(
      /\b((?:connect|link|between|draw\s+(?:a\s+)?(?:line|arrow)\s+between)\s+[^,;]+?)\s+and\s+/gi,
      '$1 __PAIR_AND__ '
    )
    .replace(/\b(\d{1,3})\s+and\s+(\d{1,3})\b/gi, '$1 __PAIR_AND__ $2');

  // Split on explicit delimiters and multilingual connectors
  const parts = masked
    .split(/\s*(?:,|;|\b(?:then|also|after\s+that|and\s+then|chesi|cheyandi\s+mariyu|mariyu|inkaa|taruvatha|aur|phir)\b|\band\b)\s*/i)
    .map((p) => p.replace(/__PAIR_AND__/g, 'and').trim())
    .filter((p) => p.length > 0);

  // Clean trailing Telugu polite verb suffixes that act as separators ("highlight 69 chesi" -> "highlight 69")
  return parts.map((p) => p.replace(/\s+\b(?:chey|cheyyi|cheyandi|pettu|pettandi|kottu|karo|kardo)\s*$/i, '').trim()).filter(Boolean);
};

/**
 * Normalizes a visual/chat command specifically for AI Studio's English rule parser.
 * Maps Telugu/Hindi visual intent phrases into clean canonical English actions.
 */
export const translateVisualCommandToCanonical = (rawText = '', options = {}) => {
  let s = normalizeMultilingualText(rawText, options);
  if (!s) return '';

  // Map Telugu/Hindi action verbs into canonical English visual commands
  s = s
    .replace(/\b(?:gundu|circle)\s+(?:pettu|vey|veyyi|chey|chudu)\b/g, 'circle')
    .replace(/\b(\d{2,3})\s+(?:highlight|circle|mark)\b/g, '$2 $1')
    .replace(/\b(\d{2,3})\s+chudu\b/g, 'highlight $1')
    .replace(/\b(\d{2,3})\s+(?:paina\s+)?(?:circle|mark)\b/g, 'circle $1')
    .replace(/\b(?:color|rang)\s+(\w+)\s+(?:pettu|chey|change|set)\b/g, 'change color to $1')
    .replace(/\b(\w+)\s+color\s+(?:pettu|chey|set|make)\b/g, 'change color to $1')
    .replace(/\b(arrow|arrows|line|lines|repeated)\s+(?:remove|hide)\b/g, 'remove $1')
    .replace(/\b(vertical|horizontal|diagonal|cross|one[\s-]?down|one[\s-]?up)\s+(?:only|matram|chudu)\b/g, 'show only $1')
    .replace(/\bmatram\b/g, 'only')
    .replace(/\b(?:anni|sab)\s+(?:patterns?|chudu)\b/g, 'show all patterns')
    .replace(/\b(?:label|text)\s+(right|left|up|down)\s+(?:pettu|move|jargu)\b/g, 'move label $1');

  return s.replace(/\s+/g, ' ').trim();
};
