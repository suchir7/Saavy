/**
 * Pantry Routes — /api/v1/pantry
 * GET    /             list all pantry items for household
 * POST   /             add item manually
 * PUT    /:id          update item qty/settings
 * DELETE /:id          remove item
 * GET    /low-stock    items at or below refill threshold
 * POST   /sync-order   auto-add items after Instamart order
 * GET    /goto-items   Swiggy "your_go_to_items" → suggest for pantry
 * POST   /auto-refill  build Instamart cart from low-stock items
 */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { authenticate } = require('../middleware/auth');
const { query, transaction } = require('../models/db');
const { suggestMeals } = require('../ai');
const swiggy = require('../services/swiggy');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

// ─── Helper: get user's swiggy token ─────────────────────────────────────────
async function getSwiggyToken(userId) {
  const rows = await query(
    `SELECT swiggy_access_token, swiggy_token_expires_at FROM users WHERE id = ?`, [userId]
  );
  const u = rows[0];
  if (!u?.swiggy_access_token) return null;
  if (u.swiggy_token_expires_at && u.swiggy_token_expires_at < Date.now()) return null;
  return u.swiggy_access_token;
}

async function getUserHousehold(userId) {
  const rows = await query(`SELECT household_id FROM household_members WHERE user_id = ? LIMIT 1`, [userId]);
  return rows[0]?.household_id || null;
}

function isValidDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// ─── GET / ────────────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found. Join or create one first.' });
    const items = await query(`SELECT * FROM pantry_items WHERE household_id = ? ORDER BY category, name`, [householdId]);
    res.json({ items });
  } catch (err) {
    logger.error('Pantry GET error:', err.message);
    res.status(500).json({ error: 'Failed to fetch pantry' });
  }
});

// ─── POST /meal-suggestions ───────────────────────────────────────────────────
router.post('/meal-suggestions', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'Join or create a household to use pantry meal planning.' });

    const { dietary_preference } = req.body;
    const allowedPreferences = ['none', 'vegetarian', 'vegan', 'high_protein', 'low_oil'];
    if (dietary_preference !== undefined && !allowedPreferences.includes(dietary_preference)) {
      return res.status(400).json({ error: 'dietary_preference is invalid' });
    }

    const [pantry, profile] = await Promise.all([
      query(
        `SELECT name, current_qty, unit, expires_at
         FROM pantry_items
         WHERE household_id = ? AND current_qty > 0
           AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)
         ORDER BY CASE WHEN expires_at IS NULL THEN 1 ELSE 0 END, expires_at ASC
         LIMIT 40`,
        [householdId]
      ),
      query(`SELECT dietary_preference, health_mode FROM users WHERE id = ?`, [req.user.id]),
    ]);
    if (pantry.length === 0) {
      return res.status(409).json({ error: 'Your pantry has no available items yet. Add ingredients to get meal ideas.' });
    }

    const preference = dietary_preference || profile[0]?.dietary_preference || 'none';
    const result = await suggestMeals(pantry, {
      dietaryPreference: preference,
      healthMode: Boolean(profile[0]?.health_mode),
    });
    res.json({ ...result, pantry_item_count: pantry.length });
  } catch (err) {
    logger.error('Pantry meal suggestions error:', err.message);
    const status = err.code === 'AI_PROVIDER_UNAVAILABLE' ? 503 : 500;
    res.status(status).json({
      error: status === 503 ? err.message : 'Failed to generate pantry meal suggestions',
    });
  }
});

// ─── GET /low-stock ───────────────────────────────────────────────────────────
router.get('/low-stock', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });
    const items = await query(
      `SELECT * FROM pantry_items WHERE household_id = ? AND total_qty > 0 AND (current_qty / total_qty) <= refill_threshold ORDER BY (current_qty / total_qty) ASC`,
      [householdId]
    );
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch low-stock items' });
  }
});

// ─── GET /goto-items — Swiggy frequently ordered items ────────────────────────
router.get('/goto-items', async (req, res) => {
  try {
    const userToken = await getSwiggyToken(req.user.id);
    const products = await swiggy.getGoToItems(userToken);

    // Also fetch current pantry to flag what's already tracked
    const householdId = await getUserHousehold(req.user.id);
    let pantryIds = new Set();
    if (householdId) {
      const pantry = await query(`SELECT instamart_item_id FROM pantry_items WHERE household_id = ?`, [householdId]);
      pantryIds = new Set(pantry.map(p => p.instamart_item_id).filter(Boolean));
    }

    const enriched = products.map(p => ({
      ...p,
      already_in_pantry: pantryIds.has(p.id),
    }));

    res.json({ items: enriched, source: userToken ? 'swiggy' : 'mock' });
  } catch (err) {
    logger.error('goto-items error:', err.message);
    res.status(500).json({ error: 'Failed to fetch go-to items' });
  }
});

