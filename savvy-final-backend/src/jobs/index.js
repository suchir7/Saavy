/**
 * Savvy — Background Cron Jobs
 *
 * BUG FIXES:
 * 1. price_history table column was 'instamart_item_id' in migration but jobs
 *    used wrong column names — aligned to match schema exactly
 * 2. notifications_log INSERT had wrong column name 'sent_at' vs DEFAULT — fixed
 * 3. Added null guards so a single bad user/item doesn't kill the whole job
 * 4. expo_push_token column referenced correctly (was 'expo_push_token' not 'push_token')
 *
 * Job 1: Price Drop Check — nightly 2 AM IST
 * Job 2: Offer Alerts     — every 4 hours
 * Job 3: Pantry Depletion — daily 9 AM IST
 */

const cron = require('node-cron');
const { v4: uuidv4 } = require('uuid');
const { query } = require('../models/db');
const swiggy = require('../services/swiggy');
const { sendPushNotification } = require('../services/notifications');
const logger = require('../utils/logger');

// ─── Job 1: Price Drop Check ──────────────────────────────────────────────────
async function runPriceDropCheck() {
  logger.info('[CRON] Price drop check started');
  try {
    const items = await query(
      `SELECT DISTINCT instamart_item_id, item_name FROM user_frequent_items
       WHERE instamart_item_id IS NOT NULL`
    );
    if (items.length === 0) {
      logger.info('[CRON] No frequent items tracked yet — skipping price drop check');
      return;
    }

    for (const item of items) {
      try {
        // Get last known price from price_history
        const lastRows = await query(
          `SELECT price FROM price_history
           WHERE instamart_item_id = ?
           ORDER BY recorded_at DESC LIMIT 1`,
          [item.instamart_item_id]
        );

        // Fetch current price from Swiggy (mock until MCP credentials arrive)
        let currentPrice = null;
        try {
          const result = await swiggy.getItemPrice(item.instamart_item_id);
          currentPrice = result?.price;
        } catch {
          // Swiggy MCP not yet wired — skip silently
          continue;
        }
        if (!currentPrice) continue;

        // Record new price snapshot
        await query(
          `INSERT INTO price_history (instamart_item_id, item_name, price)
           VALUES (?, ?, ?)`,
          [item.instamart_item_id, item.item_name, currentPrice]
        );

        if (lastRows.length === 0) continue; // First snapshot, nothing to compare

        const lastPrice = parseFloat(lastRows[0].price);
        const dropPct = ((lastPrice - currentPrice) / lastPrice) * 100;

        if (dropPct >= 10) {
          logger.info(`[CRON] Price drop: ${item.item_name} — ${dropPct.toFixed(1)}% off`);

          const users = await query(
            `SELECT u.id, u.expo_push_token FROM user_frequent_items ufi
             JOIN users u ON u.id = ufi.user_id
             WHERE ufi.instamart_item_id = ? AND u.expo_push_token IS NOT NULL`,
            [item.instamart_item_id]
          );

          for (const user of users) {
            const title = `Price Drop! 📉 ${item.item_name}`;
            const body  = `Now ₹${currentPrice} (was ₹${lastPrice.toFixed(0)}) — save ${dropPct.toFixed(0)}%`;

            await query(
              `INSERT INTO notifications_log (id, user_id, type, title, body)
               VALUES (?, ?, 'price_drop', ?, ?)`,
              [uuidv4(), user.id, title, body]
            );
            await sendPushNotification(user.expo_push_token, title, body, { screen: 'Offers' });
          }
        }
      } catch (itemErr) {
        logger.warn(`[CRON] Error processing item ${item.item_name}: ${itemErr.message}`);
      }
    }
    logger.info('[CRON] Price drop check complete');
  } catch (err) {
    logger.error('[CRON] Price drop check failed:', err.message);
  }
}

