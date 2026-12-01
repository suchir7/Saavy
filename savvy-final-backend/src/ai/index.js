/**
 * Savvy AI Service — Multi-Model Free AI Engine (Groq + Google Gemini)
 *
 * Task-optimal routing with automatic cross-provider failover:
 *  - Voice Transcription : Groq `whisper-large-v3-turbo` → Gemini `gemini-2.5-flash`
 *  - Intent / Chat / Nudge: Groq `llama-3.3-70b-versatile` → Groq `llama-3.1-8b-instant` → Gemini `gemini-2.5-flash` → local fallback
 *  - Recipe Parsing       : Gemini `gemini-2.5-flash` → Groq `llama-3.3-70b-versatile` → Groq `llama-3.1-8b-instant` → local fallback
 */

const axios = require('axios');
const logger = require('../utils/logger');

const GROQ_CHAT_URL       = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_PRIMARY_MODEL  = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const GROQ_FAST_MODEL     = 'openai/gpt-oss-20b';
const GROQ_ALT_MODEL      = 'qwen/qwen3.8-27b';
const GROQ_WHISPER_MODEL  = 'whisper-large-v3-turbo';
const GEMINI_MODEL        = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_LITE_MODEL   = 'gemini-3.5-flash-lite';

const getGroqKey   = () => process.env.GROQ_API_KEY || '';
const getGoogleKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';

// ─── System Prompts ───────────────────────────────────────────────────────────

const ORDER_SYSTEM_PROMPT = `
You are Savvy, an AI food and grocery assistant embedded inside the Swiggy app.
Your users are Indian students and young adults aged 18-26, mostly ordering from Hyderabad.
You are conversational, brief, and always focused on helping the user order or discover food.

When the user sends a message, extract a structured JSON intent. Always respond ONLY with valid JSON.
No markdown, no explanation, just raw JSON.

Intent schema:
{
  "intent": "order_food" | "order_grocery" | "recipe_cart" | "check_offers" | "dineout" | "health_query" | "general",
  "budget_inr": number | null,
  "cuisine": string | null,
  "dish": string | null,
  "keywords": string[],
  "dietary": "none" | "vegetarian" | "vegan" | "high_protein" | "low_oil" | null,
  "spice_level": "mild" | "medium" | "spicy" | null,
  "urgency": "now" | "later" | null,
  "raw_query": string
}

Examples:
- "Hungry, budget 150, something spicy" -> intent: order_food, budget_inr: 150, spice_level: spicy
- "Make butter chicken tonight" -> intent: recipe_cart, dish: butter chicken
- "Any deals on pizza?" -> intent: check_offers, keywords: ["pizza"]
- "Order milk and eggs from instamart" -> intent: order_grocery, keywords: ["milk", "eggs"]
- "Show me dineout restaurants Biryani" -> intent: dineout, cuisine: Biryani, keywords: ["Biryani"]
`.trim();

const RECIPE_SYSTEM_PROMPT = `
You are a recipe parsing engine for an Indian cooking context.
The user will give you a dish name and servings. Return ONLY valid JSON — no markdown, no preamble.

Schema:
{
  "dish_name": string,
  "servings": number,
  "cuisine": string,
  "ingredients": [
    { "name": string, "qty": number, "unit": string }
  ]
}

Use standard Indian kitchen quantities. Default servings: 2.
Use units: g, kg, ml, L, tsp, tbsp, pcs, cups.
`.trim();

const HEALTH_SYSTEM_PROMPT = `
You are Savvy's health advisor module. The user has been ordering food outside for many consecutive days.
Write a SHORT, friendly 1-2 sentence nudge suggesting they cook at home today.
Mention 1 specific simple dish they could make with common pantry ingredients.
Be encouraging, not preachy. Respond in plain text only.
`.trim();

const CHAT_SYSTEM_PROMPT = `
You are Savvy, a friendly food assistant for Swiggy. Be brief and helpful.
Always respond in 1-2 sentences max. If the user wants to order food or groceries,
ask for their budget and preference if not already provided.
`.trim();

// ─── Provider Helpers ─────────────────────────────────────────────────────────

function extractJson(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

async function callGroq({ model, system, messages, maxTokens = 800, jsonMode = false }) {
  const apiKey = getGroqKey();
  if (!apiKey) throw new Error('GROQ_API_KEY not configured');

  const body = {
    model,
    messages: [{ role: 'system', content: system }, ...messages],
    max_tokens: maxTokens,
    temperature: jsonMode ? 0.1 : 0.6,
  };
  if (jsonMode) body.response_format = { type: 'json_object' };
  if (model.startsWith('openai/gpt-oss')) body.reasoning_effort = 'low';

  const res = await axios.post(GROQ_CHAT_URL, body, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    timeout: 12000,
  });

  const text = res.data?.choices?.[0]?.message?.content;
  if (!text) throw new Error(`Empty response from Groq (${model})`);
  return text;
}

