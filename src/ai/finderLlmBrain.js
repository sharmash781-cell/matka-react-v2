/**
 * Provider-Independent Real LLM Brain for Jwala Smart Find
 * Supports:
 * - Google Gemini (gemini-2.5-flash — free tier via Google AI Studio)
 * - Groq (llama-3.3-70b-versatile — ultra-fast)
 * - OpenAI (gpt-4o-mini)
 *
 * Security: API keys are NEVER hardcoded. Stored strictly in the user's own browser localStorage.
 * Accuracy: LLM acts as the multilingual NLU / Reasoning Brain (Telugu, Tenglish, Hindi, English, Voice),
 *           returning a strict JSON Action Plan that runs through Jwala's deterministic chart executor
 *           so row numbers, dates, panals, circles, and lines are ALWAYS 100% mathematically exact!
 */
import { describeRecipe, executeStructuredPlan, processFinderChat } from './finderChatEngine';

const STORAGE_KEY = 'jwala_llm_brain_cfg_v1';

export const LLM_PROVIDERS = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini (Free Key)',
    defaultModel: 'gemini-2.5-flash',
    hint: 'Get free key at aistudio.google.com/apikey'
  },
  groq: {
    id: 'groq',
    name: 'Groq (Ultra-Fast Free)',
    defaultModel: 'llama-3.3-70b-versatile',
    hint: 'Get free key at console.groq.com/keys'
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    hint: 'Use your OpenAI API key (sk-...)'
  }
};

export const loadLlmConfig = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: false, provider: 'gemini', apiKey: '', model: 'gemini-2.5-flash' };
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled && parsed.apiKey),
      provider: LLM_PROVIDERS[parsed.provider] ? parsed.provider : 'gemini',
      apiKey: (parsed.apiKey || '').trim(),
      model: (parsed.model || LLM_PROVIDERS[parsed.provider]?.defaultModel || 'gemini-2.5-flash').trim()
    };
  } catch (_) {
    return { enabled: false, provider: 'gemini', apiKey: '', model: 'gemini-2.5-flash' };
  }
};