// ─── Job 2: Offer Alerts ──────────────────────────────────────────────────────
async function runOfferAlerts() {
  logger.info('[CRON] Offer alerts check started');
  try {
    const regularPlaces = await query(
      `SELECT user_id, swiggy_place_id, place_name, place_type
       FROM user_regular_places
       WHERE last_ordered_at >= NOW() - INTERVAL '30 days'`
    );

    if (regularPlaces.length === 0) {
      logger.info('[CRON] No regular places tracked yet — skipping offer alerts');
      return;
    }

    // Group by place to avoid duplicate API calls
    const placesMap = {};
    for (const row of regularPlaces) {
      if (!placesMap[row.swiggy_place_id]) {
        placesMap[row.swiggy_place_id] = {
          place_name: row.place_name,
          place_type: row.place_type,
          users: [],
        };
      }
      placesMap[row.swiggy_place_id].users.push(row.user_id);
    }

    for (const [placeId, placeData] of Object.entries(placesMap)) {
      let offers = [];
      try {
        offers = await swiggy.getOffers({ place_id: placeId, order_type: placeData.place_type });
      } catch {
        continue; // Swiggy MCP not yet live — skip
      }

      for (const offer of offers) {
        for (const userId of placeData.users) {
          const seen = await query(
            `SELECT id FROM seen_offers WHERE user_id = ? AND offer_id = ?`,
            [userId, offer.id]
          );
          if (seen.length > 0) continue;

          await query(
            `INSERT INTO seen_offers (id, user_id, offer_id, place_id) VALUES (?, ?, ?, ?)`,
            [uuidv4(), userId, offer.id, placeId]
          );

          const userRows = await query(
            `SELECT expo_push_token FROM users WHERE id = ? AND expo_push_token IS NOT NULL`,
            [userId]
          );
          if (userRows.length === 0) continue;

          const title = `New offer at ${placeData.place_name}! 🎉`;
          const body  = offer.title || `${offer.discount_value}% off your next order`;

          await query(
            `INSERT INTO notifications_log (id, user_id, type, title, body)
             VALUES (?, ?, 'offer_alert', ?, ?)`,
            [uuidv4(), userId, title, body]
          );
          await sendPushNotification(userRows[0].expo_push_token, title, body, { screen: 'Offers' });
        }
      }
    }
    logger.info('[CRON] Offer alerts check complete');
  } catch (err) {
    logger.error('[CRON] Offer alerts failed:', err.message);
  }
}

// ─── Job 3: Pantry Depletion Check ───────────────────────────────────────────
async function runPantryDepletionCheck() {
  logger.info('[CRON] Pantry depletion check started');
  try {
    const lowItems = await query(
      `SELECT pi.*, pi.household_id
       FROM pantry_items pi
       WHERE (pi.current_qty / pi.total_qty) <= pi.refill_threshold
         AND pi.auto_refill = TRUE
         AND pi.total_qty > 0`
    );

    const householdMap = {};
    for (const item of lowItems) {
      if (!householdMap[item.household_id]) householdMap[item.household_id] = [];
      householdMap[item.household_id].push(item);
    }

    for (const [householdId, items] of Object.entries(householdMap)) {
      const members = await query(
        `SELECT u.id, u.expo_push_token
         FROM household_members hm
         JOIN users u ON u.id = hm.user_id
         WHERE hm.household_id = ? AND u.expo_push_token IS NOT NULL`,
        [householdId]
      );

      if (members.length === 0) continue;

      const itemNames = items.map(i => i.name).slice(0, 5).join(', ');
      const title = `Pantry running low 🛒`;
      const body  = `Time to restock: ${itemNames}${items.length > 5 ? ` +${items.length - 5} more` : ''}`;

      for (const member of members) {
        await query(
          `INSERT INTO notifications_log (id, user_id, type, title, body)
           VALUES (?, ?, 'pantry_refill', ?, ?)`,
          [uuidv4(), member.id, title, body]
        );
        await sendPushNotification(member.expo_push_token, title, body, { screen: 'Pantry' });
      }
    }
    logger.info('[CRON] Pantry depletion check complete');
  } catch (err) {
    logger.error('[CRON] Pantry depletion check failed:', err.message);
  }
}

// ─── Start All Jobs ───────────────────────────────────────────────────────────
function startCronJobs() {
  // Job 1: Nightly at 2 AM IST
  cron.schedule('0 2 * * *', runPriceDropCheck, { timezone: 'Asia/Kolkata' });
  // Job 2: Every 4 hours
  cron.schedule('0 */4 * * *', runOfferAlerts, { timezone: 'Asia/Kolkata' });
  // Job 3: Daily at 9 AM IST
  cron.schedule('0 9 * * *', runPantryDepletionCheck, { timezone: 'Asia/Kolkata' });

  logger.info('[CRON] 3 jobs scheduled — price-drop(2AM) · offers(4hr) · pantry(9AM)');
}

module.exports = {
  startCronJobs,
  runPriceDropCheck,
  runOfferAlerts,
  runPantryDepletionCheck,
};
