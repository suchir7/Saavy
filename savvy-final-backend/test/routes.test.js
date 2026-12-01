const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function mockModule(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const mocked = new Module(resolved);
  mocked.filename = resolved;
  mocked.loaded = true;
  mocked.exports = exports;
  require.cache[resolved] = mocked;
}

let queryImpl = async () => [];
let transactionImpl = async (callback) => callback({
  execute: async () => ({ rows: [] }),
  query: async () => [[]],
});
const db = {
  query: (...args) => queryImpl(...args),
  transaction: (...args) => transactionImpl(...args),
};

mockModule('../src/models/db', db);
mockModule('../src/middleware/auth', { authenticate: (req, res, next) => next() });
mockModule('../src/utils/logger', { info() {}, warn() {}, error() {}, debug() {} });
mockModule('../src/services/swiggy', {
  getOffers: async () => [],
  searchRestaurants: async () => [],
  searchProducts: async () => [],
  searchDineout: async () => [],
  fetchFoodCoupons: async () => [],
});
mockModule('../src/ai', {
  detectIntent: async () => ({ intent: 'general' }),
  parseRecipe: async () => ({ ingredients: [] }),
  chat: async () => '',
  generateHealthNudge: async () => '',
  scoreAndRank: (results) => results,
  transcribeAudio: async () => '',
});

const pantry = require('../src/routes/pantry');
const ai = require('../src/routes/ai');
const offer = require('../src/routes/offer');
const household = require('../src/routes/household');

function handler(router, routePath, method) {
  const layer = router.stack.find(item => item.route?.path === routePath && item.route.methods[method]);
  assert.ok(layer, `${method.toUpperCase()} ${routePath} route exists`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('pantry update and delete are scoped to a household member', async () => {
  const calls = [];
  queryImpl = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.startsWith('SELECT current_qty')) return [];
    if (sql.startsWith('DELETE')) return [];
    return [];
  };

  const updateResponse = response();
  await handler(pantry, '/:id', 'put')(
    { params: { id: 'foreign-item' }, body: { current_qty: 1 }, user: { id: 'user-a' } },
    updateResponse
  );
  assert.equal(updateResponse.statusCode, 404);
  assert.match(calls[0].sql, /household_members/);
  assert.deepEqual(calls[0].params, ['foreign-item', 'user-a']);

  const deleteResponse = response();
  await handler(pantry, '/:id', 'delete')(
    { params: { id: 'foreign-item' }, user: { id: 'user-a' } },
    deleteResponse
  );
  assert.equal(deleteResponse.statusCode, 404);
  assert.match(calls[1].sql, /household_members/);
  assert.deepEqual(calls[1].params, ['foreign-item', 'user-a']);
});

test('pantry quantity updates reject invalid ranges and non-numeric inputs', async () => {
  let updateCalls = 0;
  queryImpl = async sql => {
    if (sql.startsWith('SELECT current_qty')) return [{ current_qty: 4, total_qty: 5 }];
    if (sql.startsWith('UPDATE')) updateCalls += 1;
    return [];
  };

  const tooSmallTotal = response();
  await handler(pantry, '/:id', 'put')(
    { params: { id: 'item-1' }, body: { total_qty: 3 }, user: { id: 'user-a' } },
    tooSmallTotal
  );
  assert.equal(tooSmallTotal.statusCode, 400);

  const stringQuantity = response();
  await handler(pantry, '/:id', 'put')(
    { params: { id: 'item-1' }, body: { current_qty: '2' }, user: { id: 'user-a' } },
    stringQuantity
  );
  assert.equal(stringQuantity.statusCode, 400);
  assert.equal(updateCalls, 0);
});

test('AI intent never updates a session that is not owned by the requester', async () => {
  const calls = [];
  queryImpl = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.startsWith('SELECT messages')) return [];
    if (sql.startsWith('SELECT swiggy_access_token')) return [];
    return [];
  };

  const res = response();
  await handler(ai, '/intent', 'post')(
    { body: { message: 'Find lunch', session_id: 'another-users-session' }, user: { id: 'user-a' } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.ok(calls.some(call => call.sql.startsWith('INSERT INTO ai_sessions') && call.params[1] === 'user-a'));
  assert.equal(calls.some(call => call.sql.startsWith('UPDATE ai_sessions')), false);
});

test('offer matching uses the connected token and respects minimum spend and cart total', async () => {
  let tokenUsed;
  queryImpl = async (sql) => {
    if (sql.includes('preferred_payment')) {
      return [{
        preferred_payment: 'upi',
        payment_handle: null,
      }];
    }
    if (sql.includes('swiggy_access_token')) {
      return [{ swiggy_access_token: 'connected-token', swiggy_token_expires_at: null }];
    }
    return [];
  };
  require('../src/services/swiggy').getOffers = async (args, token) => {
    tokenUsed = token;
    return [
      { id: 'too-high-minimum', min_order: 200, discount_type: 'flat', discount_value: 80, payment_modes: [] },
      { id: 'valid', min_order: 100, discount_type: 'flat', discount_value: 200, payment_modes: [] },
    ];
  };

  const res = response();
  await handler(offer, '/best', 'post')(
    { body: { cart_total: 150 }, user: { id: 'user-a' } },
    res
  );

  assert.equal(tokenUsed, 'connected-token');
  assert.equal(res.body.best_offer.id, 'valid');
  assert.equal(res.body.best_offer.savings_inr, 150);
  assert.deepEqual(res.body.all_matched_offers.map(item => item.id), ['valid']);
});

test('household creation inserts the household and creator membership in one transaction', async () => {
  const statements = [];
  queryImpl = async () => [];
  transactionImpl = async callback => callback({
    execute: async (sql, params) => {
      statements.push({ sql, params });
      return { rows: [] };
    },
    query: async () => [[]],
  });

  const res = response();
  await handler(household, '/', 'post')(
    { body: { name: '  Shared Home  ' }, user: { id: 'user-a' } },
    res
  );

  assert.equal(res.statusCode, 201);
  assert.equal(statements.length, 2);
  assert.match(statements[0].sql, /INSERT INTO households/);
  assert.match(statements[1].sql, /INSERT INTO household_members/);
  assert.equal(statements[0].params[1], 'Shared Home');
});