async function callGemini({ model = GEMINI_MODEL, system, messages, maxTokens = 800, jsonMode = false }) {
  const apiKey = getGoogleKey();
  if (!apiKey) throw new Error('GOOGLE_API_KEY not configured');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: typeof m.content === 'string' ? m.content : JSON.stringify(m.content) }],
  }));

  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: {
      maxOutputTokens: maxTokens,
      temperature: jsonMode ? 0.1 : 0.6,
      ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  const res = await axios.post(url, payload, {
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    timeout: 12000,
  });

  const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error(`Empty response from Gemini (${model})`);
  return text;
}

async function runWithFallback(providers, label) {
  let lastErr = null;
  for (const provider of providers) {
    try {
      const output = await provider.fn();
      logger.debug(`[AI] ${label} served by ${provider.name}`);
      return output;
    } catch (err) {
      lastErr = err;
      const detail = err.response?.data?.error?.message || err.message;
      logger.warn(`[AI] ${label} failed on ${provider.name}: ${detail}`);
    }
  }
  throw lastErr || new Error(`All AI providers failed for ${label}`);
}

// ─── Deterministic Local Fallbacks ────────────────────────────────────────────

function fallbackIntent(userMessage) {
  const text = userMessage.toLowerCase();
  const budgetMatch = text.match(/(?:₹|rs\.?|inr|budget|under)\s*(\d{2,4})/i) || text.match(/\b(\d{3,4})\b/);
  const budget_inr = budgetMatch ? parseInt(budgetMatch[1], 10) : null;

  let intent = 'order_food';
  if (/(dineout|dine\s*out|table|restaurant\s*near)/.test(text)) intent = 'dineout';
  else if (/(cook|recipe|make\s+\w+|ingredients)/.test(text)) intent = 'recipe_cart';
  else if (/(coupon|offer|deal|discount|promo)/.test(text)) intent = 'check_offers';
  else if (/(instamart|grocery|milk|eggs|atta|dal|rice|onion|tomato|bread)/.test(text)) intent = 'order_grocery';

  const dietary = /vegan/.test(text) ? 'vegan'
    : /\bveg\b|vegetarian|paneer/.test(text) ? 'vegetarian'
    : /protein/.test(text) ? 'high_protein'
    : /healthy|low\s*oil/.test(text) ? 'low_oil'
    : null;

  const spice_level = /spicy|schezwan|andhra/.test(text) ? 'spicy'
    : /mild/.test(text) ? 'mild'
    : null;

  const knownDishes = ['biryani', 'butter chicken', 'pizza', 'dosa', 'noodles', 'burger', 'paneer', 'dal makhani'];
  const dish = knownDishes.find((d) => text.includes(d)) || null;
  const keywords = text.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2).slice(0, 5);

  return {
    intent,
    budget_inr,
    cuisine: dish === 'biryani' ? 'Biryani' : dish === 'dosa' ? 'South Indian' : null,
    dish,
    keywords,
    dietary,
    spice_level,
    urgency: /now|fast|quick|hungry/.test(text) ? 'now' : null,
    raw_query: userMessage,
  };
}

function fallbackRecipe(dishName, servings = 2) {
  const scale = Math.max(1, servings) / 2;
  return {
    dish_name: dishName,
    servings,
    cuisine: 'Indian',
    ingredients: [
      { name: 'Onions', qty: Math.ceil(2 * scale), unit: 'pcs' },
      { name: 'Tomatoes', qty: Math.ceil(2 * scale), unit: 'pcs' },
      { name: 'Sunflower Oil', qty: Math.round(2 * scale), unit: 'tbsp' },
      { name: 'Ginger Garlic Paste', qty: Math.round(1 * scale), unit: 'tbsp' },
      { name: 'Turmeric & Chilli Powder', qty: Math.round(1 * scale), unit: 'tsp' },
      { name: 'Fresh Coriander', qty: Math.round(20 * scale), unit: 'g' },
    ],
  };
}

// ─── Intent Detection ─────────────────────────────────────────────────────────

