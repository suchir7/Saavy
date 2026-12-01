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
let detectIntentImpl = async () => ({ intent: 'general' });
let parseRecipeImpl = async () => ({ ingredients: [] });
let suggestMealsImpl = async () => ({ suggestions: [] });
let generateAssistantReplyImpl = async () => ({ reply: 'How can I help?', reply_source: 'template' });
let searchRestaurantsImpl = async () => [];
let searchProductsImpl = async () => [];
let searchDineoutImpl = async () => [];
const db = {
  query: (...args) => queryImpl(...args),
  transaction: (...args) => transactionImpl(...args),
};

mockModule('../src/models/db', db);
mockModule('../src/middleware/auth', { authenticate: (req, res, next) => next() });
mockModule('../src/utils/logger', { info() {}, warn() {}, error() {}, debug() {} });
mockModule('../src/services/swiggy', {
  getOffers: async () => [],
  searchRestaurants: (...args) => searchRestaurantsImpl(...args),
  searchProducts: (...args) => searchProductsImpl(...args),
  searchDineout: (...args) => searchDineoutImpl(...args),
  fetchFoodCoupons: async () => [],
  MCP_AVAILABLE: false,
});
mockModule('../src/ai', {
  detectIntent: (...args) => detectIntentImpl(...args),
  parseRecipe: (...args) => parseRecipeImpl(...args),
  suggestMeals: (...args) => suggestMealsImpl(...args),
  generateAssistantReply: (...args) => generateAssistantReplyImpl(...args),
  chat: async () => '',
  generateHealthNudge: async () => '',
  scoreAndRank: (results) => results,
  transcribeAudio: async () => '',
});

test('pantry expiry dates are validated before persistence', async () => {
  let insertCall;
  queryImpl = async (sql, params) => {
    if (sql.startsWith('SELECT household_id')) return [{ household_id: 'home-1' }];
    insertCall = { sql, params };
    return [];
  };

  const invalidRes = response();
  await handler(pantry, '/', 'post')(
    { body: { name: 'Milk', total_qty: 1, expires_at: '2026-02-31' }, user: { id: 'user-a' } },
    invalidRes
  );
  assert.equal(invalidRes.statusCode, 400);
  assert.equal(insertCall, undefined);

  const validRes = response();
  await handler(pantry, '/', 'post')(
    { body: { name: 'Milk', total_qty: 1, expires_at: '2026-12-05' }, user: { id: 'user-a' } },
    validRes
  );
  assert.equal(validRes.statusCode, 201);
  assert.match(insertCall.sql, /expires_at/);
  assert.equal(insertCall.params[10], '2026-12-05');
});

test('pantry meal suggestions exclude expired items and use the signed-in household', async () => {
  let aiInput;
  suggestMealsImpl = async (items, preferences) => {
    aiInput = { items, preferences };
    return { suggestions: [{ dish_name: 'Tomato Dal' }] };
  };
  queryImpl = async sql => {
    if (sql.startsWith('SELECT household_id')) return [{ household_id: 'home-1' }];
    if (sql.startsWith('SELECT name, current_qty')) return [{ name: 'Tomato', current_qty: 2, unit: 'pcs', expires_at: '2026-12-03' }];
    if (sql.startsWith('SELECT dietary_preference')) return [{ dietary_preference: 'vegetarian', health_mode: true }];
    return [];
  };

  const res = response();
  await handler(pantry, '/meal-suggestions', 'post')(
    { body: {}, user: { id: 'user-a' } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(aiInput.items.map(item => item.name), ['Tomato']);
  assert.deepEqual(aiInput.preferences, { dietaryPreference: 'vegetarian', healthMode: true });
  assert.match(res.body.suggestions[0].dish_name, /Tomato/);
});

test('shopping list access is scoped to the requester household', async () => {
  const calls = [];
  queryImpl = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.startsWith('SELECT household_id')) return [{ household_id: 'home-1' }];
    return [];
  };

  const res = response();
  await handler(household, '/shopping-list', 'get')({ user: { id: 'user-a' } }, res);

  assert.equal(res.statusCode, 200);
  assert.match(calls[1].sql, /household_members/);
  assert.deepEqual(calls[1].params, ['home-1', 'user-a']);
});

test('duplicate open shopping items return a conflict instead of duplicating groceries', async () => {
  queryImpl = async sql => {
    if (sql.startsWith('SELECT household_id')) return [{ household_id: 'home-1' }];
    return [];
  };

  const res = response();
  await handler(household, '/shopping-list', 'post')(
    { body: { name: 'Milk', quantity: 1, unit: 'L' }, user: { id: 'user-a' } },
    res
  );

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /already on/);
});

