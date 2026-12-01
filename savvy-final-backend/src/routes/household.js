/**
 * Household Routes — /api/v1/household
 * POST /           — create a new household
 * POST /join       — join via invite code
 * GET  /           — get current household + members + invite_code
 * GET  /splits     — get latest bill splits for this household
 * GET  /members    — list all members
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { authenticate } = require('../middleware/auth');
const { query } = require('../models/db');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

function generateInviteCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

async function getUserHousehold(userId) {
  const rows = await query(`SELECT household_id FROM household_members WHERE user_id = ? LIMIT 1`, [userId]);
  return rows[0]?.household_id || null;
}

// ─── POST / — create household ────────────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'name is required' });
    const id = uuidv4();
    const inviteCode = generateInviteCode();
    await query(
      `INSERT INTO households (id, name, invite_code, created_by) VALUES (?, ?, ?, ?)`,
      [id, name, inviteCode, req.user.id]
    );
    await query(
      `INSERT INTO household_members (id, household_id, user_id, role) VALUES (?, ?, ?, 'admin')`,
      [uuidv4(), id, req.user.id]
    );
    logger.info(`Household created: ${name} by ${req.user.id}`);
    res.status(201).json({ id, name, invite_code: inviteCode });
  } catch (err) {
    logger.error('Household create error:', err.message);
    res.status(500).json({ error: 'Failed to create household' });
  }
});

// ─── POST /join ───────────────────────────────────────────────────────────────
router.post('/join', async (req, res) => {
  try {
    const { invite_code } = req.body;
    if (!invite_code) return res.status(400).json({ error: 'invite_code is required' });

    const households = await query(`SELECT * FROM households WHERE invite_code = ?`, [invite_code.toUpperCase()]);
    if (households.length === 0) return res.status(404).json({ error: 'Invalid invite code' });

    const household = households[0];
    // Check not already a member
    const existing = await query(
      `SELECT id FROM household_members WHERE household_id = ? AND user_id = ?`,
      [household.id, req.user.id]
    );
    if (existing.length > 0) return res.json({ message: 'Already a member', household_id: household.id });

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
