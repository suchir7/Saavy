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

// ─── POST /best ───────────────────────────────────────────────────────────────
// Matches available offers to user's payment mode and returns best combination
router.post('/best', async (req, res) => {
  try {
    const { cart_total, place_id, order_type = 'food' } = req.body;
    if (!cart_total) return res.status(400).json({ error: 'cart_total is required' });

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
      offers = await swiggy.getOffers({ place_id, order_type });
    } catch (e) {
      logger.warn('Could not fetch Swiggy offers:', e.message);
    }

    // Score offers by savings amount
    const matched = offers
      .filter(offer => {
        // Filter by payment mode compatibility
        if (offer.payment_modes && offer.payment_modes.length > 0) {
          return offer.payment_modes.includes(paymentMode);
        }
        return true; // universal offer
      })
      .map(offer => {
        const savings = calculateSavings(offer, cart_total);
        return { ...offer, savings_inr: savings };
      })
      .sort((a, b) => b.savings_inr - a.savings_inr);

    const best = matched[0] || null;

    res.json({
      payment_mode: paymentMode,
      cart_total,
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
    const offers = await swiggy.getOffers({ place_id, order_type });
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
