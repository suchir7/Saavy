const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const {
  detectIntent,
  parseRecipe,
  suggestMeals,
  generateAssistantReply,
} = require('../src/ai');

const aiKeys = ['GROQ_API_KEY', 'GOOGLE_API_KEY', 'GEMINI_API_KEY'];

async function withEnv(values, callback) {
  const previous = Object.fromEntries(aiKeys.map(key => [key, process.env[key]]));
  const originalPost = axios.post;
  aiKeys.forEach(key => { delete process.env[key]; });
  Object.assign(process.env, values);
  try {
    await callback();
  } finally {
    aiKeys.forEach(key => {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    });
    axios.post = originalPost;
  }
}

test('intent fallback handles common phrasing but recipe generation fails clearly without AI keys', async () => {
  await withEnv({}, async () => {
    const intent = await detectIntent('I am planning of making panner butter masal today');
    const choice = await detectIntent('I want to eat paneer butter masala');
    const grocery = await detectIntent('Order milk and eggs from Instamart');
    const greeting = await detectIntent('Hello there');
    const preference = await detectIntent('Find me something to order', [], { dietary_preference: 'vegetarian' });
    const chicken = await detectIntent('I want to cook chicken curry', [], { dietary_preference: 'vegetarian' });
    const dineout = await detectIntent('Find dineout restaurants rated 4.5 stars within 5 km under ₹800');
    const servings = await detectIntent('Make paneer tikka for 4 people, vegetarian and spicy');
    const recipeFollowUp = await detectIntent(
      'Tell me something spicier',
      [{ role: 'assistant', content: 'Here is one option.', intent: 'recipe_cart' }],
      { dietary_preference: 'vegetarian' }
    );

    assert.equal(intent.intent, 'recipe_cart');
    assert.equal(intent.dish, 'paneer butter masala');
    assert.equal(choice.intent, 'choose_food_mode');
    assert.equal(grocery.intent, 'order_grocery');
    assert.equal(greeting.intent, 'general');
    assert.equal(preference.dietary, 'vegetarian');
    assert.equal(chicken.dietary, null);
    assert.equal(dineout.intent, 'dineout');
    assert.equal(dineout.min_rating, 4.5);
    assert.equal(dineout.max_distance_km, 5);
    assert.equal(dineout.budget_inr, 800);
    assert.equal(servings.servings, 4);
    assert.equal(servings.dietary, 'vegetarian');
    assert.equal(servings.spice_level, 'spicy');
    assert.equal(recipeFollowUp.intent, 'recipe_cart');
    assert.equal(recipeFollowUp.dietary, 'vegetarian');
    await assert.rejects(parseRecipe('panner butter masal', 2), {
      code: 'AI_PROVIDER_UNAVAILABLE',
    });
  });
});

test('assistant reply generation uses verified results and never invents a fallback match', async () => {
  await withEnv({}, async () => {
    const reply = await generateAssistantReply({
      userMessage: 'Find me a dosa under ₹200',
      intent: { intent: 'order_food', dish: 'dosa', budget_inr: 200 },
      results: [],
      source: 'swiggy',
    });

    assert.match(reply.reply, /couldn't find matching food/i);
    assert.equal(reply.reply_source, 'template');
    assert.doesNotMatch(reply.reply, /Butter Chicken|Paradise|₹189/);
  });
});

test('assistant reply AI receives the actual verified result context', async () => {
  await withEnv({ GROQ_API_KEY: 'test-key' }, async () => {
    let requestBody;
    axios.post = async (_url, body) => {
      requestBody = body;
      return { data: { choices: [{ finish_reason: 'stop', message: { content: 'I found a dosa for ₹120.' } }] } };
    };

    const result = await generateAssistantReply({
      userMessage: 'Find me a dosa',
      intent: { intent: 'order_food', dish: 'dosa' },
      results: [
        { name: 'Masala Dosa', price: 120, rating: 4.5 },
        { name: 'Unpriced Dosa', price: null, rating: null },
      ],
      source: 'swiggy',
      history: [{ role: 'assistant', content: 'Would you prefer South Indian food?' }],
    });

    assert.equal(result.reply, 'I found a dosa for ₹120.');
    assert.equal(result.reply_source, 'ai');
    assert.match(requestBody.messages[1].content, /Masala Dosa/);
    assert.match(requestBody.messages[1].content, /South Indian food/);
    const replyContext = JSON.parse(requestBody.messages[1].content);
    assert.equal(replyContext.verified_results[1].price, null);
    assert.equal(replyContext.verified_results[1].rating, null);
  });
});

test('recipe generation uses and validates a real Gemini response', async () => {
  await withEnv({ GOOGLE_API_KEY: 'test-key' }, async () => {
    let requestUrl;
    let requestBody;
    axios.post = async (url, body) => {
      requestUrl = url;
      requestBody = body;
      return {
        data: {
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  dish_name: 'Chana Masala',
                  servings: 2,
                  cuisine: 'North Indian',
                  ingredients: [{ name: 'Chickpeas', qty: 200, unit: 'g' }],
                  instructions: ['Rinse the chickpeas.', 'Cook the onion masala.', 'Simmer chickpeas in the masala.'],
                }),
              }],
            },
          }],
        },
      };
    };

    const recipe = await parseRecipe('chana masala', 2);

    assert.match(requestUrl, /gemini-2\.5-flash:generateContent/);
    assert.equal(requestBody.generationConfig.maxOutputTokens, 2048);
    assert.equal(requestBody.generationConfig.responseFormat.text.mimeType, 'APPLICATION_JSON');
    assert.equal(requestBody.generationConfig.responseFormat.text.schema.properties.ingredients.type, 'array');
    assert.equal(recipe.dish_name, 'Chana Masala');
    assert.equal(recipe.ai_provider, 'gemini:gemini-2.5-flash');
    assert.deepEqual(recipe.ingredients, [{ name: 'Chickpeas', qty: 200, unit: 'g' }]);
  });
});

