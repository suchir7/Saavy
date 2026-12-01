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
const { query } = require('../models/db');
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

    const { name, category, unit, total_qty, instamart_item_id, depletion_rate, auto_refill = true } = req.body;
    if (!name || !total_qty) return res.status(400).json({ error: 'name and total_qty are required' });

    let estimated_empty_at = null;
    if (depletion_rate && total_qty) {
      const d = new Date();
      d.setDate(d.getDate() + Math.floor(total_qty / depletion_rate));
      estimated_empty_at = d.toISOString().split('T')[0];
    }

    const id = uuidv4();
    await query(
      `INSERT INTO pantry_items (id, household_id, instamart_item_id, name, category, unit, total_qty, current_qty, depletion_rate, estimated_empty_at, auto_refill, last_restocked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [id, householdId, instamart_item_id||null, name, category||null, unit||null, total_qty, total_qty, depletion_rate||null, estimated_empty_at, Boolean(auto_refill)]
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
    const { current_qty, total_qty, depletion_rate, auto_refill } = req.body;
    const fields = [], values = [];
    if (current_qty  !== undefined) { fields.push('current_qty = ?');  values.push(current_qty); }
    if (total_qty    !== undefined) { fields.push('total_qty = ?');    values.push(total_qty); }
    if (depletion_rate !== undefined) { fields.push('depletion_rate = ?'); values.push(depletion_rate); }
    if (auto_refill  !== undefined) { fields.push('auto_refill = ?');  values.push(Boolean(auto_refill)); }
    if (!fields.length) return res.status(400).json({ error: 'No fields to update' });
    fields.push('updated_at = NOW()');
    values.push(req.params.id);
    await query(`UPDATE pantry_items SET ${fields.join(', ')} WHERE id = ?`, values);
    res.json({ message: 'Pantry item updated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update item' });
  }
});

// ─── DELETE /:id ──────────────────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    await query(`DELETE FROM pantry_items WHERE id = ?`, [req.params.id]);
    res.json({ message: 'Item removed' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete item' });
  }
});

// ─── POST /sync-order ─────────────────────────────────────────────────────────
router.post('/sync-order', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });
    const { items } = req.body;
    if (!items || !Array.isArray(items)) return res.status(400).json({ error: 'items array required' });

    for (const item of items) {
      const existing = await query(
        `SELECT id, current_qty, total_qty FROM pantry_items WHERE household_id = ? AND instamart_item_id = ?`,
        [householdId, item.instamart_item_id]
      );
      if (existing.length > 0) {
        await query(
          `UPDATE pantry_items SET current_qty = ?, total_qty = ?, last_restocked_at = NOW() WHERE id = ?`,
          [parseFloat(existing[0].current_qty) + parseFloat(item.qty), parseFloat(existing[0].total_qty) + parseFloat(item.qty), existing[0].id]
        );
      } else {
        await query(
          `INSERT INTO pantry_items (id, household_id, instamart_item_id, name, unit, total_qty, current_qty, last_restocked_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
          [uuidv4(), householdId, item.instamart_item_id, item.name, item.unit||null, item.qty, item.qty]
        );
      }
    }
    res.json({ message: `Pantry synced with ${items.length} item(s)` });
  } catch (err) {
    logger.error('Pantry sync error:', err.message);
    res.status(500).json({ error: 'Failed to sync pantry' });
  }
});

module.exports = router;
