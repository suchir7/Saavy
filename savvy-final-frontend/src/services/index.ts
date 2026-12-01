/**
 * Offers Service — /api/v1/offer
 */
import api from './api';

export interface OfferAPI {
  id: string;
  title: string;
  description: string;
  discount_type: 'percentage' | 'flat' | 'free_delivery';
  discount_value: number;
  max_discount: number | null;
  min_order: number;
  payment_modes: string[];
  coupon_code: string | null;
  valid_until: string | null;
}

export async function getAvailableOffers(placeId?: string, orderType = 'food') {
  const { data } = await api.get('/offer/available', {
    params: { place_id: placeId, order_type: orderType },
  });
  return data.offers as OfferAPI[];
}

export async function getBestOffer(cartTotal: number, placeId?: string, orderType = 'food') {
  const { data } = await api.post('/offer/best', {
    cart_total: cartTotal,
    place_id: placeId,
    order_type: orderType,
  });
  return data as {
    payment_mode: string;
    cart_total: number;
    best_offer: OfferAPI | null;
    savings_summary: string;
  };
}

// ─────────────────────────────────────────────────────────────────────────────

/**
 * Orders Service — /api/v1/order
 */
export interface CreateOrderPayload {
  order_type: 'food' | 'grocery' | 'dineout';
  subtotal: number;
  final_amount: number;
  discount_applied?: number;
  coupon_code?: string;
  payment_method?: string;
  ai_query?: string;
  ai_reasoning?: string;
  household_id?: string;
  place_id?: string;
  place_name?: string;
  items?: {
    item_name: string;
    item_id?: string;
    quantity: number;
    unit_price: number;
  }[];
}

export async function createOrder(payload: CreateOrderPayload): Promise<string> {
  const { data } = await api.post('/order', payload);
  return data.order_id;
}

export async function getOrderHistory(limit = 20, offset = 0, type?: string) {
  const { data } = await api.get('/order/history', {
    params: { limit, offset, type },
  });
  return data.orders;
}

export async function getOrderDetail(orderId: string) {
  const { data } = await api.get(`/order/${orderId}`);
  return data;
}

export async function calculateSplit(orderId: string) {
  const { data } = await api.post(`/order/${orderId}/split`, {});
  return data as {
    order_id: string;
    total: number;
    splits: { user_id: string; name: string; amount_owed: number }[];
  };
}

// ─────────────────────────────────────────────────────────────────────────────

/**
 * Household Service — /api/v1/household
 */
export async function createHousehold(name: string) {
  const { data } = await api.post('/household', { name });
  return data as { id: string; name: string; invite_code: string };
}

export async function joinHousehold(inviteCode: string) {
  const { data } = await api.post('/household/join', { invite_code: inviteCode });
  return data;
}

export async function getHousehold() {
  const { data } = await api.get('/household');
  return data as { household: any; members: any[] };
}

// ─────────────────────────────────────────────────────────────────────────────

/**
 * Recipe Service — /api/v1/recipe
 */
export interface RecipeIngredient {
  name: string;
  qty: number;
  unit: string;
  in_pantry?: boolean;
  pantry_qty?: number;
}

export interface RecipeCart {
  dish: string;
  total_ingredients: number;
  missing: RecipeIngredient[];
  available: RecipeIngredient[];
  cart_ready: RecipeIngredient[];
}

export async function parseRecipe(dish: string) {
  const { data } = await api.post('/recipe/parse', { dish_name: dish, servings: 2 });
  return data.recipe;
}

export async function getRecipeCart(dish: string): Promise<RecipeCart> {
  const { data } = await api.post('/recipe/cart', { dish_name: dish, items: [] });
  return data as RecipeCart;
}

// ─────────────────────────────────────────────────────────────────────────────

/**
 * Alerts Service — /api/v1/alert
 */
export async function getNotifications(limit = 30) {
  const { data } = await api.get('/alert/notifications', { params: { limit } });
  return data.notifications;
}