test('Dineout search uses saved city and passes validated filters to Swiggy', async () => {
  let searchArgs;
  searchDineoutImpl = async (args, token) => {
    searchArgs = { args, token };
    return [{ id: 'rest-1', name: 'Test Restaurant' }];
  };
  queryImpl = async sql => {
    if (sql.startsWith('SELECT city')) return [{ city: 'Pune', swiggy_access_token: null }];
    return [];
  };

  const res = response();
  await handler(dineout, '/search', 'post')(
    { body: { query: 'dosa', cuisine: 'South Indian', budget_per_person: 250, min_rating: 4 }, user: { id: 'user-a' } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(searchArgs.args.location, 'Pune');
  assert.equal(searchArgs.args.budget, 250);
  assert.equal(searchArgs.args.minRating, 4);
  assert.equal(searchArgs.token, null);
});

test('readiness endpoint reports database failures without exposing details', async () => {
  queryImpl = async () => { throw new Error('private database connection detail'); };

  const res = response();
  await handler(health, '/ready', 'get')({}, res);

  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { status: 'not_ready', database: 'unavailable' });
  assert.equal(JSON.stringify(res.body).includes('private database'), false);
});

test('profile updates reject invalid types and accept a validated saved city', async () => {
  let update;
  queryImpl = async (sql, params) => {
    update = { sql, params };
    return [];
  };

  const invalidRes = response();
  await handler(user, '/me', 'patch')(
    { body: { health_mode: 'false' }, user: { id: 'user-a' } },
    invalidRes
  );
  assert.equal(invalidRes.statusCode, 400);
  assert.equal(update, undefined);

  const validRes = response();
  await handler(user, '/me', 'patch')(
    { body: { city: '  Pune  ' }, user: { id: 'user-a' } },
    validRes
  );
  assert.equal(validRes.statusCode, 200);
  assert.deepEqual(update.params, ['Pune', 'user-a']);
});

const pantry = require('../src/routes/pantry');
const ai = require('../src/routes/ai');
const recipeRoute = require('../src/routes/recipe');
const offer = require('../src/routes/offer');
const household = require('../src/routes/household');
const dineout = require('../src/routes/dineout');
const health = require('../src/routes/health');
const user = require('../src/routes/user');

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
  assert.equal(res.body.reply, 'How can I help?');
  assert.ok(calls.some(call => call.sql.startsWith('INSERT INTO ai_sessions') && call.params[1] === 'user-a'));
  assert.equal(calls.some(call => call.sql.startsWith('UPDATE ai_sessions')), false);
});