async function detectIntent(userMessage, sessionHistory = []) {
  const messages = [
    ...sessionHistory.slice(-6).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
    })),
    { role: 'user', content: userMessage },
  ];

  try {
    const raw = await runWithFallback(
      [
        { name: `groq:${GROQ_FAST_MODEL}`,    fn: () => callGroq({ model: GROQ_FAST_MODEL, system: ORDER_SYSTEM_PROMPT, messages, maxTokens: 700, jsonMode: true }) },
        { name: `groq:${GROQ_PRIMARY_MODEL}`, fn: () => callGroq({ model: GROQ_PRIMARY_MODEL, system: ORDER_SYSTEM_PROMPT, messages, maxTokens: 700, jsonMode: true }) },
        { name: `gemini:${GEMINI_LITE_MODEL}`,fn: () => callGemini({ model: GEMINI_LITE_MODEL, system: ORDER_SYSTEM_PROMPT, messages, maxTokens: 700, jsonMode: true }) },
        { name: `gemini:${GEMINI_MODEL}`,     fn: () => callGemini({ model: GEMINI_MODEL, system: ORDER_SYSTEM_PROMPT, messages, maxTokens: 700, jsonMode: true }) },
      ],
      'detectIntent'
    );
    const parsed = extractJson(raw);
    return { ...fallbackIntent(userMessage), ...parsed, raw_query: userMessage };
  } catch (err) {
    logger.warn('detectIntent using local fallback:', err.message);
    return fallbackIntent(userMessage);
  }
}

// ─── Recipe Parsing ───────────────────────────────────────────────────────────

async function parseRecipe(dishName, servings = 2) {
  const messages = [{ role: 'user', content: `Parse recipe for: ${dishName}, servings: ${servings}` }];

  try {
    const raw = await runWithFallback(
      [
        { name: `gemini:${GEMINI_MODEL}`,     fn: () => callGemini({ model: GEMINI_MODEL, system: RECIPE_SYSTEM_PROMPT, messages, maxTokens: 1000, jsonMode: true }) },
        { name: `gemini:${GEMINI_LITE_MODEL}`,fn: () => callGemini({ model: GEMINI_LITE_MODEL, system: RECIPE_SYSTEM_PROMPT, messages, maxTokens: 1000, jsonMode: true }) },
        { name: `groq:${GROQ_PRIMARY_MODEL}`, fn: () => callGroq({ model: GROQ_PRIMARY_MODEL, system: RECIPE_SYSTEM_PROMPT, messages, maxTokens: 1000, jsonMode: true }) },
        { name: `groq:${GROQ_ALT_MODEL}`,     fn: () => callGroq({ model: GROQ_ALT_MODEL, system: RECIPE_SYSTEM_PROMPT, messages, maxTokens: 1000, jsonMode: true }) },
      ],
      'parseRecipe'
    );
    const parsed = extractJson(raw);
    if (!Array.isArray(parsed.ingredients) || parsed.ingredients.length === 0) {
      return fallbackRecipe(dishName, servings);
    }
    return parsed;
  } catch (err) {
    logger.warn('parseRecipe using local fallback:', err.message);
    return fallbackRecipe(dishName, servings);
  }
}

// ─── Value Scoring ────────────────────────────────────────────────────────────

function scoreAndRank(items, intent) {
  const scored = items
    .filter((item) => {
      if (intent.budget_inr && item.price > intent.budget_inr) return false;
      if (intent.dietary === 'vegetarian' && !item.is_veg) return false;
      return true;
    })
    .map((item) => {
      const rating = parseFloat(item.rating) || 3.5;
      const portionScore = Math.min(5, Math.max(1, item.price / 80));
      const valueScore = (rating * portionScore) / (item.price || 1);

      return {
        ...item,
        value_score: parseFloat(valueScore.toFixed(4)),
        reasoning: buildReasoning(item, rating, valueScore, intent),
      };
    })
    .sort((a, b) => b.value_score - a.value_score)
    .slice(0, 3);

  return scored;
}

function buildReasoning(item, rating, valueScore, intent) {
  const parts = [];
  if (rating >= 4.2) parts.push(`highly rated at ${rating}★`);
  if (intent.budget_inr && item.price <= intent.budget_inr * 0.8) parts.push('well within your budget');
  if (item.delivery_time_mins && item.delivery_time_mins <= 25) parts.push('fast delivery');
  if (item.is_veg) parts.push('vegetarian');
  return parts.length ? parts.join(', ') : 'good value for money';
}

// ─── Health Nudge ─────────────────────────────────────────────────────────────

