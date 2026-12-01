const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { normaliseRestaurants, searchDineout } = require('../src/services/swiggy');
const servicePath = require.resolve('../src/services/swiggy');

test('restaurant normalization preserves location and distance metadata', () => {
  const [restaurant] = normaliseRestaurants({
    restaurants: [{
      id: 'restaurant-1',
      name: 'South Kitchen',
      avgRating: '4.4',
      costForTwo: 600,
      cuisines: ['South Indian'],
      locality: 'Koregaon Park',
      distanceKm: '2.5',
    }],
  });

  assert.equal(restaurant.price, 300);
  assert.equal(restaurant.locality, 'Koregaon Park');
  assert.equal(restaurant.distance_km, 2.5);
});

test('Dineout mock search applies city, cuisine, price, distance, and rating filters', async () => {
  const restaurants = await searchDineout({
    query: 'Biryani',
    location: 'Banjara Hills',
    budget: 250,
    maxDistanceKm: 3,
    minRating: 4.4,
  });

  assert.deepEqual(restaurants.map(restaurant => restaurant.name), ['Behrouz Biryani']);
});

test('configured Swiggy failures are surfaced instead of replaced with sample results', async () => {
  const previousClientId = process.env.SWIGGY_CLIENT_ID;
  const previousClientSecret = process.env.SWIGGY_CLIENT_SECRET;
  const originalPost = axios.post;
  const originalModule = require.cache[servicePath];
  process.env.SWIGGY_CLIENT_ID = 'test-client';
  process.env.SWIGGY_CLIENT_SECRET = 'test-secret';
  delete require.cache[servicePath];
  axios.post = async () => {
    const error = new Error('provider unavailable');
    error.response = { status: 503 };
    throw error;
  };

  try {
    const liveSwiggy = require('../src/services/swiggy');
    await assert.rejects(liveSwiggy.searchDineout({}, 'test-token'), {
      code: 'SWIGGY_MCP_UNAVAILABLE',
    });
  } finally {
    axios.post = originalPost;
    if (previousClientId === undefined) delete process.env.SWIGGY_CLIENT_ID;
    else process.env.SWIGGY_CLIENT_ID = previousClientId;
    if (previousClientSecret === undefined) delete process.env.SWIGGY_CLIENT_SECRET;
    else process.env.SWIGGY_CLIENT_SECRET = previousClientSecret;
    if (originalModule) require.cache[servicePath] = originalModule;
    else delete require.cache[servicePath];
  }
});