test('invalid recipe output retries the next AI model instead of returning hardcoded data', async () => {
  await withEnv({ GOOGLE_API_KEY: 'test-key' }, async () => {
    const requestedModels = [];
    axios.post = async url => {
      requestedModels.push(url);
      const isPrimary = url.includes('gemini-2.5-flash:');
      return {
        data: {
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify(isPrimary
                  ? { ingredients: [], instructions: [] }
                  : {
                    dish_name: 'Aloo Gobi',
                    ingredients: [{ name: 'Potatoes', qty: 2, unit: 'pcs' }],
                    instructions: ['Chop vegetables.', 'Cook the spices.', 'Simmer until tender.'],
                  }),
              }],
            },
          }],
        },
      };
    };

    const recipe = await parseRecipe('aloo gobi', 2);

    assert.equal(requestedModels.length, 2);
    assert.match(requestedModels[1], /gemini-3\.5-flash-lite:generateContent/);
    assert.equal(recipe.dish_name, 'Aloo Gobi');
    assert.equal(recipe.ai_provider, 'gemini:gemini-3.5-flash-lite');
  });
});

test('truncated Gemini recipe output retries a fallback model', async () => {
  await withEnv({ GOOGLE_API_KEY: 'test-key' }, async () => {
    const requestedModels = [];
    axios.post = async url => {
      requestedModels.push(url);
      const isPrimary = url.includes('gemini-2.5-flash:');
      return {
        data: {
          candidates: [{
            finishReason: isPrimary ? 'MAX_TOKENS' : 'STOP',
            content: {
              parts: [{
                text: isPrimary ? '{"dish_name":"Aloo Gobi",' : JSON.stringify({
                  dish_name: 'Aloo Gobi',
                  ingredients: [{ name: 'Potatoes', qty: 2, unit: 'pcs' }],
                  instructions: ['Chop vegetables.', 'Cook the spices.', 'Simmer until tender.'],
                }),
              }],
            },
          }],
        },
      };
    };

    const recipe = await parseRecipe('aloo gobi', 2);

    assert.equal(requestedModels.length, 2);
    assert.match(requestedModels[1], /gemini-3\.5-flash-lite:generateContent/);
    assert.equal(recipe.dish_name, 'Aloo Gobi');
  });
});

test('meal suggestions use structured AI output and verify mentioned pantry ingredients', async () => {
  await withEnv({ GOOGLE_API_KEY: 'test-key' }, async () => {
    const requestedModels = [];
    let requestBody;
    axios.post = async (url, body) => {
      requestedModels.push(url);
      requestBody = body;
      const isPrimary = url.includes('gemini-2.5-flash:');
      return {
        data: {
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  suggestions: [{
                    dish_name: isPrimary ? 'Invented Dish' : 'Tomato Rice',
                    cuisine: 'Indian',
                    reason: 'Uses ingredients you have.',
                    uses_ingredients: isPrimary ? ['Milk'] : ['tomato', 'Rice'],
                  }],
                }),
              }],
            },
          }],
        },
      };
    };

    const result = await suggestMeals([
      { name: 'Tomato', current_qty: 2, unit: 'pcs', expires_at: '2026-12-03' },
      { name: 'Rice', current_qty: 1, unit: 'kg', expires_at: null },
    ], { dietaryPreference: 'vegetarian', healthMode: true });

    assert.equal(requestedModels.length, 2);
    assert.match(requestedModels[1], /gemini-3\.5-flash-lite:generateContent/);
    assert.equal(requestBody.generationConfig.responseFormat.text.mimeType, 'APPLICATION_JSON');
    assert.deepEqual(result.suggestions[0].uses_ingredients, ['Tomato', 'Rice']);
    assert.equal(result.ai_provider, 'gemini:gemini-3.5-flash-lite');
  });
});

test('a follow-up in an established cooking flow stays a recipe intent', async () => {
  await withEnv({ GOOGLE_API_KEY: 'test-key' }, async () => {
    axios.post = async () => ({
      data: {
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                intent: 'choose_food_mode',
                budget_inr: null,
                cuisine: null,
                dish: 'spicy vegetable curry',
                keywords: [],
                dietary: 'vegetarian',
                spice_level: 'spicy',
                urgency: null,
                raw_query: 'follow-up',
              }),
            }],
          },
        }],
      },
    });

    const intent = await detectIntent(
      'The user has already chosen cooking. They rejected paneer and want something spicy. Return a recipe intent; do not ask order or cook.'
    );

    assert.equal(intent.intent, 'recipe_cart');
    assert.equal(intent.dish, 'spicy vegetable curry');
  });
});
