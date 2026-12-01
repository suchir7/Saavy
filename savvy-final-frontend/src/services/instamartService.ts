/**
 * Instamart Service — wraps /api/v1/pantry goto-items and cart
 */
import api from './api';

export interface GotoItem {
  id: string;
  name: string;
  price: number;
  mrp: number;
  unit: string;
  image: string | null;
  in_stock: boolean;
  category: string;
  already_in_pantry: boolean;
}

export async function getGoToItems(): Promise<GotoItem[]> {
  const { data } = await api.get('/pantry/goto-items');
  return data.items;
}

export async function triggerAutoRefill() {
  const { data } = await api.post('/pantry/auto-refill', {});
  return data;
}

export async function searchFood(query: string, budget?: number) {
  const { data } = await api.post('/ai/intent', {
    message: query + (budget ? ` budget ₹${budget}` : ''),
    input_mode: 'text',
  });
  return { intent: data.intent, results: data.results || [], coupons: data.coupons || [] };
}