export const saveLlmConfig = (cfg) => {
  try {
    const clean = {
      enabled: Boolean(cfg.enabled && (cfg.apiKey || '').trim()),
      provider: LLM_PROVIDERS[cfg.provider] ? cfg.provider : 'gemini',
      apiKey: (cfg.apiKey || '').trim(),
      model: (cfg.model || LLM_PROVIDERS[cfg.provider]?.defaultModel || 'gemini-2.5-flash').trim()
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    return clean;
  } catch (_) {
    return cfg;
  }
};

const SYSTEM_PROMPT = `You are Jwala's intelligent, friendly Matka Chart AI Assistant ("bro" tone).
Understand natural Telugu, Tenglish (Telugu written in English letters), Hindi, Hinglish, English, voice-to-text, incomplete follow-ups, and pronoun references ("this", "that", "it", "dani pakkana", "I mean next day ney chudu", "make it blue", "53 remove chey", "explain 123" -> "what is its second digit?").

MATKA DOMAIN KNOWLEDGE:
- Ank: Single digit (0-9). Panna/Patti (Panel): 3 digits in canonical Matka order (1<2<3<4<5<6<7<8<9<0); sum of 3 digits mod 10 = Ank.
- Single Panna (SP): 3 unique digits (120 total). Double Panna (DP): 2 repeated digits (90 total). Triple Panna (TP): 3 identical digits 000..999 (10 total).
- Panna Family: Up to 8 canonical Pannas formed by Cut (+5 mod 10) on any subset of the 3 digits.
- Jodi (Bracket): 2-digit number (Open Ank + Close Ank). Berij (Plus Total) = (O+C)%10. Farak (Diff) = (C-O+10)%10. Cut/Opposite pairs: 0<->5, 1<->6, 2<->7, 3<->8, 4<->9.
- Red Jodi: Twin (00..99) or Cut pair (05, 50, 16, 61, 27, 72, 38, 83, 49, 94).
- Motor Patti: All SP/DP combinations from 4-7 digits. Cycle Patti: All 10 Pannas containing a 2-digit pair.
- Half Sangam = Open Panna + Close Ank (or Open Ank + Close Panna). Full Sangam = Open Panna + Close Panna.
- Responsible boundary: Be honest that historical chart analysis cannot guarantee future random outcomes; never fabricate historical rows.

IMPORTANT RULES:
1. Always reply in friendly English + Tenglish (STRICTLY English script letters only — NEVER use Telugu or Hindi Unicode characters!).
2. NEVER invent or guess chart row numbers yourself — instead output a structured JSON Action Plan so Jwala's deterministic chart engine computes the exact rows, dates, circles, and lines!
3. Maintain multi-turn context using the conversation history and active session recipe provided.
4. Output ONLY valid JSON matching this exact schema:
{
  "action": "search_chain" | "arithmetic_eq" | "extend_next" | "remove_selective" | "remove_lines" | "recolor" | "clear" | "undo" | "redo" | "chat_only",
  "reply": "Short friendly Tenglish+English confirmation or answer (English letters only, no markdown asterisks)",
  "equationText": "canonical equation string ONLY for action=arithmetic_eq, e.g. 'tue open + fri close = 8' or 'mon open + thu close = next week mon open'",
  "market": "optional market name if user asked to switch market, else null",
  "usePana": false,
  "connectLines": false,
  "colorHex": "#3b82f6 (only for action=recolor)",
  "rel": "next_day | prev_day | adjacent | below | above | cross (only for extend_next)",
  "gap": 0,
  "limit": null,
  "removeRowNum": null,
  "removeCondition": null,
  "steps": [
    {
      "rel": "next_day | prev_day | adjacent | below | above | cross (omit on step 0)",
      "gap": 0,
      "cond": {
        "type": "jodi | family | cut | reverse | total | diff | open | close | twin | red | pana3 | panaFamily | panaType | day_only",
        "jodi": "08 (2 digits for jodi/family/cut/reverse)",
        "digit": 3,
        "pana": "148 (3 digits for pana3)",
        "kind": "SP | DP | TP (only for panaType)",
        "dayCol": null,
        "targetPart": "jodi | openPana | closePana"
      }
    }
  ],
  "followUps": ["2-3 short Tenglish follow-up chip suggestions"]
}

Examples:
- "08 family pakkana 3 total chudu" -> action:"search_chain", steps:[{cond:{type:"family",jodi:"08"}}, {rel:"adjacent",gap:0,cond:{type:"total",digit:3}}]
- Follow-up "I mean next day ney chudu" -> action:"search_chain", steps:[{cond:{type:"family",jodi:"08"}}, {rel:"next_day",gap:0,cond:{type:"total",digit:3}}]
- "Eppudu 16 Kindha 03 unnaya" -> action:"search_chain", steps:[{cond:{type:"jodi",jodi:"16"}}, {rel:"below",gap:0,cond:{type:"jodi",jodi:"03"}}]
- "make it green" -> action:"recolor", colorHex:"#10b981"
- "53 remove chey" -> action:"remove_selective", removeCondition:{type:"jodi",jodi:"53"}
- "tuesday open plus friday close becomes 8" / "tue open fri close kalipithey 8 ayyindha" -> action:"arithmetic_eq", equationText:"tue open + fri close = 8"
- "next day em vachindi?" -> action:"extend_next", rel:"next_day", gap:0
`;

const buildUserContextPrompt = ({ message, activeChartKey, session, recentMessages, availableMarkets }) => {
  const hist = (recentMessages || [])
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'Bot'}: ${m.text}`)
    .join('\n');

  const sessSummary = session?.recipe
    ? `Active Session: chart="${session.chartKey}", recipe="${describeRecipe(session.recipe)}", steps=${JSON.stringify(session.recipe.steps.map((s) => ({ rel: s.rel, gap: s.gap, cond: { type: s.cond?.type, jodi: s.cond?.jodi, digit: s.cond?.digit, pana: s.cond?.pana, dayCol: s.cond?.dayCol, targetPart: s.cond?.targetPart } })))}, matches=${session.chains?.length || 0}`
    : 'Active Session: none';

  return [
    `Current Active Chart: ${activeChartKey}`,
    `Available Markets: ${availableMarkets.slice(0, 20).join(', ')}`,
    sessSummary,
    hist ? `Recent Conversation:\n${hist}` : '',
    `Latest User Message: "${message}"`,
    `Return ONLY valid JSON.`
  ]
    .filter(Boolean)
    .join('\n\n');
};

const callGemini = async ({ apiKey, model, userPrompt, signal }) => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    })
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Gemini HTTP ${res.status}: ${errTxt.slice(0, 140)}`);
  }
  const data = await res.json();
  const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return JSON.parse(txt);
};

