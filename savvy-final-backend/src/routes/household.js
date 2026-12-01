/**
 * Household Routes — /api/v1/household
 * POST /           — create a new household
 * POST /join       — join via invite code
 * GET  /           — get current household + members + invite_code
 * GET  /splits     — get latest bill splits for this household
 * GET  /members    — list all members
 */

const express = require('express');
const { randomInt } = require('crypto');
const { v4: uuidv4 } = require('uuid');
const { authenticate } = require('../middleware/auth');
const { query, transaction } = require('../models/db');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

function generateInviteCode() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

async function getUserHousehold(userId) {
  const rows = await query(`SELECT household_id FROM household_members WHERE user_id = ? LIMIT 1`, [userId]);
  return rows[0]?.household_id || null;
}

function validateShoppingItem(item) {
  return item && typeof item.name === 'string' && item.name.trim().length > 0 &&
    item.name.trim().length <= 120 &&
    (item.quantity === undefined || (Number.isFinite(item.quantity) && item.quantity > 0 && item.quantity <= 999)) &&
    (item.unit === undefined || item.unit === null || (typeof item.unit === 'string' && item.unit.trim().length <= 20));
}

// ─── POST / — create household ────────────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const { name } = req.body;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
      return res.status(400).json({ error: 'name must be a non-empty string of at most 80 characters' });
    }
    if (await getUserHousehold(req.user.id)) {
      return res.status(409).json({ error: 'You already belong to a household' });
    }
    const id = uuidv4();
    const inviteCode = generateInviteCode();
    await transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO households (id, name, invite_code, created_by) VALUES (?, ?, ?, ?)`,
        [id, name.trim(), inviteCode, req.user.id]
      );
      await tx.execute(
        `INSERT INTO household_members (id, household_id, user_id, role) VALUES (?, ?, ?, 'admin')`,
        [uuidv4(), id, req.user.id]
      );
    });
    logger.info(`Household created: ${name.trim()} by ${req.user.id}`);
    res.status(201).json({ id, name: name.trim(), invite_code: inviteCode });
  } catch (err) {
    logger.error('Household create error:', err.message);
    res.status(500).json({ error: 'Failed to create household' });
  }
});

// ─── GET /shopping-list ────────────────────────────────────────────────────────
router.get('/shopping-list', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });
    const items = await query(
      `SELECT item.id, item.item_name, item.quantity, item.unit, item.assigned_user_id,
              assignee.name AS assigned_to_name, item.added_by, author.name AS added_by_name,
              item.status, item.created_at, item.purchased_at
       FROM household_shopping_items item
       LEFT JOIN users assignee ON assignee.id = item.assigned_user_id
       JOIN users author ON author.id = item.added_by
       WHERE item.household_id = ?
         AND EXISTS (SELECT 1 FROM household_members hm WHERE hm.household_id = item.household_id AND hm.user_id = ?)
       ORDER BY CASE WHEN item.status = 'needed' THEN 0 ELSE 1 END, item.created_at DESC`,
      [householdId, req.user.id]
    );
    res.json({ items });
  } catch (err) {
    logger.error('Shopping list GET error:', err.message);
    res.status(500).json({ error: 'Failed to fetch household shopping list' });
  }
});

// ─── POST /shopping-list ─────────────────────────────────────────────────────
router.post('/shopping-list', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });
    const { name, quantity = 1, unit = null, assigned_user_id = null } = req.body;
    if (!validateShoppingItem({ name, quantity, unit }) ||
        (assigned_user_id !== null && typeof assigned_user_id !== 'string')) {
      return res.status(400).json({ error: 'Provide a valid item name, quantity, unit, and assignee' });
    }
    if (assigned_user_id) {
      const members = await query(
        `SELECT id FROM household_members WHERE household_id = ? AND user_id = ?`,
        [householdId, assigned_user_id]
      );
      if (members.length === 0) return res.status(400).json({ error: 'Assignee must belong to this household' });
    }

    const id = uuidv4();
    const inserted = await query(
      `INSERT INTO household_shopping_items
         (id, household_id, item_name, quantity, unit, assigned_user_id, added_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (household_id, (LOWER(item_name))) WHERE status = 'needed' DO NOTHING
       RETURNING id`,
      [id, householdId, name.trim(), quantity, unit?.trim() || null, assigned_user_id, req.user.id]
    );
    if (inserted.length === 0) {
      return res.status(409).json({ error: 'That item is already on the household shopping list' });
    }
    res.status(201).json({ id });
  } catch (err) {
    logger.error('Shopping list POST error:', err.message);
    res.status(500).json({ error: 'Failed to add item to household shopping list' });
  }
});

// ─── POST /shopping-list/bulk ────────────────────────────────────────────────
router.post('/shopping-list/bulk', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0 || items.length > 50 || items.some(item => !validateShoppingItem(item))) {
      return res.status(400).json({ error: 'items must contain 1-50 valid names, positive quantities, and units' });
    }

    const result = await transaction(async tx => {
      let added = 0;
      for (const item of items) {
        const inserted = await tx.execute(
          `INSERT INTO household_shopping_items
             (id, household_id, item_name, quantity, unit, added_by)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (household_id, (LOWER(item_name))) WHERE status = 'needed' DO NOTHING
           RETURNING id`,
          [uuidv4(), householdId, item.name.trim(), item.quantity || 1, item.unit?.trim() || null, req.user.id]
        );
        if (inserted.rows.length > 0) added += 1;
      }
      return { added, skipped: items.length - added };
    });
    res.status(201).json(result);
  } catch (err) {
    logger.error('Shopping list bulk POST error:', err.message);
    res.status(500).json({ error: 'Failed to add recipe ingredients to household shopping list' });
  }
});

// ─── PATCH /shopping-list/:id ────────────────────────────────────────────────
router.patch('/shopping-list/:id', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });
    const { status, assigned_user_id } = req.body;
    const fields = [];
    const values = [];
    if (status !== undefined) {
      if (!['needed', 'purchased'].includes(status)) return res.status(400).json({ error: 'status must be needed or purchased' });
      fields.push('status = ?', "purchased_at = CASE WHEN ? = 'purchased' THEN COALESCE(purchased_at, NOW()) ELSE NULL END");
      values.push(status, status);
    }
    if (assigned_user_id !== undefined) {
      if (assigned_user_id !== null && typeof assigned_user_id !== 'string') {
        return res.status(400).json({ error: 'assigned_user_id must be a household member or null' });
      }
      if (assigned_user_id) {
        const members = await query(
          `SELECT id FROM household_members WHERE household_id = ? AND user_id = ?`,
          [householdId, assigned_user_id]
        );
        if (members.length === 0) return res.status(400).json({ error: 'Assignee must belong to this household' });
      }
      fields.push('assigned_user_id = ?');
      values.push(assigned_user_id);
    }
    if (fields.length === 0) return res.status(400).json({ error: 'Provide a status or assigned_user_id to update' });

    values.push(req.params.id, householdId, req.user.id);
    const updated = await query(
      `UPDATE household_shopping_items item SET ${fields.join(', ')}, updated_at = NOW()
       WHERE item.id = ? AND item.household_id = ?
         AND EXISTS (SELECT 1 FROM household_members hm WHERE hm.household_id = item.household_id AND hm.user_id = ?)
       RETURNING item.id`,
      values
    );
    if (updated.length === 0) return res.status(404).json({ error: 'Shopping list item not found' });
    res.json({ message: 'Shopping list item updated' });
  } catch (err) {
    logger.error('Shopping list PATCH error:', err.message);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'That item is already on the needed shopping list' });
    }
    res.status(500).json({ error: 'Failed to update shopping list item' });
  }
});

// ─── DELETE /shopping-list/:id ────────────────────────────────────────────────
router.delete('/shopping-list/:id', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.status(404).json({ error: 'No household found' });
    const deleted = await query(
      `DELETE FROM household_shopping_items item
       WHERE item.id = ? AND item.household_id = ?
         AND EXISTS (SELECT 1 FROM household_members hm WHERE hm.household_id = item.household_id AND hm.user_id = ?)
       RETURNING item.id`,
      [req.params.id, householdId, req.user.id]
    );
    if (deleted.length === 0) return res.status(404).json({ error: 'Shopping list item not found' });
    res.json({ message: 'Shopping list item removed' });
  } catch (err) {
    logger.error('Shopping list DELETE error:', err.message);
    res.status(500).json({ error: 'Failed to remove shopping list item' });
  }
});

// ─── POST /join ───────────────────────────────────────────────────────────────
router.post('/join', async (req, res) => {
  try {
    const { invite_code } = req.body;
    if (typeof invite_code !== 'string' || !/^[A-Z0-9]{6}$/i.test(invite_code.trim())) {
      return res.status(400).json({ error: 'invite_code must be a 6-character code' });
    }

    const households = await query(`SELECT * FROM households WHERE invite_code = ?`, [invite_code.trim().toUpperCase()]);
    if (households.length === 0) return res.status(404).json({ error: 'Invalid invite code' });

    const household = households[0];
    const existing = await query(`SELECT household_id FROM household_members WHERE user_id = ? LIMIT 1`, [req.user.id]);
    if (existing.length > 0) {
      if (existing[0].household_id === household.id) {
        return res.json({ message: 'Already a member', household_id: household.id });
      }
      return res.status(409).json({ error: 'You already belong to another household' });
    }

    await query(
      `INSERT INTO household_members (id, household_id, user_id, role) VALUES (?, ?, ?, 'member')`,
      [uuidv4(), household.id, req.user.id]
    );
    res.json({ message: 'Joined household', household_id: household.id, name: household.name });
  } catch (err) {
    logger.error('Household join error:', err.message);
    res.status(500).json({ error: 'Failed to join household' });
  }
});

// ─── GET / — household details + members ──────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.json({ household: null, members: [], invite_code: null });

    const rows = await query(`SELECT * FROM households WHERE id = ?`, [householdId]);
    const household = rows[0];
    const members = await query(
      `SELECT u.id, u.name, u.email, hm.role, hm.joined_at
       FROM household_members hm
       JOIN users u ON u.id = hm.user_id
       WHERE hm.household_id = ?`,
      [householdId]
    );
    res.json({ ...household, members, invite_code: household.invite_code });
  } catch (err) {
    logger.error('Household GET error:', err.message);
    res.status(500).json({ error: 'Failed to fetch household' });
  }
});

// ─── GET /splits — bill splits for this household ─────────────────────────────
router.get('/splits', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.json({ splits: [] });

    // Get the latest order splits for this household
    const splits = await query(
      `SELECT os.user_id, u.name, os.amount_owed AS amount, os.paid, o.placed_at
       FROM order_splits os
       JOIN orders o ON o.id = os.order_id
       JOIN users u ON u.id = os.user_id
       WHERE o.household_id = ?
       ORDER BY o.placed_at DESC
       LIMIT 20`,
      [householdId]
    );
    res.json({ splits });
  } catch (err) {
    logger.error('Splits GET error:', err.message);
    res.status(500).json({ error: 'Failed to fetch splits' });
  }
});

// ─── GET /members ─────────────────────────────────────────────────────────────
router.get('/members', async (req, res) => {
  try {
    const householdId = await getUserHousehold(req.user.id);
    if (!householdId) return res.json({ members: [] });
    const members = await query(
      `SELECT u.id, u.name, u.email, hm.role, hm.joined_at
       FROM household_members hm JOIN users u ON u.id = hm.user_id
       WHERE hm.household_id = ?`,
      [householdId]
    );
    res.json({ members });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch members' });
  }
});

module.exports = router;