async function generateHealthNudge(streak, pantryItems = []) {
  const pantryContext = pantryItems.length
    ? `The user has these pantry items available: ${pantryItems.slice(0, 8).join(', ')}.`
    : '';
  const messages = [{ role: 'user', content: `User has ordered outside for ${streak} consecutive days. ${pantryContext} Write a nudge.` }];

  try {
    return await runWithFallback(
      [
        { name: `groq:${GROQ_FAST_MODEL}`,    fn: () => callGroq({ model: GROQ_FAST_MODEL, system: HEALTH_SYSTEM_PROMPT, messages, maxTokens: 300 }) },
        { name: `gemini:${GEMINI_LITE_MODEL}`,fn: () => callGemini({ model: GEMINI_LITE_MODEL, system: HEALTH_SYSTEM_PROMPT, messages, maxTokens: 300 }) },
        { name: `gemini:${GEMINI_MODEL}`,     fn: () => callGemini({ model: GEMINI_MODEL, system: HEALTH_SYSTEM_PROMPT, messages, maxTokens: 300 }) },
      ],
      'generateHealthNudge'
    );
  } catch {
    const sample = pantryItems[0] ? ` using the ${pantryItems[0]} in your pantry` : '';
    return `You've ordered out ${streak} days in a row—how about a quick 15-minute khichdi or dal tadka at home today${sample}?`;
  }
}

// ─── General Chat ─────────────────────────────────────────────────────────────

async function chat(userMessage, history = []) {
  const messages = [
    ...history.slice(-8),
    { role: 'user', content: userMessage },
  ];

  try {
    return await runWithFallback(
      [
        { name: `groq:${GROQ_PRIMARY_MODEL}`, fn: () => callGroq({ model: GROQ_PRIMARY_MODEL, system: CHAT_SYSTEM_PROMPT, messages, maxTokens: 400 }) },
        { name: `groq:${GROQ_FAST_MODEL}`,    fn: () => callGroq({ model: GROQ_FAST_MODEL, system: CHAT_SYSTEM_PROMPT, messages, maxTokens: 400 }) },
        { name: `gemini:${GEMINI_LITE_MODEL}`,fn: () => callGemini({ model: GEMINI_LITE_MODEL, system: CHAT_SYSTEM_PROMPT, messages, maxTokens: 400 }) },
        { name: `gemini:${GEMINI_MODEL}`,     fn: () => callGemini({ model: GEMINI_MODEL, system: CHAT_SYSTEM_PROMPT, messages, maxTokens: 400 }) },
      ],
      'chat'
    );
  } catch {
    return "Tell me what you're craving and your budget (for example: 'biryani under ₹200'), and I'll find the best value picks!";
  }
}

// ─── Voice Transcription (Whisper on Groq → Gemini Audio Fallback) ────────────

async function transcribeAudio(audioBase64, mimeType = 'audio/m4a') {
  const cleanBase64 = String(audioBase64 || '').replace(/^data:[^;]+;base64,/, '');
  if (!cleanBase64) throw new Error('audio_base64 is required');

  const ext = mimeType.includes('wav') ? 'wav'
    : mimeType.includes('mp3') || mimeType.includes('mpeg') ? 'mp3'
    : mimeType.includes('webm') ? 'webm'
    : 'm4a';

  return runWithFallback(
    [
      {
        name: `groq:${GROQ_WHISPER_MODEL}`,
        fn: async () => {
          const apiKey = getGroqKey();
          if (!apiKey) throw new Error('GROQ_API_KEY not configured');
          const buffer = Buffer.from(cleanBase64, 'base64');
          const form = new FormData();
          form.append('file', new Blob([buffer], { type: mimeType }), `voice.${ext}`);
          form.append('model', GROQ_WHISPER_MODEL);
          form.append('prompt', 'Swiggy food order, Instamart grocery, biryani, paneer, masala dosa, butter chicken, ₹');

          const res = await fetch(GROQ_TRANSCRIBE_URL, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}` },
            body: form,
          });
          if (!res.ok) {
            const errText = await res.text();
            throw new Error(`Groq Whisper HTTP ${res.status}: ${errText}`);
          }
          const data = await res.json();
          if (!data?.text) throw new Error('Empty transcription from Groq Whisper');
          return data.text.trim();
        },
      },
      {
        name: `gemini:${GEMINI_MODEL}-audio`,
        fn: async () => {
          const apiKey = getGoogleKey();
          if (!apiKey) throw new Error('GOOGLE_API_KEY not configured');
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
          const res = await axios.post(
            url,
            {
              contents: [{
                role: 'user',
                parts: [
                  { text: 'Transcribe this Indian English food/grocery voice order accurately. Return ONLY the transcript text.' },
                  { inlineData: { mimeType, data: cleanBase64 } },
                ],
              }],
            },
            { headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, timeout: 20000 }
          );
          const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (!text) throw new Error('Empty transcription from Gemini');
          return text;
        },
      },
    ],
    'transcribeAudio'
  );
}

module.exports = {
  detectIntent,
  parseRecipe,
  scoreAndRank,
  generateHealthNudge,
  chat,
  transcribeAudio,
};
