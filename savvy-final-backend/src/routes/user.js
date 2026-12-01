/**
 * User Routes — /api/v1/user
 *
 * GET  /me          — get current user profile
 * PATCH /me         — update profile (health mode, dietary preference, payment)
 * PUT   /me         — alias for PATCH /me
 * PATCH /push-token — save Expo push token
 */

const express = require('express');
const { authenticate } = require('../middleware/auth');
const { query } = require('../models/db');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

router.get('/me', async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, name, email, phone, health_mode, dietary_preference,
              outside_order_streak, preferred_payment, city, created_at
       FROM users WHERE id = ?`,
      [req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'User not found' });
    res.json({ user: rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

async function updateProfileHandler(req, res) {
  try {
    const allowed = ['name', 'phone', 'health_mode', 'dietary_preference',
                     'preferred_payment', 'payment_handle', 'city', 'cook_streak_limit'];
    const dietaryPreferences = ['none', 'vegetarian', 'vegan', 'high_protein', 'low_oil'];
    const paymentMethods = ['upi', 'credit_card', 'debit_card', 'wallet'];
    const validators = {
      name: value => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 100,
      phone: value => value === null || (typeof value === 'string' && /^[+\d -]{7,15}$/.test(value)),
      health_mode: value => typeof value === 'boolean',
      dietary_preference: value => dietaryPreferences.includes(value),
      preferred_payment: value => paymentMethods.includes(value),
      payment_handle: value => value === null || (typeof value === 'string' && value.length <= 100),
      city: value => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 80,
      cook_streak_limit: value => Number.isInteger(value) && value >= 1 && value <= 30,
    };
    const fields = [];
    const values = [];

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (!validators[key](req.body[key])) {
          return res.status(400).json({ error: `Invalid value for ${key}` });
        }
        fields.push(`${key} = ?`);
        values.push(['name', 'city'].includes(key) ? req.body[key].trim() : req.body[key]);
      }
    }

    if (fields.length === 0) return res.status(400).json({ error: 'No valid fields to update' });

    fields.push('updated_at = NOW()');
    values.push(req.user.id);
    await query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
    res.json({ message: 'Profile updated' });
  } catch (err) {
    logger.error('User PATCH error:', err.message);
    res.status(500).json({ error: 'Failed to update profile' });
  }
}

router.patch('/me', updateProfileHandler);
router.put('/me', updateProfileHandler);

router.patch('/push-token', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'token is required' });
    await query(`UPDATE users SET expo_push_token = ?, updated_at = NOW() WHERE id = ?`, [token, req.user.id]);
    res.json({ message: 'Push token saved' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save push token' });
  }
});

module.exports = router;
