/**
 * Order Routes — /api/v1/order
 *
 * POST /           — create a new order record
 * GET  /history    — user's order history
 * GET  /:id        — single order detail
 * POST /:id/split  — calculate roommate split for a shared order
 * PATCH /:id/status — update order status (called by webhook / cron)
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { authenticate } = require('../middleware/auth');
const { query, transaction } = require('../models/db');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

async function findAccessibleOrder(orderId, userId) {
  const rows = await query(
    `SELECT o.* FROM orders o
     WHERE o.id = ?
       AND (
         o.user_id = ?
         OR EXISTS (
           SELECT 1 FROM household_members hm
           WHERE hm.household_id = o.household_id AND hm.user_id = ?
         )
       )`,
    [orderId, userId, userId]
  );
  return rows[0] || null;
}

// ─── POST / ───────────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const userId = req.user.id;
    const {
      order_type, source = 'manual',
      subtotal, discount_applied = 0, final_amount,
      coupon_code, payment_method,
      ai_query, ai_reasoning,
      household_id, items = [], // [{ item_name, item_id, quantity, unit_price }]
    } = req.body;

    if (!order_type || subtotal == null || final_amount == null) {
      return res.status(400).json({ error: 'order_type, subtotal, and final_amount are required' });
    }
    if (!Array.isArray(items) || items.some(item => !item || typeof item !== 'object')) {
      return res.status(400).json({ error: 'items must be an array of objects' });
    }

    const householdId = household_id || null;
    if (items.some(item => item.added_by && item.added_by !== userId)) {
      return res.status(403).json({ error: 'You cannot assign order items to another user' });
    }

    if (householdId) {
      const members = await query(
        `SELECT user_id FROM household_members
         WHERE household_id = ? AND user_id = ?`,
        [householdId, userId]
      );
      if (members.length === 0) {
        return res.status(403).json({ error: 'You must belong to the household to create a shared order' });
      }
    }

    const orderId = uuidv4();

    await transaction(async (conn) => {
      // Insert order
      await conn.execute(
        `INSERT INTO orders
           (id, user_id, household_id, order_type, source, subtotal, discount_applied,
            final_amount, coupon_code, payment_method, ai_query, ai_reasoning)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderId, userId, householdId, order_type, source,
         subtotal, discount_applied, final_amount,
         coupon_code || null, payment_method || null,
         ai_query || null, ai_reasoning || null]
      );

      // Insert order items
      for (const item of items) {
        const total = item.quantity * item.unit_price;
        await conn.execute(
          `INSERT INTO order_items (id, order_id, user_id, item_name, item_id, quantity, unit_price, total_price)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [uuidv4(), orderId, item.added_by || userId,
           item.item_name, item.item_id || null,
           item.quantity || 1, item.unit_price, total]
        );
      }

      // Track regular places (Feature 8)
      if (req.body.place_id && req.body.place_name) {
        await conn.execute(
          `INSERT INTO user_regular_places (id, user_id, swiggy_place_id, place_name, place_type, last_ordered_at)
           VALUES (?, ?, ?, ?, ?, NOW())
           ON CONFLICT (user_id, swiggy_place_id) DO UPDATE SET order_count = user_regular_places.order_count + 1, last_ordered_at = NOW()`,
          [uuidv4(), userId, req.body.place_id, req.body.place_name, order_type === 'grocery' ? 'store' : order_type]
        );
      }

      // Track frequent items for grocery orders (Feature 7)
      if (order_type === 'grocery') {
        for (const item of items) {
          if (item.item_id) {
            await conn.execute(
              `INSERT INTO user_frequent_items (id, user_id, instamart_item_id, item_name, last_ordered_at)
               VALUES (?, ?, ?, ?, NOW())
               ON CONFLICT (user_id, instamart_item_id) DO UPDATE SET order_count = user_frequent_items.order_count + 1, last_ordered_at = NOW()`,
              [uuidv4(), userId, item.item_id, item.item_name]
            );
          }
        }
      }

      // Increment outside_order_streak for food orders (Feature 5)
      if (order_type === 'food') {
        await conn.execute(
          `UPDATE users SET outside_order_streak = outside_order_streak + 1 WHERE id = ?`,
          [userId]
        );
      }
    });

    logger.info(`Order created: ${orderId} [${order_type}] for user ${userId}`);
    res.status(201).json({ message: 'Order recorded', order_id: orderId });
  } catch (err) {
    logger.error('Order POST error:', err.message);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// ─── GET /history ─────────────────────────────────────────────────────────────
router.get('/history', async (req, res) => {
  try {
    const { limit = 20, offset = 0, type } = req.query;
    const params = [req.user.id];
    let typeClause = '';
    if (type) { typeClause = 'AND order_type = ?'; params.push(type); }

    const orders = await query(
      `SELECT * FROM orders WHERE user_id = ? ${typeClause}
       ORDER BY placed_at DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), parseInt(offset)]
    );
    res.json({ orders });
  } catch (err) {
    logger.error('Order history error:', err.message);
    res.status(500).json({ error: 'Failed to fetch order history' });
  }
});

// ─── GET /:id ─────────────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const order = await findAccessibleOrder(req.params.id, req.user.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const items = await query(
      `SELECT oi.*, u.name as added_by_name FROM order_items oi
       JOIN users u ON u.id = oi.user_id WHERE oi.order_id = ?`,
      [req.params.id]
    );

    res.json({ order, items });
  } catch (err) {
    logger.error('Order GET error:', err.message);
    res.status(500).json({ error: 'Failed to fetch order' });
  }
});

// ─── POST /:id/split ──────────────────────────────────────────────────────────
// Calculate and store roommate split for a shared household order
router.post('/:id/split', async (req, res) => {
  try {
    const orderId = req.params.id;

    const order = await findAccessibleOrder(orderId, req.user.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!order.household_id) {
      return res.status(400).json({ error: 'This order is not linked to a household' });
    }

    // Get all items with who added them
    const items = await query(
      `SELECT user_id, SUM(total_price) as subtotal FROM order_items
       WHERE order_id = ? GROUP BY user_id`,
      [orderId]
    );

    // Calculate proportional discount per person
    const discountRatio = order.subtotal > 0 ? order.discount_applied / order.subtotal : 0;
    const splits = items.map(item => ({
      user_id: item.user_id,
      amount_owed: parseFloat((item.subtotal * (1 - discountRatio)).toFixed(2)),
    }));

    // Store splits
    for (const split of splits) {
      await query(
        `INSERT INTO order_splits (id, order_id, user_id, amount_owed)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (order_id, user_id) DO UPDATE SET amount_owed = EXCLUDED.amount_owed`,
        [uuidv4(), orderId, split.user_id, split.amount_owed]
      );
    }

    // Enrich with user names
    const enriched = [];
    for (const split of splits) {
      const users = await query(`SELECT name FROM users WHERE id = ?`, [split.user_id]);
      enriched.push({ ...split, name: users[0]?.name || 'Unknown' });
    }

    res.json({ order_id: orderId, total: order.final_amount, splits: enriched });
  } catch (err) {
    logger.error('Split error:', err.message);
    res.status(500).json({ error: 'Failed to calculate split' });
  }
});

// ─── PATCH /:id/status ────────────────────────────────────────────────────────
router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['pending', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${validStatuses.join(', ')}` });
    }

    const updates = ['status = ?'];
    const values = [status];

    if (status === 'delivered') {
      updates.push('delivered_at = NOW()');
      // Reset outside_order_streak if it was a food delivery — handled in order creation
    }

    values.push(req.params.id, req.user.id);
    const updated = await query(
      `UPDATE orders SET ${updates.join(', ')} WHERE id = ? AND user_id = ? RETURNING id`,
      values
    );
    if (updated.length === 0) return res.status(404).json({ error: 'Order not found' });

    res.json({ message: 'Order status updated', status });
  } catch (err) {
    logger.error('Order status update error:', err.message);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

module.exports = router;
