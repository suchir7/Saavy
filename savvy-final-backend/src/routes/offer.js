/**
 * Offer Routes — /api/v1/offer
 *
 * POST /best      — given a cart and payment mode, return best offer combination
 * GET  /available — list all current offers from Swiggy MCP (proxied)
 */

const express = require('express');
const { authenticate } = require('../middleware/auth');
const { query } = require('../models/db');
const swiggy = require('../services/swiggy');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

async function getSwiggyToken(userId) {
  const rows = await query(
    `SELECT swiggy_access_token, swiggy_token_expires_at FROM users WHERE id = ?`,
    [userId]
  );
  const user = rows[0];
  if (!user?.swiggy_access_token) return null;
  if (user.swiggy_token_expires_at && Number(user.swiggy_token_expires_at) < Date.now()) return null;
  return user.swiggy_access_token;
}

// ─── POST /best ───────────────────────────────────────────────────────────────
// Matches available offers to user's payment mode and returns best combination
router.post('/best', async (req, res) => {
  try {
    const { cart_total, place_id, order_type = 'food' } = req.body;
    const cartTotal = Number(cart_total);
    if (!Number.isFinite(cartTotal) || cartTotal <= 0) {
      return res.status(400).json({ error: 'cart_total must be a positive number' });
    }
    if (!['food', 'dineout'].includes(order_type)) {
      return res.status(400).json({ error: 'order_type must be food or dineout' });
    }

    const userId = req.user.id;

    // Get user's preferred payment method
    const users = await query(
      `SELECT preferred_payment, payment_handle FROM users WHERE id = ?`, [userId]
    );
    const user = users[0];
    const paymentMode = user?.preferred_payment || 'upi';

    // Fetch offers from Swiggy MCP
    let offers = [];
    try {
      const userToken = await getSwiggyToken(userId);
      offers = await swiggy.getOffers({ place_id, order_type }, userToken);
    } catch (e) {
      logger.warn('Could not fetch Swiggy offers:', e.message);
    }

    // Score offers by savings amount
    const matched = offers
      .filter(offer => {
        if (Number(offer.min_order || 0) > cartTotal) return false;
        // Filter by payment mode compatibility
        if (offer.payment_modes && offer.payment_modes.length > 0) {
          return offer.payment_modes.includes(paymentMode);
        }
        return true; // universal offer
      })
      .map(offer => {
        const savings = Math.min(cartTotal, calculateSavings(offer, cartTotal));
        return { ...offer, savings_inr: savings };
      })
      .filter(offer => offer.savings_inr > 0)
      .sort((a, b) => b.savings_inr - a.savings_inr);

    const best = matched[0] || null;

    res.json({
      payment_mode: paymentMode,
      cart_total: cartTotal,
      best_offer: best,
      all_matched_offers: matched,
      savings_summary: best
        ? `You save ₹${best.savings_inr} by paying with ${formatPayment(paymentMode, user?.payment_handle)}`
        : 'No offers available for your payment method right now.',
    });
  } catch (err) {
    logger.error('Offer best error:', err.message);
    res.status(500).json({ error: 'Failed to fetch best offer' });
  }
});

// ─── GET /available ───────────────────────────────────────────────────────────
router.get('/available', async (req, res) => {
  try {
    const { place_id, order_type = 'food' } = req.query;
    if (!['food', 'dineout'].includes(order_type)) {
      return res.status(400).json({ error: 'order_type must be food or dineout' });
    }
    const userToken = await getSwiggyToken(req.user.id);
    const offers = await swiggy.getOffers({ place_id, order_type }, userToken);
    res.json({ offers });
  } catch (err) {
    logger.error('Offers available error:', err.message);
    res.status(500).json({ error: 'Failed to fetch offers' });
  }
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function calculateSavings(offer, cartTotal) {
  if (offer.discount_type === 'percentage') {
    const raw = cartTotal * (offer.discount_value / 100);
    return Math.min(raw, offer.max_discount || raw);
  }
  if (offer.discount_type === 'flat') {
    return offer.discount_value;
  }
  if (offer.discount_type === 'free_delivery') {
    return offer.delivery_fee_waived || 30; // assume ₹30 average delivery fee
  }
  return 0;
}

function formatPayment(mode, handle) {
  if (mode === 'upi' && handle) return `${handle} (UPI)`;
  const labels = {
    upi: 'UPI',
    credit_card: 'Credit Card',
    debit_card: 'Debit Card',
    wallet: 'Wallet',
  };
  return labels[mode] || mode;
}

module.exports = router;