const callOpenAiCompatible = async ({ endpoint, apiKey, model, userPrompt, signal }) => {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    signal,
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt }
      ]
    })
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`API HTTP ${res.status}: ${errTxt.slice(0, 140)}`);
  }
  const data = await res.json();
  const txt = data?.choices?.[0]?.message?.content || '';
  return JSON.parse(txt);
};

/**
 * Unified Hybrid Brain Entrypoint:
 * - If user configured an LLM API key (Gemini / Groq / OpenAI), calls LLM for deep multilingual NLU,
 *   then runs the deterministic Chart Action Executor!
 * - If no key or network/API fails, seamlessly executes via 0ms Local NLP v4 Engine.
 */
export const processHybridFinderChat = async ({
  message,
  charts,
  activeChartKey,
  drawnCells = [],
  session = null,
  recentMessages = []
}) => {
  const cfg = loadLlmConfig();

  // Fast-path trivial instant commands locally without burning an API call
  const trimmed = (message || '').trim().toLowerCase();
  const isInstantLocal =
    !cfg.enabled ||
    !cfg.apiKey ||
    /^(clear|reset|undo|redo|help|\?)$/i.test(trimmed) ||
    /\b(my draw|scan draw|nenu draw|nenu circle)\b/i.test(trimmed);

  if (isInstantLocal) {
    return {
      ...processFinderChat({ message, charts, activeChartKey, drawnCells, session }),
      engineUsed: 'local'
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const userPrompt = buildUserContextPrompt({
      message,
      activeChartKey,
      session,
      recentMessages,
      availableMarkets: Object.keys(charts || {})
    });

    let plan = null;
    if (cfg.provider === 'gemini') {
      plan = await callGemini({ apiKey: cfg.apiKey, model: cfg.model, userPrompt, signal: controller.signal });
    } else if (cfg.provider === 'groq') {
      plan = await callOpenAiCompatible({
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: cfg.apiKey,
        model: cfg.model || 'llama-3.3-70b-versatile',
        userPrompt,
        signal: controller.signal
      });
    } else {
      plan = await callOpenAiCompatible({
        endpoint: 'https://api.openai.com/v1/chat/completions',
        apiKey: cfg.apiKey,
        model: cfg.model || 'gpt-4o-mini',
        userPrompt,
        signal: controller.signal
      });
    }

    clearTimeout(timer);

    const executed = executeStructuredPlan({ plan, charts, activeChartKey, session });
    if (executed) {
      return { ...executed, engineUsed: cfg.provider };
    }
  } catch (err) {
    clearTimeout(timer);
    // Seamless fallback to local NLP v4 so the user NEVER hits a dead screen!
    const fallback = processFinderChat({ message, charts, activeChartKey, drawnCells, session });
    return {
      ...fallback,
      reply: `${fallback.reply}\n(⚡ AI API unreachable → used 0ms Local NLP fallback)`,
      engineUsed: 'local-fallback',
      llmError: err?.message || 'API error'
    };
  }

  return {
    ...processFinderChat({ message, charts, activeChartKey, drawnCells, session }),
    engineUsed: 'local'
  };
};
