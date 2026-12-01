/**
 * Swiggy OAuth Routes — /api/v1/swiggy
 *
 * GET  /auth-url   → returns Swiggy OAuth authorize URL for the frontend to open
 * POST /callback   → exchange code+verifier for token, store in DB
 * GET  /status     → check if current user has a valid Swiggy token
 * POST /disconnect → remove Swiggy token for current user
 */
const express = require('express');
const crypto  = require('crypto');
const { authenticate } = require('../middleware/auth');
const swiggy  = require('../services/swiggy');
const { query } = require('../models/db');
const logger  = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

const REDIRECT_URI = process.env.SWIGGY_REDIRECT_URI || 'savvy://swiggy-callback';

// ─── GET /auth-url ─────────────────────────────────────────────────────────────
// Frontend calls this to get the URL to open in a browser / WebView
router.get('/auth-url', async (req, res) => {
  try {
    // Generate PKCE code_verifier + code_challenge
    const codeVerifier  = crypto.randomBytes(64).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const state = crypto.randomBytes(16).toString('hex');

    // Store verifier temporarily so we can use it in /callback
    // Keyed by state so we can look it up after redirect
    await query(
      `INSERT INTO oauth_pkce (state, code_verifier, user_id, created_at)
       VALUES (?, ?, ?, NOW())
       ON CONFLICT (state) DO UPDATE SET code_verifier = EXCLUDED.code_verifier, created_at = NOW()`,
      [state, codeVerifier, req.user.id]
    );

    const url = swiggy.buildAuthUrl(codeChallenge, state, REDIRECT_URI);
    res.json({ url, state });
  } catch (err) {
    logger.error('Swiggy auth-url error:', err.message);
    res.status(500).json({ error: 'Failed to generate auth URL' });
  }
});

// ─── POST /callback ────────────────────────────────────────────────────────────
// Called by frontend after Swiggy redirects back with ?code=...&state=...
router.post('/callback', async (req, res) => {
  try {
    const { code, state } = req.body;
    if (!code || !state) return res.status(400).json({ error: 'code and state are required' });

    // Look up verifier
    const rows = await query(
      `SELECT code_verifier FROM oauth_pkce WHERE state = ? AND user_id = ?
       AND created_at > NOW() - INTERVAL '10 minutes'`,
      [state, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(400).json({ error: 'Invalid or expired state. Please try connecting again.' });
    }
    const codeVerifier = rows[0].code_verifier;

    // Exchange code for token
    const tokenData = await swiggy.exchangeCodeForToken(code, codeVerifier, REDIRECT_URI);
    const { access_token, expires_in } = tokenData;

    const expiresAt = Date.now() + (expires_in || 432000) * 1000; // default 5 days

    // Store token in users table
    await query(
      `UPDATE users SET swiggy_access_token = ?, swiggy_token_expires_at = ? WHERE id = ?`,
      [access_token, expiresAt, req.user.id]
    );

    // Clean up PKCE record
    await query(`DELETE FROM oauth_pkce WHERE state = ?`, [state]);

    logger.info(`Swiggy token stored for user ${req.user.id}`);
    res.json({ message: 'Swiggy connected successfully', expires_in });
  } catch (err) {
    logger.error('Swiggy callback error:', err.message);
    if (err.response?.status === 400) {
      return res.status(400).json({ error: 'Invalid authorization code. Please try connecting again.' });
    }
    res.status(500).json({ error: 'Failed to connect Swiggy account' });
  }
});

// ─── GET /status ───────────────────────────────────────────────────────────────
router.get('/status', async (req, res) => {
  try {
    const rows = await query(
      `SELECT swiggy_access_token, swiggy_token_expires_at FROM users WHERE id = ?`,
      [req.user.id]
    );
    const user = rows[0];
    const connected = !!(user?.swiggy_access_token && user?.swiggy_token_expires_at > Date.now());
    res.json({
      connected,
      mcp_available: swiggy.MCP_AVAILABLE,
      expires_at: user?.swiggy_token_expires_at || null,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to check Swiggy status' });
  }
});

// ─── POST /disconnect ──────────────────────────────────────────────────────────
router.post('/disconnect', async (req, res) => {
  try {
    await query(
      `UPDATE users SET swiggy_access_token = NULL, swiggy_token_expires_at = NULL WHERE id = ?`,
      [req.user.id]
    );
    res.json({ message: 'Swiggy disconnected' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to disconnect' });
  }
});

module.exports = router;
