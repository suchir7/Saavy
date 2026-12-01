const test = require('node:test');
const assert = require('node:assert/strict');
const { normaliseRestaurants, searchDineout } = require('../src/services/swiggy');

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