// ─── POST /auto-refill — build Instamart cart for low-stock items ─────────────
router.post('/auto-refill', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });

    const lowItems = await query(
      `SELECT * FROM pantry_items WHERE household_id = ? AND total_qty > 0 AND (current_qty / total_qty) <= refill_threshold AND instamart_item_id IS NOT NULL AND auto_refill = TRUE`,
      [householdId]
    );

    if (lowItems.length === 0) return res.json({ message: 'Nothing to refill right now', cart: [] });

    const userToken = await getSwiggyToken(req.user.id);
    // Build cart items for Instamart
    const cartItems = lowItems.map(item => ({
      product_id: item.instamart_item_id,
      quantity: 1, // default to 1 unit restock
    }));

    // Push to Instamart cart via MCP
    let cartResult = null;
    try {
      await swiggy.clearInstamartCart(userToken);
      cartResult = await swiggy.updateInstamartCart(cartItems, userToken);
    } catch (e) {
      logger.warn('Could not update Instamart cart:', e.message);
    }

    res.json({
      message: `Auto-refill cart ready with ${lowItems.length} item(s)`,
      items: lowItems.map(i => ({ name: i.name, qty: 1, unit: i.unit, instamart_item_id: i.instamart_item_id })),
      cart: cartResult,
      source: userToken ? 'swiggy' : 'mock',
    });
  } catch (err) {
    logger.error('Auto-refill error:', err.message);
    res.status(500).json({ error: 'Failed to build auto-refill cart' });
  }
});

