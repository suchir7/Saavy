/**
 * AI Routes — /api/v1/ai
 * POST /intent     — detect intent, fetch real Swiggy results, rank by value score
 * POST /chat       — general conversational turn
 * POST /nudge      — health/home-cook nudge
 * POST /transcribe — voice audio (base64) → text via Groq Whisper / Gemini fallback
 */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { authenticate } = require('../middleware/auth');
const { detectIntent, parseRecipe, chat, generateHealthNudge, scoreAndRank, transcribeAudio } = require('../ai');
const { query } = require('../models/db');
const swiggy = require('../services/swiggy');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

async function getSwiggyToken(userId) {
  const rows = await query(`SELECT swiggy_access_token, swiggy_token_expires_at FROM users WHERE id = ?`, [userId]);
  const u = rows[0];
  if (!u?.swiggy_access_token) return null;
  if (u.swiggy_token_expires_at && Number(u.swiggy_token_expires_at) < Date.now()) return null;
  return u.swiggy_access_token;
}

// ─── POST /intent ─────────────────────────────────────────────────────────────
router.post('/intent', async (req, res) => {
  try {
    const { message, session_id, input_mode = 'text' } = req.body;
    const userId = req.user.id;
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      return res.status(400).json({ error: 'message must be a non-empty string of at most 2000 characters' });
    }
    if (session_id !== undefined && (typeof session_id !== 'string' || session_id.length > 100)) {
      return res.status(400).json({ error: 'session_id is invalid' });
    }
    if (!['text', 'voice'].includes(input_mode)) {
      return res.status(400).json({ error: 'input_mode must be text or voice' });
    }

    // Load session history
    let history = [], sessionId;
    if (session_id) {
      const rows = await query(`SELECT messages FROM ai_sessions WHERE id = ? AND user_id = ?`, [session_id, userId]);
      if (rows[0]) {
        sessionId = session_id;
        history = typeof rows[0].messages === 'string'
          ? JSON.parse(rows[0].messages || '[]')
          : (rows[0].messages || []);
      }
    }

    const intent = await detectIntent(message.trim(), history);

    // ── Act on intent: call real Swiggy MCP ──────────────────────────────────
    const userToken = await getSwiggyToken(userId);
    let swiggyResults = null;
    let coupons = [];

    if (intent.intent === 'order_food') {
      const restaurants = await swiggy.searchRestaurants({
        query: intent.dish || intent.cuisine || intent.keywords?.join(' ') || '',
        dietary: intent.dietary,
        budget: intent.budget_inr,
      }, userToken);
      swiggyResults = scoreAndRank(restaurants, intent);

    } else if (intent.intent === 'order_grocery') {
      const searchQuery = intent.keywords?.join(' ') || intent.dish || message;
      swiggyResults = await swiggy.searchProducts(searchQuery, userToken);

    } else if (intent.intent === 'dineout') {
      const searchQuery = intent.cuisine || intent.dish || intent.keywords?.join(' ') || '';
      swiggyResults = await swiggy.searchDineout({ query: searchQuery }, userToken);

    } else if (intent.intent === 'recipe_cart') {
      const dish = intent.dish || intent.cuisine || intent.keywords?.join(' ') || message;
      const recipe = await parseRecipe(dish, 2);
      const ingredients = recipe.ingredients || [];
      swiggyResults = await Promise.all(
        ingredients.slice(0, 5).map(async (ing) => {
          const matches = await swiggy.searchProducts(ing.name, userToken).catch(() => []);
          return matches[0] || { id: ing.name, name: `${ing.name} (${ing.qty} ${ing.unit})`, price: 0, unit: ing.unit };
        })
      );

    } else if (intent.intent === 'check_offers') {
      coupons = await swiggy.fetchFoodCoupons({}, userToken);
    }

    // Update history
    history.push({ role: 'user', content: message.trim() });
    history.push({ role: 'assistant', content: JSON.stringify(intent) });

    // Persist session
    if (!sessionId) {
      sessionId = uuidv4();
      await query(
        `INSERT INTO ai_sessions (id, user_id, session_type, input_mode, messages) VALUES (?, ?, ?, ?, ?)`,
        [sessionId, userId, intent.intent || 'general', input_mode, JSON.stringify(history)]
      );
    } else {
      await query(
        `UPDATE ai_sessions SET messages = ?, updated_at = NOW() WHERE id = ? AND user_id = ?`,
        [JSON.stringify(history), sessionId, userId]
      );
    }

    logger.info(`Intent [${intent.intent}] for user ${userId} | swiggy_token: ${userToken ? 'yes' : 'mock'}`);

    res.json({
      session_id: sessionId,
      intent,
      results: swiggyResults,
      coupons: coupons.length ? coupons : undefined,
      source: userToken ? 'swiggy' : 'mock',
    });
  } catch (err) {
    logger.error('Intent route error:', err.message);
    res.status(500).json({ error: 'Failed to process your request' });
  }
});

// ─── POST /chat ───────────────────────────────────────────────────────────────
router.post('/chat', async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    if (!message) return res.status(400).json({ error: 'message is required' });
    const reply = await chat(message, history);
    res.json({ reply });
  } catch (err) {
    res.status(500).json({ error: 'Chat failed' });
  }
});

// ─── POST /nudge ──────────────────────────────────────────────────────────────
router.post('/nudge', async (req, res) => {
  try {
    const userId = req.user.id;
    const users = await query(`SELECT outside_order_streak, health_mode FROM users WHERE id = ?`, [userId]);
    const streak = users[0]?.outside_order_streak || 0;
    const healthMode = !!users[0]?.health_mode;

    const householdRows = await query(`SELECT household_id FROM household_members WHERE user_id = ? LIMIT 1`, [userId]);
    let pantryItems = [];
    if (householdRows[0]?.household_id) {
      const items = await query(`SELECT name FROM pantry_items WHERE household_id = ? AND current_qty > 0 LIMIT 10`, [householdRows[0].household_id]);
      pantryItems = items.map(i => i.name);
    }

    const nudge = await generateHealthNudge(streak, pantryItems);
    await query(`INSERT INTO notifications_log (id, user_id, type, title, body) VALUES (?, ?, 'health_nudge', 'Cook at home today 🥗', ?)`,
      [uuidv4(), userId, nudge]);

    res.json({ nudge, streak, health_mode: healthMode });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate nudge' });
  }
});

// ─── POST /transcribe ─────────────────────────────────────────────────────────
router.post('/transcribe', async (req, res) => {
  try {
    const { audio_base64, mime_type = 'audio/m4a' } = req.body;
    if (!audio_base64) return res.status(400).json({ error: 'audio_base64 is required' });
    const text = await transcribeAudio(audio_base64, mime_type);
    res.json({ text });
  } catch (err) {
    logger.error(`Transcribe route error: ${err.message}`);
    res.status(500).json({ error: 'Failed to transcribe audio' });
  }
});

module.exports = router;
