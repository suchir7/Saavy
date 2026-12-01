const express = require('express');
const { query } = require('../models/db');
const logger = require('../utils/logger');

const router = express.Router();

router.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'savvy-backend',
    version: '1.0.0',
    time: new Date().toISOString(),
  });
});

router.get('/ready', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ready', database: 'connected' });
  } catch (err) {
    logger.warn('Readiness check failed:', err.message);
    res.status(503).json({ status: 'not_ready', database: 'unavailable' });
  }
});

module.exports = router;