// ─── POST / ───────────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });

    const { name, category, unit, total_qty, instamart_item_id, depletion_rate, expires_at, auto_refill = true } = req.body;
    const totalQty = total_qty;
    const depletionRate = depletion_rate === undefined ? null : depletion_rate;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120 ||
        !Number.isFinite(totalQty) || totalQty <= 0 ||
        (depletionRate !== null && (!Number.isFinite(depletionRate) || depletionRate <= 0)) ||
        (expires_at !== undefined && expires_at !== null && !isValidDateOnly(expires_at)) ||
        typeof auto_refill !== 'boolean') {
      return res.status(400).json({ error: 'Provide a valid name, positive total_qty and depletion_rate, and boolean auto_refill' });
    }

    let estimated_empty_at = null;
    if (depletionRate) {
      const d = new Date();
      d.setDate(d.getDate() + Math.floor(totalQty / depletionRate));
      estimated_empty_at = d.toISOString().split('T')[0];
    }

    const id = uuidv4();
    await query(
      `INSERT INTO pantry_items (id, household_id, instamart_item_id, name, category, unit, total_qty, current_qty, depletion_rate, estimated_empty_at, expires_at, auto_refill, last_restocked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [id, householdId, instamart_item_id||null, name.trim(), category||null, unit||null, totalQty, totalQty, depletionRate, estimated_empty_at, expires_at || null, auto_refill]
    );
    res.status(201).json({ message: 'Item added to pantry', id });
  } catch (err) {
    logger.error('Pantry POST error:', err.message);
    res.status(500).json({ error: 'Failed to add item' });
  }
});

// ─── PUT /:id ─────────────────────────────────────────────────────────────────
router.put('/:id', async (req, res) => {
  try {
    const { current_qty, total_qty, depletion_rate, auto_refill, expires_at } = req.body;
    const fields = [], values = [];
    if (current_qty !== undefined) {
      const currentQty = current_qty;
      if (!Number.isFinite(currentQty) || currentQty < 0) return res.status(400).json({ error: 'current_qty must be a non-negative number' });
      fields.push('current_qty = ?'); values.push(currentQty);
    }
    if (total_qty !== undefined) {
      const totalQty = total_qty;
      if (!Number.isFinite(totalQty) || totalQty <= 0) return res.status(400).json({ error: 'total_qty must be a positive number' });
      fields.push('total_qty = ?'); values.push(totalQty);
    }
    if (depletion_rate !== undefined) {
      const depletionRate = depletion_rate;
      if (depletionRate !== null && (!Number.isFinite(depletionRate) || depletionRate <= 0)) return res.status(400).json({ error: 'depletion_rate must be a positive number or null' });
      fields.push('depletion_rate = ?'); values.push(depletionRate);
    }
    if (auto_refill !== undefined) {
      if (typeof auto_refill !== 'boolean') return res.status(400).json({ error: 'auto_refill must be a boolean' });
      fields.push('auto_refill = ?'); values.push(auto_refill);
    }
    if (expires_at !== undefined) {
      if (expires_at !== null && !isValidDateOnly(expires_at)) return res.status(400).json({ error: 'expires_at must be a valid YYYY-MM-DD date or null' });
      fields.push('expires_at = ?'); values.push(expires_at);
    }
    if (!fields.length) return res.status(400).json({ error: 'No fields to update' });
    const existing = await query(
      `SELECT current_qty, total_qty FROM pantry_items
       WHERE id = ? AND EXISTS (
         SELECT 1 FROM household_members hm
         WHERE hm.household_id = pantry_items.household_id AND hm.user_id = ?
       )`,
      [req.params.id, req.user.id]
    );
    if (existing.length === 0) return res.status(404).json({ error: 'Pantry item not found' });
    const nextCurrent = current_qty === undefined ? Number(existing[0].current_qty) : Number(current_qty);
    const nextTotal = total_qty === undefined ? Number(existing[0].total_qty) : Number(total_qty);
    if (nextCurrent > nextTotal) {
      return res.status(400).json({ error: 'current_qty cannot exceed total_qty' });
    }
    fields.push('updated_at = NOW()');
    values.push(req.params.id, req.user.id);
    const updated = await query(
      `UPDATE pantry_items SET ${fields.join(', ')}
       WHERE id = ? AND EXISTS (
         SELECT 1 FROM household_members hm
         WHERE hm.household_id = pantry_items.household_id AND hm.user_id = ?
       )
       RETURNING id`,
      values
    );
    if (updated.length === 0) return res.status(404).json({ error: 'Pantry item not found' });
    res.json({ message: 'Pantry item updated' });
  } catch (err) {
    logger.error('Pantry PUT error:', err.message);
    res.status(500).json({ error: 'Failed to update item' });
  }
});

// ─── DELETE /:id ──────────────────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await query(
      `DELETE FROM pantry_items
       WHERE id = ? AND EXISTS (
         SELECT 1 FROM household_members hm
         WHERE hm.household_id = pantry_items.household_id AND hm.user_id = ?
       )
       RETURNING id`,
      [req.params.id, req.user.id]
    );
    if (deleted.length === 0) return res.status(404).json({ error: 'Pantry item not found' });
    res.json({ message: 'Item removed' });
  } catch (err) {
    logger.error('Pantry DELETE error:', err.message);
    res.status(500).json({ error: 'Failed to delete item' });
  }
});

// ─── POST /sync-order ─────────────────────────────────────────────────────────
router.post('/sync-order', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });
    const { items } = req.body;
    if (!Array.isArray(items) || items.some(item =>
      !item || typeof item.instamart_item_id !== 'string' || !item.instamart_item_id.trim() ||
      typeof item.name !== 'string' || !item.name.trim() ||
      !Number.isFinite(item.qty) || item.qty <= 0
    )) {
      return res.status(400).json({ error: 'items must contain a valid item id, name, and positive quantity' });
    }

    await transaction(async (tx) => {
      for (const item of items) {
        const quantity = item.qty;
        const [existing] = await tx.query(
          `SELECT id, current_qty, total_qty FROM pantry_items WHERE household_id = ? AND instamart_item_id = ?`,
          [householdId, item.instamart_item_id]
        );
        if (existing.length > 0) {
          await tx.execute(
            `UPDATE pantry_items SET current_qty = ?, total_qty = ?, last_restocked_at = NOW() WHERE id = ?`,
            [Number(existing[0].current_qty) + quantity, Number(existing[0].total_qty) + quantity, existing[0].id]
          );
        } else {
          await tx.execute(
            `INSERT INTO pantry_items (id, household_id, instamart_item_id, name, unit, total_qty, current_qty, last_restocked_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
            [uuidv4(), householdId, item.instamart_item_id, item.name.trim(), item.unit||null, quantity, quantity]
          );
        }
      }
    });
    res.json({ message: `Pantry synced with ${items.length} item(s)` });
  } catch (err) {
    logger.error('Pantry sync error:', err.message);
    res.status(500).json({ error: 'Failed to sync pantry' });
  }
});

module.exports = router;
