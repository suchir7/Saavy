/**
 * Auth Routes — /api/v1/auth
 * POST /register
 * POST /login
 * POST /refresh
 *
 * BUG FIX: module.exports was placed BEFORE the /refresh route definition,
 * so /refresh was never registered. Moved export to end of file.
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { query } = require('../models/db');
const logger = require('../utils/logger');

const router = express.Router();

// ─── Token helper ─────────────────────────────────────────────────────────────
function signToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

// ─── POST /register ───────────────────────────────────────────────────────────
router.post('/register', async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email and password are required' });
    }

    const existing = await query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const id = uuidv4();
    const password_hash = await bcrypt.hash(password, 12);

    await query(
      `INSERT INTO users (id, name, email, phone, password_hash) VALUES (?, ?, ?, ?, ?)`,
      [id, name, email, phone || null, password_hash]
    );

    const token = signToken({ id, email });
    logger.info(`New user registered: ${email}`);

    res.status(201).json({
      message: 'Account created successfully',
      token,
      user: { id, name, email, health_mode: false, dietary_preference: null, household_id: null },
    });
  } catch (err) {
    logger.error('Register error:', err.message);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// ─── POST /login ──────────────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required' });
    }

    const rows = await query('SELECT * FROM users WHERE email = ?', [email]);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Get household if member
    const hRows = await query(
      `SELECT household_id FROM household_members WHERE user_id = ? LIMIT 1`,
      [user.id]
    );
    const household_id = hRows[0]?.household_id || null;

    const token = signToken({ id: user.id, email: user.email, household_id });

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        health_mode: !!user.health_mode,
        dietary_preference: user.dietary_preference,
        household_id,
      },
    });
  } catch (err) {
    logger.error('Login error:', err.message);
    res.status(500).json({ error: 'Login failed' });
  }
});

// ─── POST /refresh ────────────────────────────────────────────────────────────
// Validates existing JWT and issues a fresh one (used on app session restore)
router.post('/refresh', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }
    const token = authHeader.split(' ')[1];
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const newToken = signToken({
      id: payload.id,
      email: payload.email,
      household_id: payload.household_id,
    });
    res.json({ token: newToken });
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
});

// ─── IMPORTANT: export AFTER all routes are defined ──────────────────────────
module.exports = router;
