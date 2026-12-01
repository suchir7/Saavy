/**
 * Savvy — Database Migration (Supabase / PostgreSQL)
 * Creates all tables and indexes idempotently.
 *
 * Run manually:  npm run migrate
 * Auto-runs on:  npm start / npm run dev
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { pool } = require('./db');
const logger = require('../utils/logger');

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id                      VARCHAR(36)   PRIMARY KEY,
    name                    VARCHAR(100)  NOT NULL,
    email                   VARCHAR(150)  NOT NULL UNIQUE,
    phone                   VARCHAR(15),
    password_hash           VARCHAR(255)  NOT NULL,
    health_mode             BOOLEAN       DEFAULT FALSE,
    dietary_preference      VARCHAR(20)   DEFAULT 'none',
    cook_streak_limit       INT           DEFAULT 5,
    outside_order_streak    INT           DEFAULT 0,
    preferred_payment       VARCHAR(20)   DEFAULT 'upi',
    payment_handle          VARCHAR(100),
    expo_push_token         VARCHAR(200),
    swiggy_access_token     TEXT,
    swiggy_token_expires_at BIGINT,
    default_address_id      VARCHAR(100),
    city                    VARCHAR(80)   DEFAULT 'Hyderabad',
    created_at              TIMESTAMPTZ   DEFAULT NOW(),
    updated_at              TIMESTAMPTZ   DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS households (
    id          VARCHAR(36)  PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    invite_code VARCHAR(12)  NOT NULL UNIQUE,
    created_by  VARCHAR(36)  NOT NULL,
    created_at  TIMESTAMPTZ  DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS household_members (
    id           VARCHAR(36)  PRIMARY KEY,
    household_id VARCHAR(36)  NOT NULL,
    user_id      VARCHAR(36)  NOT NULL,
    role         VARCHAR(10)  DEFAULT 'member',
    joined_at    TIMESTAMPTZ  DEFAULT NOW(),
    CONSTRAINT uq_hh_user UNIQUE (household_id, user_id)
  )`,

  `CREATE TABLE IF NOT EXISTS household_shopping_items (
    id               VARCHAR(36)    PRIMARY KEY,
    household_id     VARCHAR(36)    NOT NULL,
    item_name        VARCHAR(120)   NOT NULL,
    quantity         DECIMAL(10,2)  NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit             VARCHAR(20),
    assigned_user_id VARCHAR(36),
    added_by         VARCHAR(36)    NOT NULL,
    status           VARCHAR(12)    NOT NULL DEFAULT 'needed' CHECK (status IN ('needed', 'purchased')),
    created_at       TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    purchased_at     TIMESTAMPTZ
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shopping_household_status ON household_shopping_items (household_id, status, created_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_shopping_open_item_name ON household_shopping_items (household_id, (LOWER(item_name))) WHERE status = 'needed'`,

  `CREATE TABLE IF NOT EXISTS pantry_items (
    id                  VARCHAR(36)    PRIMARY KEY,
    household_id        VARCHAR(36)    NOT NULL,
    instamart_item_id   VARCHAR(100),
    name                VARCHAR(200)   NOT NULL,
    category            VARCHAR(80),
    unit                VARCHAR(20),
    total_qty           DECIMAL(10,2)  NOT NULL,
    current_qty         DECIMAL(10,2)  NOT NULL,
    depletion_rate      DECIMAL(10,2),
    estimated_empty_at  DATE,
    refill_threshold    DECIMAL(5,2)   DEFAULT 0.20,
    auto_refill         BOOLEAN        DEFAULT TRUE,
    last_restocked_at   TIMESTAMPTZ,
    created_at          TIMESTAMPTZ    DEFAULT NOW(),
    updated_at          TIMESTAMPTZ    DEFAULT NOW()
  )`,
  `ALTER TABLE pantry_items ADD COLUMN IF NOT EXISTS expires_at DATE`,
  `CREATE INDEX IF NOT EXISTS idx_pantry_household ON pantry_items (household_id)`,
  `CREATE INDEX IF NOT EXISTS idx_pantry_expiry ON pantry_items (household_id, expires_at) WHERE expires_at IS NOT NULL`,

  `CREATE TABLE IF NOT EXISTS orders (
    id               VARCHAR(36)    PRIMARY KEY,
    user_id          VARCHAR(36)    NOT NULL,
    household_id     VARCHAR(36),
    swiggy_order_id  VARCHAR(100),
    order_type       VARCHAR(20)    NOT NULL,
    source           VARCHAR(30)    DEFAULT 'manual',
    subtotal         DECIMAL(10,2)  NOT NULL,
    discount_applied DECIMAL(10,2)  DEFAULT 0.00,
    final_amount     DECIMAL(10,2)  NOT NULL,
    coupon_code      VARCHAR(50),
    payment_method   VARCHAR(20),
    ai_query         TEXT,
    ai_reasoning     TEXT,
    place_id         VARCHAR(100),
    place_name       VARCHAR(200),
    status           VARCHAR(30)    DEFAULT 'pending',
    placed_at        TIMESTAMPTZ    DEFAULT NOW(),
    delivered_at     TIMESTAMPTZ
  )`,
  `CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_household ON orders (household_id)`,

  `CREATE TABLE IF NOT EXISTS order_items (
    id          VARCHAR(36)    PRIMARY KEY,
    order_id    VARCHAR(36)    NOT NULL,
    user_id     VARCHAR(36)    NOT NULL,
    item_name   VARCHAR(200)   NOT NULL,
    item_id     VARCHAR(100),
    quantity    INT            DEFAULT 1,
    unit_price  DECIMAL(10,2)  NOT NULL,
    total_price DECIMAL(10,2)  NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id)`,

  `CREATE TABLE IF NOT EXISTS order_splits (
    id          VARCHAR(36)    PRIMARY KEY,
    order_id    VARCHAR(36)    NOT NULL,
    user_id     VARCHAR(36)    NOT NULL,
    amount_owed DECIMAL(10,2)  NOT NULL,
    paid        BOOLEAN        DEFAULT FALSE,
    paid_at     TIMESTAMPTZ,
    CONSTRAINT uq_order_user UNIQUE (order_id, user_id)
  )`,

  `CREATE TABLE IF NOT EXISTS recipes (
    id           VARCHAR(36)   PRIMARY KEY,
    dish_name    VARCHAR(200)  NOT NULL,
    dish_slug    VARCHAR(200)  NOT NULL UNIQUE,
    ingredients  JSONB         NOT NULL,
    servings     INT           DEFAULT 2,
    cuisine      VARCHAR(80),
    parsed_by_ai BOOLEAN       DEFAULT TRUE,
    created_at   TIMESTAMPTZ   DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS price_history (
    id                  SERIAL         PRIMARY KEY,
    instamart_item_id   VARCHAR(100)   NOT NULL,
    item_name           VARCHAR(200)   NOT NULL,
    price               DECIMAL(10,2)  NOT NULL,
    recorded_at         TIMESTAMPTZ    DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_price_history_item ON price_history (instamart_item_id)`,

  `CREATE TABLE IF NOT EXISTS user_frequent_items (
    id                  VARCHAR(36)   PRIMARY KEY,
    user_id             VARCHAR(36)   NOT NULL,
    instamart_item_id   VARCHAR(100)  NOT NULL,
    item_name           VARCHAR(200)  NOT NULL,
    order_count         INT           DEFAULT 1,
    last_ordered_at     TIMESTAMPTZ,
    CONSTRAINT uq_user_item UNIQUE (user_id, instamart_item_id)
  )`,

  `CREATE TABLE IF NOT EXISTS user_regular_places (
    id              VARCHAR(36)   PRIMARY KEY,
    user_id         VARCHAR(36)   NOT NULL,
    swiggy_place_id VARCHAR(100)  NOT NULL,
    place_name      VARCHAR(200)  NOT NULL,
    place_type      VARCHAR(20)   NOT NULL,
    order_count     INT           DEFAULT 1,
    last_ordered_at TIMESTAMPTZ,
    CONSTRAINT uq_user_place UNIQUE (user_id, swiggy_place_id)
  )`,

  `CREATE TABLE IF NOT EXISTS seen_offers (
    id          VARCHAR(36)   PRIMARY KEY,
    user_id     VARCHAR(36)   NOT NULL,
    offer_id    VARCHAR(100)  NOT NULL,
    place_id    VARCHAR(100),
    notified_at TIMESTAMPTZ   DEFAULT NOW(),
    CONSTRAINT uq_user_offer UNIQUE (user_id, offer_id)
  )`,

  `CREATE TABLE IF NOT EXISTS notifications_log (
    id      VARCHAR(36)   PRIMARY KEY,
    user_id VARCHAR(36)   NOT NULL,
    type    VARCHAR(30)   NOT NULL,
    title   VARCHAR(200)  NOT NULL,
    body    TEXT          NOT NULL,
    sent_at TIMESTAMPTZ   DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications_log (user_id)`,

  `CREATE TABLE IF NOT EXISTS ai_sessions (
    id           VARCHAR(36)  PRIMARY KEY,
    user_id      VARCHAR(36)  NOT NULL,
    session_type VARCHAR(20)  DEFAULT 'order',
    input_mode   VARCHAR(10)  DEFAULT 'text',
    messages     JSONB        NOT NULL,
    resolved     BOOLEAN      DEFAULT FALSE,
    created_at   TIMESTAMPTZ  DEFAULT NOW(),
    updated_at   TIMESTAMPTZ  DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_sessions_user ON ai_sessions (user_id)`,

  `CREATE TABLE IF NOT EXISTS oauth_pkce (
    state         VARCHAR(64)   PRIMARY KEY,
    code_verifier VARCHAR(200)  NOT NULL,
    user_id       VARCHAR(36)   NOT NULL,
    created_at    TIMESTAMPTZ   DEFAULT NOW()
  )`,
];

async function migrate() {
  const client = await pool.getConnection();
  try {
    for (const stmt of STATEMENTS) {
      await client.query(stmt);
      const match = stmt.match(/CREATE TABLE IF NOT EXISTS (\w+)/i);
      if (match) logger.info(`  ✅ ${match[1]}`);
    }
    logger.info('🎉 All Supabase/PostgreSQL tables ready');
  } finally {
    client.release();
  }
}

module.exports = { migrate };

if (require.main === module) {
  migrate()
    .then(() => { logger.info('Migration complete'); process.exit(0); })
    .catch((err) => { logger.error('Migration failed:', err.message); process.exit(1); });
}
