/**
 * Alert Routes — /api/v1/alert
 *
 * GET /notifications — user's notification history
 */

const express = require('express');
const { authenticate } = require('../middleware/auth');
const { query } = require('../models/db');

const router = express.Router();
router.use(authenticate);

router.get('/notifications', async (req, res) => {
  try {
    const { limit = 30 } = req.query;
    const rows = await query(
      `SELECT * FROM notifications_log WHERE user_id = ?
       ORDER BY sent_at DESC LIMIT ?`,
      [req.user.id, parseInt(limit)]
    );
    res.json({ notifications: rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

module.exports = router;
