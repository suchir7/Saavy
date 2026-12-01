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
