/**
 * Recipe Routes — /api/v1/recipe
 * POST /parse  — dish name → ingredient list (cross-checked vs pantry)
 * POST /cart   — push missing ingredients to Instamart cart
 */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { authenticate } = require('../middleware/auth');
const { parseRecipe } = require('../ai');
const { query } = require('../models/db');
const swiggy = require('../services/swiggy');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

async function getSwiggyToken(userId) {
  const rows = await query(`SELECT swiggy_access_token, swiggy_token_expires_at FROM users WHERE id = ?`, [userId]);
  const u = rows[0];
  if (!u?.swiggy_access_token || u.swiggy_token_expires_at < Date.now()) return null;
  return u.swiggy_access_token;
}

// ─── POST /parse ───────────────────────────────────────────────────────────────
router.post('/parse', async (req, res) => {
  try {
    const { dish_name, servings = 2 } = req.body;
    if (typeof dish_name !== 'string' || !dish_name.trim()) {
      return res.status(400).json({ error: 'dish_name is required' });
    }
    const servingCount = Number(servings);
    if (!Number.isInteger(servingCount) || servingCount < 1 || servingCount > 20) {
      return res.status(400).json({ error: 'servings must be a whole number between 1 and 20' });
    }

    const recipeData = await parseRecipe(dish_name.trim(), servingCount);
    const ingredients = recipeData.ingredients || [];

    // Check pantry for each ingredient
    const householdRows = await query(
      `SELECT household_id FROM household_members WHERE user_id = ? LIMIT 1`, [req.user.id]
    );
    const householdId = householdRows[0]?.household_id;
    const pantry = householdId
      ? await query(
        `SELECT name, current_qty FROM pantry_items
         WHERE household_id = ? AND current_qty > 0
           AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)`,
        [householdId]
      )
      : [];
    const pantryNames = new Set(pantry.map(p => p.name.toLowerCase().trim()));

    // Search Instamart for missing items
    const userToken = await getSwiggyToken(req.user.id);
    const enriched = await Promise.all(
      ingredients.map(async (ing) => {
        const inPantry = pantryNames.has(ing.name.toLowerCase().trim());
        let product = null;
        if (!inPantry) {
          try {
            const products = await swiggy.searchProducts(ing.name, userToken);
            product = products[0] || null;
          } catch { /* no match */ }
        }
        return { ...ing, in_pantry: inPantry, product };
      })
    );

    const toBuy      = enriched.filter(i => !i.in_pantry);
    const inPantry   = enriched.filter(i => i.in_pantry);
    const totalCost  = toBuy.reduce((sum, i) => sum + (i.product?.price || 0), 0);

    // Cache recipe for reuse
    const slug = recipeData.dish_name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    await query(
      `INSERT INTO recipes (id, dish_name, dish_slug, ingredients, servings) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (dish_slug) DO UPDATE SET ingredients = EXCLUDED.ingredients, servings = EXCLUDED.servings`,
      [uuidv4(), recipeData.dish_name, slug, JSON.stringify(enriched), servingCount]
    );

    res.json({
      dish_name: recipeData.dish_name,
      servings: recipeData.servings,
      cuisine: recipeData.cuisine,
      instructions: recipeData.instructions,
      ai_provider: recipeData.ai_provider,
      ingredients: enriched,
      items_to_buy: toBuy.length,
      items_in_pantry: inPantry.length,
      total_cost: Math.round(totalCost),
      source: userToken ? 'swiggy' : 'mock',
    });
  } catch (err) {
    logger.error('Recipe parse error:', err.message);
    const status = err.code === 'AI_PROVIDER_UNAVAILABLE' ? 503 : 500;
    res.status(status).json({
      error: status === 503 ? err.message : 'Failed to parse recipe',
    });
  }
});

// ─── POST /cart ────────────────────────────────────────────────────────────────
router.post('/cart', async (req, res) => {
  try {
    const { dish_name, items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one matched item is required' });
    }
    if (items.some(i => !i?.product_id)) {
      return res.status(400).json({ error: 'Each item must include a product_id' });
    }

    const userToken = await getSwiggyToken(req.user.id);

    // Clear existing cart and add recipe items
    await swiggy.clearInstamartCart(userToken);
    await swiggy.updateInstamartCart(
      items.map(i => ({ product_id: i.product_id, quantity: i.quantity || 1 })),
      userToken
    );

    logger.info(`Recipe cart built for ${dish_name}: ${items.length} items`);
    res.json({ message: `Cart ready with ${items.length} items for ${dish_name}`, items });
  } catch (err) {
    logger.error('Recipe cart error:', err.message);
    res.status(500).json({ error: 'Failed to build recipe cart' });
  }
});

module.exports = router;
