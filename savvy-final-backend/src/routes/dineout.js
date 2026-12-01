/**
 * Dineout Routes — /api/v1/dineout
 * POST /search — search restaurants with location and value filters
 */
const express = require('express');
const { authenticate } = require('../middleware/auth');
const { query } = require('../models/db');
const swiggy = require('../services/swiggy');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

router.post('/search', async (req, res) => {
  try {
    const {
      query: searchQuery = '',
      location,
      cuisine = '',
      budget_per_person,
      max_distance_km,
      min_rating = 0,
    } = req.body;

    if (typeof searchQuery !== 'string' || searchQuery.trim().length > 120 ||
        typeof cuisine !== 'string' || cuisine.trim().length > 60 ||
        (location !== undefined && (typeof location !== 'string' || location.trim().length > 100)) ||
        (budget_per_person !== undefined && (!Number.isFinite(budget_per_person) || budget_per_person < 1 || budget_per_person > 50000)) ||
        (max_distance_km !== undefined && (!Number.isFinite(max_distance_km) || max_distance_km < 1 || max_distance_km > 100)) ||
        !Number.isFinite(min_rating) || min_rating < 0 || min_rating > 5) {
      return res.status(400).json({ error: 'Search filters contain invalid values' });
    }

    const users = await query(
      `SELECT city, swiggy_access_token, swiggy_token_expires_at FROM users WHERE id = ?`,
      [req.user.id]
    );
    const user = users[0];
    const tokenExpired = user?.swiggy_token_expires_at && Number(user.swiggy_token_expires_at) < Date.now();
    const accessToken = user?.swiggy_access_token && !tokenExpired ? user.swiggy_access_token : null;
    const searchLocation = location?.trim() || user?.city || 'Hyderabad';
    const results = await swiggy.searchDineout({
      query: [searchQuery.trim(), cuisine.trim()].filter(Boolean).join(' '),
      location: searchLocation,
      budget: budget_per_person,
      maxDistanceKm: max_distance_km,
      minRating: min_rating,
    }, accessToken);

    res.json({
      results,
      location: searchLocation,
      source: swiggy.MCP_AVAILABLE && accessToken ? 'swiggy' : 'mock',
    });
  } catch (err) {
    logger.error('Dineout search error:', err.message);
    res.status(500).json({ error: 'Failed to search Dineout restaurants' });
  }
});

module.exports = router;
