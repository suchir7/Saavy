/**
 * Swiggy MCP Service Layer — v2 (Real MCP Protocol)
 * JSON-RPC 2.0 over HTTP POST to mcp.swiggy.com/{food|im|dineout}
 * Falls back to mock data when credentials not yet configured
 */
const axios = require('axios');
const logger = require('../utils/logger');

const ENDPOINTS = {
  food:    process.env.SWIGGY_MCP_FOOD_URL    || 'https://mcp.swiggy.com/food',
  im:      process.env.SWIGGY_MCP_IM_URL      || 'https://mcp.swiggy.com/im',
  dineout: process.env.SWIGGY_MCP_DINEOUT_URL || 'https://mcp.swiggy.com/dineout',
};
const CLIENT_ID     = process.env.SWIGGY_CLIENT_ID;
const CLIENT_SECRET = process.env.SWIGGY_CLIENT_SECRET;
const MCP_AVAILABLE = !!(CLIENT_ID && CLIENT_SECRET);

let _rpcId = 1;
const nextId = () => _rpcId++;

// ─── Core caller ──────────────────────────────────────────────────────────────
async function callTool(service, toolName, args = {}, userToken = null) {
  if (!MCP_AVAILABLE || !userToken) {
    logger.debug(`[MCP MOCK] ${toolName}`);
    return getMockResult(toolName, args);
  }
  const payload = { jsonrpc: '2.0', id: nextId(), method: 'tools/call', params: { name: toolName, arguments: args } };
  try {
    logger.info(`[MCP] ${service}/${toolName}`);
    const res = await axios.post(ENDPOINTS[service], payload, {
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${userToken}`, 'x-client-id': CLIENT_ID },
      timeout: 12000,
    });
    const text = res.data?.result?.content?.find(c => c.type === 'text')?.text || '{}';
    try { return JSON.parse(text); } catch { return { raw: text }; }
  } catch (err) {
    if (err.response?.status === 401) { const e = new Error('SWIGGY_TOKEN_EXPIRED'); e.code = 'SWIGGY_TOKEN_EXPIRED'; throw e; }
    logger.error(`[MCP] ${toolName} failed: ${err.message}`);
    const failure = new Error('Swiggy service is temporarily unavailable');
    failure.code = 'SWIGGY_MCP_UNAVAILABLE';
    throw failure;
  }
}

// ─── OAuth helpers ────────────────────────────────────────────────────────────
async function exchangeCodeForToken(code, codeVerifier, redirectUri) {
  const res = await axios.post('https://auth.swiggy.com/oauth/token', {
    grant_type: 'authorization_code', code, code_verifier: codeVerifier,
    redirect_uri: redirectUri, client_id: CLIENT_ID, client_secret: CLIENT_SECRET,
  });
  return res.data;
}
function buildAuthUrl(codeChallenge, state, redirectUri) {
  const p = new URLSearchParams({ response_type:'code', client_id: CLIENT_ID||'', redirect_uri: redirectUri,
    scope:'mcp:tools mcp:resources mcp:prompts', code_challenge: codeChallenge, code_challenge_method:'S256', state });
  return `https://auth.swiggy.com/oauth/authorize?${p}`;
}

// ─── Food tools ───────────────────────────────────────────────────────────────
const getAddresses = (t) => callTool('food','get_addresses',{},t);
const searchRestaurants = ({query='',lat,lng,dietary,budget}={},t) =>
  callTool('food','search_restaurants',{query,latitude:lat,longitude:lng,dietary_preference:dietary||null},t)
    .then(r => normaliseRestaurants(r,budget));
const searchMenu = ({restaurantId,query}={},t) => callTool('food','search_menu',{restaurant_id:restaurantId,query},t);
const getRestaurantMenu = (id,t) => callTool('food','get_restaurant_menu',{restaurant_id:id},t);
const updateFoodCart = ({restaurantId,items}={},t) => callTool('food','update_food_cart',{restaurant_id:restaurantId,items},t);
const getFoodCart = (t) => callTool('food','get_food_cart',{},t);
const flushFoodCart = (t) => callTool('food','flush_food_cart',{},t);
const fetchFoodCoupons = ({restaurantId}={},t) => callTool('food','fetch_food_coupons',{restaurant_id:restaurantId},t).then(normaliseCoupons);
const applyFoodCoupon = ({couponCode,restaurantId}={},t) => callTool('food','apply_food_coupon',{coupon_code:couponCode,restaurant_id:restaurantId},t);
const placeFoodOrder = ({addressId,paymentMethod}={},t) => callTool('food','place_food_order',{address_id:addressId,payment_method:paymentMethod},t);
const getFoodOrders = (t) => callTool('food','get_food_orders',{},t);
const trackFoodOrder = (id,t) => callTool('food','track_food_order',{order_id:id},t);

// ─── Instamart tools ──────────────────────────────────────────────────────────
const searchProducts = (query,t) => callTool('im','search_products',{query},t).then(normaliseProducts);
const getGoToItems = (t) => callTool('im','your_go_to_items',{},t).then(normaliseProducts);
const updateInstamartCart = (items,t) => callTool('im','update_cart',{items},t);
const getInstamartCart = (t) => callTool('im','get_cart',{},t);
const clearInstamartCart = (t) => callTool('im','clear_cart',{},t);
const checkoutInstamart = ({addressId,paymentMethod}={},t) => callTool('im','checkout',{address_id:addressId,payment_method:paymentMethod},t);
const getInstamartOrders = (t) => callTool('im','get_orders',{},t);
const trackInstamartOrder = (id,t) => callTool('im','track_order',{order_id:id},t);
const getItemPrice = async (itemId,t) => { const r = await searchProducts(itemId,t); return r[0]||null; };
const getBulkItemPrices = (ids=[],t) => Promise.all(ids.map(id=>getItemPrice(id,t).catch(()=>null))).then(r=>r.filter(Boolean));

// ─── Dineout tools ────────────────────────────────────────────────────────────
const searchDineout = ({query='',location='',lat,lng,budget,minRating=0,maxDistanceKm}={},t) => {
  const searchQuery = [query, location].filter(Boolean).join(' ').trim();
  const isMock = !MCP_AVAILABLE || !t;
  return callTool('dineout','search_restaurants',{
    query: searchQuery,
    latitude: lat,
    longitude: lng,
  },t).then(raw => normaliseRestaurants(raw, budget)
    .filter(restaurant => restaurant.rating >= minRating)
    .filter(restaurant => maxDistanceKm === undefined ||
      (restaurant.distance_km !== null && restaurant.distance_km <= maxDistanceKm))
    .filter(restaurant => !isMock || !query ||
      query.toLowerCase().split(/\s+/).some(term =>
        `${restaurant.name} ${restaurant.cuisine}`.toLowerCase().includes(term)))
    .filter(restaurant => !isMock || !location || location.toLowerCase() === 'hyderabad' ||
      restaurant.locality?.toLowerCase().includes(location.toLowerCase())));
};

// ─── Unified ──────────────────────────────────────────────────────────────────
const getOffers = ({place_id,order_type='food'}={},t) =>
  callTool(order_type==='dineout'?'dineout':'food','fetch_food_coupons',{restaurant_id:place_id},t).then(normaliseCoupons);

// ─── Normalisers ──────────────────────────────────────────────────────────────
function normaliseRestaurants(raw, budget) {
  const list = raw?.restaurants || raw?.data?.restaurants || [];
  if (!Array.isArray(list)) return [];
  return list.map(r => {
    const rawDistance = r.distance_km ?? r.distanceKm;
    return {
      id: r.id||r.restaurant_id, name: r.name,
      rating: parseFloat(r.avgRating||r.rating||0),
      delivery_time_mins: r.sla?.deliveryTime||r.deliveryTime||30,
      price: r.costForTwo ? Math.round(r.costForTwo/2) : (r.price||150),
      distance_km: rawDistance !== undefined && rawDistance !== null && rawDistance !== '' && Number.isFinite(Number(rawDistance))
        ? Number(rawDistance)
        : null,
      locality: r.locality || r.area || r.address?.locality || r.city || null,
      is_veg: !!(r.veg||r.purely_veg),
      cuisine: Array.isArray(r.cuisines) ? r.cuisines.join(', ') : (r.cuisine||''),
      image: r.cloudinaryImageId||r.image||null,
      place_id: r.id||r.restaurant_id, place_name: r.name,
      discount: r.aggregatedDiscountInfoV3?.header||null,
    };
  }).filter(r => !budget || r.price <= budget);
}

function normaliseProducts(raw) {
  const list = raw?.products||raw?.data?.products||raw?.items||raw||[];
  if (!Array.isArray(list)) return [];
  return list.map(p => ({
    id: p.id||p.product_id||p.item_id, name: p.name||p.item_name,
    price: parseFloat(p.price||p.selling_price||0),
    mrp: parseFloat(p.mrp||p.market_price||p.price||0),
    unit: p.unit||p.weight||'', image: p.image||p.imageUrl||null,
    in_stock: p.inStock!==false && p.available!==false,
    category: p.category||p.subcategory||'',
  }));
}

function normaliseCoupons(raw) {
  const list = raw?.coupons||raw?.offers||raw?.data?.coupons||[];
  if (!Array.isArray(list)) return [];
  return list.map(o => ({
    id: o.id||o.offerId||o.coupon_id,
    title: o.header||o.title||o.couponCode,
    description: o.description||'',
    discount_type: o.offerType==='percent'?'percentage':(o.offerType||'flat'),
    discount_value: parseFloat(o.discountValue||o.discount||0),
    max_discount: parseFloat(o.maxDiscount||0)||null,
    min_order: parseFloat(o.minOrderValue||0),
    payment_modes: o.paymentModes||[],
    coupon_code: o.couponCode||o.code||'',
    valid_until: o.validTill||null,
  }));
}

// ─── Mock fallback data ────────────────────────────────────────────────────────
function getMockResult(toolName) {
  switch(toolName) {
    case 'search_restaurants': return { restaurants:[
      {id:'r1',name:'Behrouz Biryani',avgRating:4.5,sla:{deliveryTime:35},costForTwo:400,cuisines:['Biryani'],veg:false,locality:'Banjara Hills',distanceKm:2.4,aggregatedDiscountInfoV3:{header:'30% OFF'}},
      {id:'r2',name:'Paradise',avgRating:4.7,sla:{deliveryTime:30},costForTwo:350,cuisines:['Biryani','South Indian'],veg:false,locality:'Hitech City',distanceKm:4.1},
      {id:'r3',name:'Saravana Bhavan',avgRating:4.4,sla:{deliveryTime:25},costForTwo:250,cuisines:['South Indian'],veg:true,locality:'Banjara Hills',distanceKm:3.2,aggregatedDiscountInfoV3:{header:'20% OFF'}},
      {id:'r4',name:"McDonald's",avgRating:4.2,sla:{deliveryTime:20},costForTwo:300,cuisines:['Burgers'],veg:false,locality:'Gachibowli',distanceKm:6.5},
      {id:'r5',name:"Haldiram's",avgRating:4.3,sla:{deliveryTime:22},costForTwo:200,cuisines:['Snacks'],veg:true,locality:'Madhapur',distanceKm:5.7},
    ]};
    case 'search_products': case 'your_go_to_items': return { products:[
      {id:'p1',name:'Aashirvaad Atta 5kg',price:285,mrp:310,unit:'5kg',inStock:true,category:'Grains'},
      {id:'p2',name:'Amul Milk 1L',price:68,mrp:72,unit:'1L',inStock:true,category:'Dairy'},
      {id:'p3',name:'Toor Dal 1kg',price:145,mrp:160,unit:'1kg',inStock:true,category:'Pulses'},
      {id:'p4',name:'Sunflower Oil 1L',price:135,mrp:148,unit:'1L',inStock:true,category:'Oils'},
      {id:'p5',name:'Onions 1kg',price:42,mrp:50,unit:'1kg',inStock:true,category:'Vegetables'},
      {id:'p6',name:'Tomatoes 500g',price:28,mrp:35,unit:'500g',inStock:true,category:'Vegetables'},
    ]};
    case 'fetch_food_coupons': return { coupons:[
      {id:'c1',couponCode:'SAVE40',header:'40% OFF up to ₹80',discountValue:40,offerType:'percent',maxDiscount:80,minOrderValue:199,paymentModes:['upi']},
      {id:'c2',couponCode:'HDFC50',header:'₹50 OFF with HDFC',discountValue:50,offerType:'flat',minOrderValue:299,paymentModes:['credit_card']},
      {id:'c3',couponCode:'FREEDEL',header:'Free Delivery',discountValue:0,offerType:'free_delivery',minOrderValue:0},
      {id:'c4',couponCode:'UPI20',header:'20% OFF via UPI',discountValue:20,offerType:'percent',maxDiscount:60,minOrderValue:149,paymentModes:['upi']},
    ]};
    case 'get_food_cart': case 'get_cart': return {items:[],total:0};
    case 'get_addresses': return {addresses:[{id:'a1',label:'Home',address:'123 Sample St, Hyderabad',is_default:true}]};
    default: return {};
  }
}

module.exports = {
  MCP_AVAILABLE, exchangeCodeForToken, buildAuthUrl,
  getAddresses, searchRestaurants, searchMenu, getRestaurantMenu,
  updateFoodCart, getFoodCart, flushFoodCart, fetchFoodCoupons,
  applyFoodCoupon, placeFoodOrder, getFoodOrders, trackFoodOrder,
  searchProducts, getGoToItems, updateInstamartCart, getInstamartCart,
  clearInstamartCart, checkoutInstamart, getInstamartOrders, trackInstamartOrder,
  getItemPrice, getBulkItemPrices, searchDineout, getOffers,
  normaliseRestaurants, normaliseProducts, normaliseCoupons,
};
