/**
 * Push Notifications — Expo Push API
 * Used by cron jobs and real-time triggers to notify users
 */

const axios = require('axios');
const logger = require('../utils/logger');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/**
 * Send a push notification to a single device
 * @param {string} expoPushToken
 * @param {string} title
 * @param {string} body
 * @param {Object} data — optional extra payload (e.g. screen to navigate to)
 */
async function sendPushNotification(expoPushToken, title, body, data = {}) {
  if (!expoPushToken || !expoPushToken.startsWith('ExponentPushToken')) {
    logger.warn(`Invalid Expo push token: ${expoPushToken}`);
    return;
  }

  try {
    const res = await axios.post(EXPO_PUSH_URL, {
      to: expoPushToken,
      sound: 'default',
      title,
      body,
      data,
    }, {
      headers: { 'Content-Type': 'application/json' },
    });

    const ticket = res.data?.data?.[0];
    if (ticket?.status === 'error') {
      logger.error(`Push notification error for ${expoPushToken}:`, ticket.message);
    } else {
      logger.info(`Push sent to ${expoPushToken}: "${title}"`);
    }
  } catch (err) {
    logger.error(`Failed to send push notification: ${err.message}`);
  }
}

/**
 * Send the same notification to multiple tokens (batch)
 * @param {string[]} tokens
 * @param {string} title
 * @param {string} body
 * @param {Object} data
 */
async function sendBulkPushNotification(tokens, title, body, data = {}) {
  const valid = tokens.filter(t => t?.startsWith('ExponentPushToken'));
  if (valid.length === 0) return;

  const messages = valid.map(to => ({ to, sound: 'default', title, body, data }));

  try {
    await axios.post(EXPO_PUSH_URL, messages, {
      headers: { 'Content-Type': 'application/json' },
    });
    logger.info(`Bulk push sent to ${valid.length} device(s): "${title}"`);
  } catch (err) {
    logger.error(`Bulk push notification failed: ${err.message}`);
  }
}

module.exports = { sendPushNotification, sendBulkPushNotification };
