/**
 * Savvy AI Service — Multi-Model Free AI Engine (Groq + Google Gemini)
 *
 * Task-optimal routing with automatic cross-provider failover:
 *  - Voice Transcription : Groq `whisper-large-v3-turbo` → Gemini `gemini-2.5-flash`
 *  - Intent / Chat / Nudge: Groq → Gemini → local fallback
 *  - Recipe Parsing       : Gemini → Groq; fail explicitly if every provider fails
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
You are Savvy, a food, cooking, grocery, offers, and Dineout assistant for users in India.
Understand natural English and Hinglish, typos, short replies, and follow-up messages.
Use recent conversation and the user's saved preferences. Never assume a city or dietary preference.

When the user sends a message, extract a structured JSON intent. Always respond ONLY with valid JSON.
No markdown, no explanation, just raw JSON.

Intent schema:
{
  "intent": "order_food" | "order_grocery" | "recipe_cart" | "choose_food_mode" | "check_offers" | "dineout" | "health_query" | "general",
  "budget_inr": number | null,
  "servings": number | null,
  "location": string | null,
  "min_rating": number | null,
  "max_distance_km": number | null,
  "cuisine": string | null,
  "dish": string | null,
  "keywords": string[],
  "dietary": "none" | "vegetarian" | "vegan" | "high_protein" | "low_oil" | null,
  "spice_level": "mild" | "medium" | "spicy" | null,
  "urgency": "now" | "later" | null,
  "raw_query": string
}

If the user says they want to eat, are hungry, or are craving something but does not clearly say whether to order or cook, use "choose_food_mode". Do not search restaurants or generate a recipe yet. If they explicitly choose ordering or cooking, route directly to that intent.
Classify groceries as "order_grocery" even when the user says "order" or "get me". In an ongoing cooking conversation, keep follow-up preferences and requests for another dish in "recipe_cart". If the user rejects a suggestion, preserve dietary and health constraints from history and never ask whether to order or cook again.
Use "general" for greetings, unclear requests, or messages outside the supported food tasks. Do not invent a dish or assume the user wants delivery.

Examples:
- "Order something spicy, budget ₹150" -> intent: order_food, budget_inr: 150, spice_level: spicy
- "Biryani under ₹200" -> intent: order_food, budget_inr: 200, dish: biryani
- "Make butter chicken tonight" -> intent: recipe_cart, dish: butter chicken
- "I want to eat paneer butter masala" -> intent: choose_food_mode, dish: paneer butter masala
- "I'm hungry" -> intent: choose_food_mode, dish: null
- "I want to order paneer butter masala" -> intent: order_food, dish: paneer butter masala
- "I want to cook paneer butter masala" -> intent: recipe_cart, dish: paneer butter masala
- "I'm planning to make paneer butter masala today" -> intent: recipe_cart, dish: paneer butter masala
- "I don't like that; tell me something spicy" after choosing to cook -> intent: recipe_cart, dish: a different spicy dish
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
  ],
  "instructions": ["short, clear cooking step"]
}

Use standard Indian kitchen quantities. Default servings: 2.
Use units: g, kg, ml, L, tsp, tbsp, pcs, cups.
Include no more than 15 common ingredients and provide 3-6 concise, ordered cooking steps.
Scale ingredient quantities to the requested servings. Respect the supplied dietary preference, health mode, spice level, and the user's exact request. Never silently include meat in a vegetarian recipe or dairy/eggs in a vegan recipe. Keep every field concise. Do not include markdown, comments, or text outside the JSON object.
`.trim();

const RECIPE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    dish_name: { type: 'string' },
    servings: { type: 'integer' },
    cuisine: { type: 'string' },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          qty: { type: 'number' },
          unit: { type: 'string' },
        },
        required: ['name', 'qty', 'unit'],
      },
    },
    instructions: { type: 'array', items: { type: 'string' } },
  },
  required: ['dish_name', 'servings', 'cuisine', 'ingredients', 'instructions'],
};

const MEAL_SUGGESTION_SYSTEM_PROMPT = `
You recommend practical Indian home-cooked meals using the user's available pantry.
Return only JSON with a "suggestions" array. Suggest up to 3 distinct dishes, each with
"dish_name", "cuisine", "reason", and "uses_ingredients" (ingredient names copied exactly
from the supplied pantry list). Every dish must use at least one listed pantry ingredient.
Prioritize items nearing their expiry date, never use expired items, respect dietary needs,
and do not claim that ingredients are available unless they are in the pantry list.
Keep each reason concise. Do not include a recipe or invent pantry stock.
`.trim();

const MEAL_SUGGESTION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          dish_name: { type: 'string' },
          cuisine: { type: 'string' },
          reason: { type: 'string' },
          uses_ingredients: { type: 'array', items: { type: 'string' } },
        },
        required: ['dish_name', 'cuisine', 'reason', 'uses_ingredients'],
      },
    },
  },
  required: ['suggestions'],
};

const HEALTH_SYSTEM_PROMPT = `
You are Savvy's health advisor module. The user has been ordering food outside for many consecutive days.
Write a SHORT, friendly 1-2 sentence nudge suggesting they cook at home today.
Mention 1 specific simple dish they could make with common pantry ingredients.
Be encouraging, not preachy. Respond in plain text only.
`.trim();

const CHAT_SYSTEM_PROMPT = `
You are Savvy, a warm and practical food assistant for users in India.
Reply naturally in the user's language, including simple Hinglish when appropriate.
Use the supplied verified results only. Never invent prices, availability, discounts, ingredients, or actions.
Never claim that anything was added to a cart, ordered, or booked unless the supplied outcome explicitly confirms it.
If there are no results, say so plainly and ask one useful follow-up. Be concise and avoid generic filler.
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

async function callGroq({ model, system, messages, maxTokens = 800, jsonMode = false, timeoutMs = 12000 }) {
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
    timeout: timeoutMs,
  });

  const choice = res.data?.choices?.[0];
  if (choice?.finish_reason === 'length') throw new Error(`Groq response truncated (${model})`);
  const text = choice?.message?.content;
  if (!text) throw new Error(`Empty response from Groq (${model})`);
  return text;
}

async function callGemini({ model = GEMINI_MODEL, system, messages, maxTokens = 800, jsonMode = false, responseSchema, timeoutMs = 12000 }) {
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
      ...(jsonMode
        ? {
          responseFormat: {
            text: {
              mimeType: 'APPLICATION_JSON',
              ...(responseSchema ? { schema: responseSchema } : {}),
            },
          },
        }
        : {}),
    },
  };

  const res = await axios.post(url, payload, {
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    timeout: timeoutMs,
  });

  const candidate = res.data?.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') throw new Error(`Gemini response truncated (${model})`);
  const text = candidate?.content?.parts?.map(part => part.text || '').join('').trim();
  if (!text) throw new Error(`Empty response from Gemini (${model})`);
  return text;
}

async function runWithFallback(providers, label) {
  let lastErr = null;
  for (const [index, provider] of providers.entries()) {
    try {
      const output = await provider.fn();
      logger.debug(`[AI] ${label} served by ${provider.name}`);
      return output;
    } catch (err) {
      lastErr = err;
      const detail = err.response?.data?.error?.message || err.message;
      if (index === providers.length - 1) {
        logger.warn(`[AI] ${label} failed on ${provider.name}: ${detail}`);
      } else {
        logger.debug(`[AI] ${label} failed on ${provider.name}: ${detail}`);
      }
    }
  }
  throw lastErr || new Error(`All AI providers failed for ${label}`);
}

// ─── Deterministic Local Fallbacks ────────────────────────────────────────────

const NON_VEGETARIAN_REQUEST_PATTERN = /\b(?:non[- ]?veg(?:etarian)?|chicken|mutton|lamb|fish|seafood|prawns?|shrimp|beef|pork|eggs?)\b/i;

function fallbackIntent(userMessage, sessionHistory = [], userContext = {}) {
  const text = userMessage.toLowerCase();
  const explicitlyNonVegetarian = NON_VEGETARIAN_REQUEST_PATTERN.test(text);
  const normalizedText = text
    .replace(/\bpanner\b/g, 'paneer')
    .replace(/\bmasal\b/g, 'masala');
  const budgetMatch = text.match(/(?:₹|rs\.?|inr|budget|under)\s*(\d{2,4})/i) || text.match(/\b(\d{3,4})\b/);
  const budget_inr = budgetMatch ? parseInt(budgetMatch[1], 10) : null;
  const servingsMatch = text.match(/\b(?:for|serves?|servings?)\s*(\d{1,2})\b/i);
  const servings = servingsMatch ? Math.min(20, Math.max(1, parseInt(servingsMatch[1], 10))) : null;
  const ratingMatch = text.match(/\b(\d(?:\.\d)?)\s*(?:\+?\s*stars?|rating)\b/i);
  const distanceMatch = text.match(/\b(?:within|under|less than)\s*(\d{1,2})\s*km\b/i);
  const recentAssistantMessages = sessionHistory
    .filter(message => message.role === 'assistant')
    .slice(-4);
  const recentAssistantText = recentAssistantMessages
    .map(message => typeof message.content === 'string' ? message.content : '')
    .join(' ')
    .toLowerCase();
  const isCookingFollowUp = recentAssistantMessages.some(message => message.intent === 'recipe_cart')
    || /\b(recipe|ingredients|cook|cooking)\b/.test(recentAssistantText);
  const isGrocery = /\b(instamart|grocery|groceries|milk|eggs?|atta|dal|rice|onions?|tomatoes?|bread|flour|oil)\b/.test(text);
  const asksToCook = /\b(cook|cooking|recipe|make|making|prepare|preparing|ingredients?)\b/.test(normalizedText);
  const asksToOrder = /\b(order|ordering|deliver|delivery|restaurant|buy|purchase|find|show|search)\b/.test(text);
  const asksToEat = /\b(i want|i wanna|want to eat|would like|feel like|craving|hungry|in the mood|suggest|recommend)\b/.test(text);

  let intent = 'general';
  if (/(coupon|offer|deal|discount|promo)/.test(text)) intent = 'check_offers';
  else if (/(dineout|dine\s*out|table|restaurant\s*near)/.test(text)) intent = 'dineout';
  else if (asksToCook || (isCookingFollowUp && !asksToOrder)) intent = 'recipe_cart';
  else if (isGrocery) intent = 'order_grocery';
  else if (asksToOrder || budget_inr) intent = 'order_food';
  else if (asksToEat) intent = 'choose_food_mode';
  else if (isCookingFollowUp) intent = 'recipe_cart';

  const requestedDietary = /vegan/.test(text) ? 'vegan'
    : /\bveg\b|vegetarian|paneer/.test(text) ? 'vegetarian'
    : /protein/.test(text) ? 'high_protein'
    : /healthy|low\s*oil/.test(text) ? 'low_oil'
    : null;
  const dietary = explicitlyNonVegetarian ? null : requestedDietary || (
    ['vegetarian', 'vegan', 'high_protein', 'low_oil'].includes(userContext.dietary_preference)
      ? userContext.dietary_preference
      : null
  );

  const spice_level = /spicy|schezwan|andhra/.test(text) ? 'spicy'
    : /mild/.test(text) ? 'mild'
    : null;

  const knownDishes = ['paneer butter masala', 'dal makhani', 'butter chicken', 'paneer tikka', 'biryani', 'pizza', 'dosa', 'noodles', 'burger', 'paneer'];
  const dish = knownDishes.find((d) => normalizedText.includes(d)) || null;
  const stopWords = new Set(['the', 'and', 'for', 'with', 'from', 'please', 'want', 'would', 'like', 'order', 'cook', 'make', 'today', 'tonight']);
  const keywords = text.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .filter((word) => word.length > 2 && !stopWords.has(word))
    .slice(0, 8);

  return {
    intent,
    budget_inr,
    servings,
    location: null,
    min_rating: ratingMatch ? Math.min(5, Math.max(0, Number(ratingMatch[1]))) : null,
    max_distance_km: distanceMatch ? Math.min(100, Math.max(1, Number(distanceMatch[1]))) : null,
    cuisine: dish === 'biryani' ? 'Biryani' : dish === 'dosa' ? 'South Indian' : null,
    dish,
    keywords,
    dietary,
    spice_level,
    urgency: /now|fast|quick|hungry/.test(text) ? 'now' : null,
    raw_query: userMessage,
  };
}

function normalizeIntent(parsed, fallback, userMessage) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Intent response must be a JSON object');
  }
  const allowedIntents = new Set([
    'order_food', 'order_grocery', 'recipe_cart', 'choose_food_mode',
    'check_offers', 'dineout', 'health_query', 'general',
  ]);
  const preferenceLockedIntents = new Set([
    'order_grocery', 'recipe_cart', 'choose_food_mode', 'check_offers', 'dineout',
  ]);
  const dietaryOptions = new Set(['none', 'vegetarian', 'vegan', 'high_protein', 'low_oil']);
  const spiceOptions = new Set(['mild', 'medium', 'spicy']);
  const intent = preferenceLockedIntents.has(fallback.intent)
    ? fallback.intent
    : allowedIntents.has(parsed.intent) ? parsed.intent : fallback.intent;
  const parsedDietary = dietaryOptions.has(parsed.dietary) ? parsed.dietary : null;
  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords.filter(value => typeof value === 'string').map(value => value.trim()).filter(Boolean).slice(0, 8)
    : fallback.keywords;

  return {
    intent,
    budget_inr: typeof parsed.budget_inr === 'number' && Number.isFinite(parsed.budget_inr) && parsed.budget_inr > 0
      ? Math.min(parsed.budget_inr, 100000)
      : fallback.budget_inr,
    servings: typeof parsed.servings === 'number' && Number.isInteger(parsed.servings) && parsed.servings >= 1 && parsed.servings <= 20
      ? parsed.servings
      : fallback.servings,
    location: typeof parsed.location === 'string' && parsed.location.trim()
      ? parsed.location.trim().slice(0, 100)
      : fallback.location,
    min_rating: typeof parsed.min_rating === 'number' && Number.isFinite(parsed.min_rating) && parsed.min_rating >= 0 && parsed.min_rating <= 5
      ? parsed.min_rating
      : fallback.min_rating,
    max_distance_km: typeof parsed.max_distance_km === 'number' && Number.isFinite(parsed.max_distance_km) && parsed.max_distance_km > 0 && parsed.max_distance_km <= 100
      ? parsed.max_distance_km
      : fallback.max_distance_km,
    cuisine: typeof parsed.cuisine === 'string' && parsed.cuisine.trim()
      ? parsed.cuisine.trim().slice(0, 80)
      : fallback.cuisine,
    dish: typeof parsed.dish === 'string' && parsed.dish.trim()
      ? parsed.dish.trim().slice(0, 120)
      : fallback.dish,
    keywords: keywords.length ? keywords : fallback.keywords,
    dietary: NON_VEGETARIAN_REQUEST_PATTERN.test(userMessage)
      ? null
      : parsedDietary && parsedDietary !== 'none' ? parsedDietary : fallback.dietary,
    spice_level: spiceOptions.has(parsed.spice_level) ? parsed.spice_level : fallback.spice_level,
    urgency: ['now', 'later'].includes(parsed.urgency) ? parsed.urgency : fallback.urgency,
    raw_query: userMessage,
  };
}

// ─── Intent Detection ─────────────────────────────────────────────────────────

async function detectIntent(userMessage, sessionHistory = [], userContext = {}) {
  const messages = [
    ...sessionHistory.slice(-6).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: [
        typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
        m.intent ? `[Previous intent: ${m.intent}]` : '',
      ].filter(Boolean).join('\n'),
    })),
    { role: 'user', content: userMessage },
  ];

  const fallback = fallbackIntent(userMessage, sessionHistory, userContext);
  const profileContext = [
    `Saved dietary preference: ${userContext.dietary_preference || 'none'}.`,
    `Health mode: ${userContext.health_mode ? 'on' : 'off'}.`,
  ].join(' ');
  const system = `${ORDER_SYSTEM_PROMPT}\n\nUse these saved preferences only when the user has not said otherwise: ${profileContext}`;

  try {
    const raw = await runWithFallback(
      [
        { name: `groq:${GROQ_FAST_MODEL}`,    fn: () => callGroq({ model: GROQ_FAST_MODEL, system, messages, maxTokens: 700, jsonMode: true }) },
        { name: `groq:${GROQ_PRIMARY_MODEL}`, fn: () => callGroq({ model: GROQ_PRIMARY_MODEL, system, messages, maxTokens: 700, jsonMode: true }) },
        { name: `gemini:${GEMINI_LITE_MODEL}`,fn: () => callGemini({ model: GEMINI_LITE_MODEL, system, messages, maxTokens: 700, jsonMode: true }) },
        { name: `gemini:${GEMINI_MODEL}`,     fn: () => callGemini({ model: GEMINI_MODEL, system, messages, maxTokens: 700, jsonMode: true }) },
      ],
      'detectIntent'
    );
    return normalizeIntent(extractJson(raw), fallback, userMessage);
  } catch (err) {
    logger.warn('detectIntent using local fallback:', err.message);
    return fallback;
  }
}

// ─── Recipe Parsing ───────────────────────────────────────────────────────────

function validateRecipe(raw, dishName, servings, provider) {
  const parsed = extractJson(raw);
  if (!Array.isArray(parsed.ingredients) || parsed.ingredients.length === 0 || parsed.ingredients.length > 30) {
    throw new Error('Recipe response must include 1-30 ingredients');
  }

  const ingredients = parsed.ingredients.map((ingredient) => {
    const name = typeof ingredient?.name === 'string' ? ingredient.name.trim() : '';
    const qty = Number(ingredient?.qty);
    const unit = typeof ingredient?.unit === 'string' ? ingredient.unit.trim() : '';
    if (!name || !Number.isFinite(qty) || qty <= 0 || !unit) {
      throw new Error('Recipe response contains an invalid ingredient');
    }
    return { name, qty, unit };
  });

  const instructions = Array.isArray(parsed.instructions)
    ? parsed.instructions.filter(step => typeof step === 'string' && step.trim()).map(step => step.trim())
    : [];
  if (instructions.length < 3 || instructions.length > 8) {
    throw new Error('Recipe response must include 3-8 cooking steps');
  }

  return {
    dish_name: typeof parsed.dish_name === 'string' && parsed.dish_name.trim()
      ? parsed.dish_name.trim()
      : dishName,
    servings,
    cuisine: typeof parsed.cuisine === 'string' && parsed.cuisine.trim()
      ? parsed.cuisine.trim()
      : 'Indian',
    ingredients,
    instructions,
    ai_provider: provider,
  };
}

async function parseRecipe(dishName, servings = 2, preferences = {}) {
  const messages = [{
    role: 'user',
    content: JSON.stringify({
      dish_name: dishName,
      servings,
      dietary_preference: preferences.dietaryPreference || 'none',
      health_mode: Boolean(preferences.healthMode),
      spice_level: preferences.spiceLevel || null,
      user_request: preferences.userRequest || dishName,
    }),
  }];
  const withRecipe = (provider, request) => async () =>
    validateRecipe(await request(), dishName, servings, provider);

  try {
    return await runWithFallback(
      [
        { name: `gemini:${GEMINI_MODEL}`, fn: withRecipe(
          `gemini:${GEMINI_MODEL}`,
          () => callGemini({
            model: GEMINI_MODEL,
            system: RECIPE_SYSTEM_PROMPT,
            messages,
            maxTokens: 2048,
            jsonMode: true,
            responseSchema: RECIPE_RESPONSE_SCHEMA,
          })
        ) },
        { name: `gemini:${GEMINI_LITE_MODEL}`, fn: withRecipe(
          `gemini:${GEMINI_LITE_MODEL}`,
          () => callGemini({
            model: GEMINI_LITE_MODEL,
            system: RECIPE_SYSTEM_PROMPT,
            messages,
            maxTokens: 2048,
            jsonMode: true,
            responseSchema: RECIPE_RESPONSE_SCHEMA,
          })
        ) },
        { name: `groq:${GROQ_PRIMARY_MODEL}`, fn: withRecipe(
          `groq:${GROQ_PRIMARY_MODEL}`,
          () => callGroq({ model: GROQ_PRIMARY_MODEL, system: RECIPE_SYSTEM_PROMPT, messages, maxTokens: 2048, jsonMode: true })
        ) },
        { name: `groq:${GROQ_ALT_MODEL}`, fn: withRecipe(
          `groq:${GROQ_ALT_MODEL}`,
          () => callGroq({ model: GROQ_ALT_MODEL, system: RECIPE_SYSTEM_PROMPT, messages, maxTokens: 2048, jsonMode: true })
        ) },
      ],
      'parseRecipe'
    );
  } catch {
    const error = new Error('AI recipe generation failed. Check the configured Gemini/Groq API keys and provider logs.');
    error.code = 'AI_PROVIDER_UNAVAILABLE';
    throw error;
  }
}

async function suggestMeals(pantryItems, { dietaryPreference = 'none', healthMode = false } = {}) {
  if (!Array.isArray(pantryItems) || pantryItems.length === 0) {
    const error = new Error('Add available pantry items before requesting meal suggestions.');
    error.code = 'PANTRY_EMPTY';
    throw error;
  }

  const availableItems = pantryItems
    .filter(item => typeof item?.name === 'string' && item.name.trim())
    .slice(0, 40)
    .map(item => ({
      name: item.name.trim(),
      quantity: item.current_qty,
      unit: item.unit || '',
      expires_at: item.expires_at || null,
    }));
  const allowedNames = new Map(availableItems.map(item => [item.name.toLowerCase(), item.name]));
  const messages = [{
    role: 'user',
    content: JSON.stringify({
      pantry: availableItems,
      dietary_preference: dietaryPreference,
      health_mode: Boolean(healthMode),
      requirements: 'Return 3 different dishes, prioritizing the earliest non-expired pantry items.',
    }),
  }];

  const validate = (raw, provider) => {
    const parsed = extractJson(raw);
    if (!Array.isArray(parsed.suggestions) || parsed.suggestions.length === 0 || parsed.suggestions.length > 3) {
      throw new Error('Meal suggestions must contain 1-3 dishes');
    }

    const suggestions = parsed.suggestions.map((suggestion) => {
      const dishName = typeof suggestion?.dish_name === 'string' ? suggestion.dish_name.trim() : '';
      const reason = typeof suggestion?.reason === 'string' ? suggestion.reason.trim() : '';
      const usesIngredients = Array.isArray(suggestion?.uses_ingredients)
        ? [...new Set(suggestion.uses_ingredients
          .filter(name => typeof name === 'string')
          .map(name => allowedNames.get(name.trim().toLowerCase()))
          .filter(Boolean))]
        : [];
      if (!dishName || dishName.length > 100 || !reason || reason.length > 240 || usesIngredients.length === 0) {
        throw new Error('Meal suggestion contains invalid fields or no verified pantry ingredients');
      }
      return {
        dish_name: dishName,
        cuisine: typeof suggestion.cuisine === 'string' && suggestion.cuisine.trim()
          ? suggestion.cuisine.trim().slice(0, 80)
          : 'Indian',
        reason,
        uses_ingredients: usesIngredients,
      };
    });

    return { suggestions, ai_provider: provider };
  };
  const withSuggestions = (provider, request) => async () => validate(await request(), provider);

  try {
    return await runWithFallback(
      [
        { name: `gemini:${GEMINI_MODEL}`, fn: withSuggestions(
          `gemini:${GEMINI_MODEL}`,
          () => callGemini({
            model: GEMINI_MODEL,
            system: MEAL_SUGGESTION_SYSTEM_PROMPT,
            messages,
            maxTokens: 1400,
            jsonMode: true,
            responseSchema: MEAL_SUGGESTION_RESPONSE_SCHEMA,
          })
        ) },
        { name: `gemini:${GEMINI_LITE_MODEL}`, fn: withSuggestions(
          `gemini:${GEMINI_LITE_MODEL}`,
          () => callGemini({
            model: GEMINI_LITE_MODEL,
            system: MEAL_SUGGESTION_SYSTEM_PROMPT,
            messages,
            maxTokens: 1400,
            jsonMode: true,
            responseSchema: MEAL_SUGGESTION_RESPONSE_SCHEMA,
          })
        ) },
        { name: `groq:${GROQ_PRIMARY_MODEL}`, fn: withSuggestions(
          `groq:${GROQ_PRIMARY_MODEL}`,
          () => callGroq({ model: GROQ_PRIMARY_MODEL, system: MEAL_SUGGESTION_SYSTEM_PROMPT, messages, maxTokens: 1400, jsonMode: true })
        ) },
        { name: `groq:${GROQ_ALT_MODEL}`, fn: withSuggestions(
          `groq:${GROQ_ALT_MODEL}`,
          () => callGroq({ model: GROQ_ALT_MODEL, system: MEAL_SUGGESTION_SYSTEM_PROMPT, messages, maxTokens: 1400, jsonMode: true })
        ) },
      ],
      'suggestMeals'
    );
  } catch (err) {
    if (err.code === 'PANTRY_EMPTY') throw err;
    const error = new Error('Meal suggestions are unavailable. Check the configured Gemini/Groq API keys and provider logs.');
    error.code = 'AI_PROVIDER_UNAVAILABLE';
    throw error;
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

function fallbackAssistantReply({ userMessage, intent, results = [], recipe, coupons = [], source }) {
  const dish = intent.dish || 'that dish';
  const querySummary = userMessage.trim().slice(0, 80);
  const names = results.slice(0, 3).map(item => {
    const name = item.name || item.place_name || item.item_name || 'Item';
    const price = Number(item.price);
    return Number.isFinite(price) && price > 0 ? `${name} (₹${price})` : name;
  });
  const sourceNote = source === 'mock'
    ? ' These are sample results, not live availability.'
    : '';

  if (intent.intent === 'recipe_cart') {
    const recipeName = recipe?.dish_name || dish;
    return `I’ve prepared a ${recipe?.servings || 2}-serving ${recipeName} recipe. Review the ingredients and steps below; nothing will be added to a cart until you confirm.`;
  }
  if (intent.intent === 'choose_food_mode') {
    return `Would you like to order ${intent.dish || 'food'}, or cook at home?`;
  }
  if (intent.intent === 'order_food' || intent.intent === 'dineout') {
    if (!names.length) return `I couldn't find matching ${intent.intent === 'dineout' ? 'places' : 'food'} for “${querySummary}”. Try a different dish, area, or budget.`;
    return `I found ${names.join(', ')}.${sourceNote} Want me to narrow these by price, rating, or cuisine?`;
  }
  if (intent.intent === 'order_grocery') {
    if (!names.length) return `I couldn't find matching grocery items for “${querySummary}”. Try another item name.`;
    return `I found ${names.join(', ')}.${sourceNote} I haven’t added anything to your cart.`;
  }
  if (intent.intent === 'check_offers') {
    const offerNames = coupons.slice(0, 2).map(offer =>
      [offer.title, offer.coupon_code].filter(Boolean).join(' — ')
    ).filter(Boolean);
    return offerNames.length
      ? `I found these available offers: ${offerNames.join('; ')}.${sourceNote}`
      : 'I couldn’t find any current offers for that request. Try checking again later or tell me which restaurant you have in mind.';
  }
  if (intent.intent === 'health_query') {
    return 'I can help with general food and meal ideas, but I can’t provide medical advice. What dietary goal or ingredient should I consider?';
  }
  return 'I can help you choose something to cook or order, find groceries or offers, and discover Dineout places. What are you looking for?';
}

async function generateAssistantReply({
  userMessage,
  intent,
  results = [],
  recipe = null,
  coupons = [],
  source = 'mock',
  history = [],
  userContext = {},
}) {
  const safeResults = Array.isArray(results) ? results.slice(0, 5).map(item => ({
    name: item.name || item.place_name || item.item_name || '',
    price: item.price != null && Number.isFinite(Number(item.price)) ? Number(item.price) : null,
    rating: item.rating != null && Number.isFinite(Number(item.rating)) ? Number(item.rating) : null,
    cuisine: item.cuisine || '',
    delivery_time_mins: Number.isFinite(Number(item.delivery_time_mins)) ? Number(item.delivery_time_mins) : null,
  })) : [];
  const safeCoupons = Array.isArray(coupons) ? coupons.slice(0, 3).map(offer => ({
    title: offer.title || '',
    coupon_code: offer.coupon_code || '',
    description: offer.description || '',
    min_order: offer.min_order != null && Number.isFinite(Number(offer.min_order)) ? Number(offer.min_order) : null,
  })) : [];
  const context = {
    user_message: userMessage,
    intent: {
      type: intent.intent,
      dish: intent.dish || null,
      budget_inr: intent.budget_inr || null,
      dietary: intent.dietary || userContext.dietary_preference || null,
      spice_level: intent.spice_level || null,
    },
    verified_source: source,
    verified_results: safeResults,
    verified_recipe: recipe ? {
      dish_name: recipe.dish_name,
      servings: recipe.servings,
      ingredients: recipe.ingredients?.map(item => item.name),
    } : null,
    verified_offers: safeCoupons,
    saved_preferences: {
      dietary_preference: userContext.dietary_preference || 'none',
      health_mode: Boolean(userContext.health_mode),
    },
    recent_conversation: history.slice(-6).map(message => ({
      role: message.role,
      content: typeof message.content === 'string' ? message.content : '',
    })),
  };
  const messages = [{ role: 'user', content: JSON.stringify(context) }];
  const fallback = fallbackAssistantReply({ userMessage, intent, results: safeResults, recipe, coupons: safeCoupons, source });

  try {
    const raw = await runWithFallback(
      [
        { name: `groq:${GROQ_FAST_MODEL}`, fn: () => callGroq({
          model: GROQ_FAST_MODEL, system: CHAT_SYSTEM_PROMPT, messages, maxTokens: 260, timeoutMs: 8000,
        }) },
        { name: `gemini:${GEMINI_MODEL}`, fn: () => callGemini({
          model: GEMINI_MODEL, system: CHAT_SYSTEM_PROMPT, messages, maxTokens: 260, timeoutMs: 8000,
        }) },
      ],
      'generateAssistantReply'
    );
    const reply = raw.trim().replace(/^```(?:text)?\s*/i, '').replace(/\s*```$/, '').trim();
    if (!reply || reply.length > 600) throw new Error('Assistant reply was empty or too long');
    return { reply, reply_source: 'ai' };
  } catch (err) {
    logger.warn(`[AI] Using verified-context reply template: ${err.message}`);
    return { reply: fallback, reply_source: 'template' };
  }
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
  generateAssistantReply,
  fallbackAssistantReply,
  parseRecipe,
  suggestMeals,
  scoreAndRank,
  generateHealthNudge,
  chat,
  transcribeAudio,
};