test('AI intent returns and persists its actual contextual assistant reply', async () => {
  const savedReplies = [];
  let classifierContext;
  let replyContext;
  detectIntentImpl = async (...args) => {
    classifierContext = args;
    return {
      intent: 'order_food',
      dish: 'dosa',
      dietary: 'vegetarian',
      budget_inr: 200,
      keywords: ['dosa'],
    };
  };
  generateAssistantReplyImpl = async context => {
    replyContext = context;
    return { reply: 'I found two vegetarian dosa options under your budget.', reply_source: 'ai' };
  };
  queryImpl = async (sql, params) => {
    if (sql.startsWith('SELECT messages')) {
      return [{ messages: [{ role: 'user', content: 'I want something vegetarian' }, { role: 'assistant', content: 'Would you like to order or cook?', intent: 'choose_food_mode' }] }];
    }
    if (sql.startsWith('SELECT dietary_preference')) return [{ dietary_preference: 'vegetarian', health_mode: true, city: 'Pune' }];
    if (sql.startsWith('SELECT swiggy_access_token')) return [];
    if (sql.startsWith('UPDATE ai_sessions')) savedReplies.push(JSON.parse(params[0]));
    return [];
  };

  const res = response();
  await handler(ai, '/intent', 'post')(
    { body: { message: 'Order dosa under ₹200', session_id: 'session-1' }, user: { id: 'user-a' } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.reply, 'I found two vegetarian dosa options under your budget.');
  assert.equal(res.body.reply_source, 'ai');
  assert.equal(classifierContext[2].dietary_preference, 'vegetarian');
  assert.equal(classifierContext[1][1].intent, 'choose_food_mode');
  assert.equal(replyContext.history[1].content, 'Would you like to order or cook?');
  assert.equal(savedReplies[0].at(-1).content, res.body.reply);
  assert.equal(savedReplies[0].at(-1).intent, 'order_food');

  generateAssistantReplyImpl = async () => ({ reply: 'How can I help?', reply_source: 'template' });
});

test('general chat validates input and uses the contextual assistant reply', async () => {
  let replyContext;
  generateAssistantReplyImpl = async context => {
    replyContext = context;
    return { reply: 'You could try a quick vegetable pulao.', reply_source: 'ai' };
  };
  queryImpl = async sql => sql.startsWith('SELECT dietary_preference')
    ? [{ dietary_preference: 'vegetarian', health_mode: true }]
    : [];

  const invalidRes = response();
  await handler(ai, '/chat', 'post')(
    { body: { message: '  ', history: [] }, user: { id: 'user-a' } },
    invalidRes
  );
  assert.equal(invalidRes.statusCode, 400);

  const res = response();
  await handler(ai, '/chat', 'post')(
    {
      body: {
        message: 'Suggest an easy dinner',
        history: [{ role: 'assistant', content: 'Do you prefer vegetarian food?' }],
      },
      user: { id: 'user-a' },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.reply, 'You could try a quick vegetable pulao.');
  assert.equal(replyContext.userContext.health_mode, true);
  assert.equal(replyContext.history[0].content, 'Do you prefer vegetarian food?');
  generateAssistantReplyImpl = async () => ({ reply: 'How can I help?', reply_source: 'template' });
});

test('AI intent reports live Swiggy failures instead of returning a fake success', async () => {
  detectIntentImpl = async () => ({ intent: 'order_food', dish: 'dosa' });
  searchRestaurantsImpl = async () => {
    const error = new Error('Swiggy service is temporarily unavailable');
    error.code = 'SWIGGY_MCP_UNAVAILABLE';
    throw error;
  };
  queryImpl = async () => [];

  const res = response();
  await handler(ai, '/intent', 'post')(
    { body: { message: 'Order dosa' }, user: { id: 'user-a' } },
    res
  );

  assert.equal(res.statusCode, 503);
  assert.match(res.body.error, /Swiggy service is temporarily unavailable/);
  searchRestaurantsImpl = async () => [];
});

test('recipe and undecided food intents do not search groceries before confirmation', async () => {
  const recipe = {
    dish_name: 'Paneer Butter Masala',
    servings: 2,
    ingredients: [{ name: 'Paneer', qty: 250, unit: 'g' }],
    instructions: ['Cook the masala, add paneer, and simmer.'],
  };
  let productSearches = 0;
  let recipeRequest;
  detectIntentImpl = async () => ({
    intent: 'recipe_cart',
    dish: 'paneer butter masala',
    servings: 4,
    dietary: 'vegetarian',
    spice_level: 'spicy',
  });
  parseRecipeImpl = async (...args) => { recipeRequest = args; return recipe; };
  searchProductsImpl = async () => { productSearches += 1; return []; };
  queryImpl = async sql => {
    if (sql.startsWith('SELECT dietary_preference')) return [{ dietary_preference: 'vegetarian', health_mode: true }];
    return [];
  };

  const res = response();
  await handler(ai, '/intent', 'post')(
    { body: { message: 'I am planning to make spicy paneer butter masala for 4' }, user: { id: 'user-a' } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.recipe, recipe);
  assert.equal(productSearches, 0);
  assert.equal(recipeRequest[1], 4);
  assert.deepEqual(recipeRequest[2], {
    dietaryPreference: 'vegetarian',
    healthMode: true,
    spiceLevel: 'spicy',
    userRequest: 'I am planning to make spicy paneer butter masala for 4',
  });

  detectIntentImpl = async () => ({ intent: 'choose_food_mode', dish: 'paneer butter masala' });
  const choiceRes = response();
  await handler(ai, '/intent', 'post')(
    { body: { message: 'I want to eat paneer butter masala' }, user: { id: 'user-a' } },
    choiceRes
  );
  assert.equal(choiceRes.statusCode, 200);
  assert.equal(choiceRes.body.intent.intent, 'choose_food_mode');
  assert.equal(productSearches, 0);

  detectIntentImpl = async () => ({ intent: 'general' });
  parseRecipeImpl = async () => ({ ingredients: [] });
  searchProductsImpl = async () => [];
});

test('recipe pantry matching ignores zero-stock and expired ingredients', async () => {
  const statements = [];
  let productSearches = 0;
  parseRecipeImpl = async () => ({
    dish_name: 'Tomato Rice',
    servings: 2,
    ingredients: [{ name: 'Tomato', qty: 2, unit: 'pcs' }],
    instructions: ['Wash rice.', 'Cook vegetables.', 'Simmer until tender.'],
  });
  queryImpl = async sql => {
    statements.push(sql);
    if (sql.startsWith('SELECT household_id')) return [{ household_id: 'home-1' }];
    return [];
  };
  searchProductsImpl = async () => { productSearches += 1; return []; };

  const res = response();
  await handler(recipeRoute, '/parse', 'post')(
    { body: { dish_name: 'Tomato Rice', servings: 2 }, user: { id: 'user-a' } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.ok(statements.some(sql => sql.includes('expires_at >= CURRENT_DATE') && sql.includes('current_qty > 0')));
  assert.equal(productSearches, 1);
});

test('recipe parse exposes AI provider failures instead of returning placeholder ingredients', async () => {
  let parseCalls = 0;
  parseRecipeImpl = async () => {
    parseCalls += 1;
    const error = new Error('AI recipe generation failed');
    error.code = 'AI_PROVIDER_UNAVAILABLE';
    throw error;
  };

  const invalidRes = response();
  await handler(recipeRoute, '/parse', 'post')(
    { body: { dish_name: 'Dal', servings: 0 }, user: { id: 'user-a' } },
    invalidRes
  );
  assert.equal(invalidRes.statusCode, 400);
  assert.equal(parseCalls, 0);

  const failedRes = response();
  await handler(recipeRoute, '/parse', 'post')(
    { body: { dish_name: 'Dal', servings: 2 }, user: { id: 'user-a' } },
    failedRes
  );
  assert.equal(failedRes.statusCode, 503);
  assert.equal(failedRes.body.error, 'AI recipe generation failed');
  assert.equal(parseCalls, 1);
  parseRecipeImpl = async () => ({ ingredients: [] });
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
