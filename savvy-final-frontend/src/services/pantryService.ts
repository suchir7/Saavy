/**
 * Pantry Service
 * Wraps /api/v1/pantry/* endpoints.
 */

import api from './api';

export interface PantryItemAPI {
  id: string;
  household_id: string;
  instamart_item_id: string | null;
  name: string;
  category: string | null;
  unit: string | null;
  total_qty: number;
  current_qty: number;
  refill_threshold: number;
  depletion_rate: number | null;
  estimated_empty_at: string | null;
  expires_at: string | null;
  auto_refill: boolean;
  last_restocked_at: string;
}

export interface AddPantryItemPayload {
  name: string;
  category?: string;
  unit?: string;
  total_qty: number;
  instamart_item_id?: string;
  depletion_rate?: number;
  expires_at?: string | null;
  auto_refill?: boolean;
}

export interface MealSuggestion {
  dish_name: string;
  cuisine: string;
  reason: string;
  uses_ingredients: string[];
}

// ─── Fetch all items ───────────────────────────────────────────────────────────
export async function getPantryItems(): Promise<PantryItemAPI[]> {
  const { data } = await api.get('/pantry');
  return data.items;
}

// ─── Low-stock items ───────────────────────────────────────────────────────────
export async function getLowStockItems(): Promise<PantryItemAPI[]> {
  const { data } = await api.get('/pantry/low-stock');
  return data.items;
}

// ─── Add item ──────────────────────────────────────────────────────────────────
export async function addPantryItem(payload: AddPantryItemPayload): Promise<string> {
  const { data } = await api.post('/pantry', payload);
  return data.id;
}

export async function getMealSuggestions(): Promise<{
  suggestions: MealSuggestion[];
  ai_provider: string;
}> {
  const { data } = await api.post('/pantry/meal-suggestions', {});
  return data;
}

// ─── Update item ───────────────────────────────────────────────────────────────
export async function updatePantryItem(
  id: string,
  updates: Partial<{
    current_qty: number;
    total_qty: number;
    depletion_rate: number;
    expires_at: string | null;
    auto_refill: boolean;
  }>
) {
  await api.put(`/pantry/${id}`, updates);
}

// ─── Delete item ───────────────────────────────────────────────────────────────
export async function deletePantryItem(id: string) {
  await api.delete(`/pantry/${id}`);
}

// ─── Sync after Instamart order ────────────────────────────────────────────────
export async function syncPantryAfterOrder(
  items: { instamart_item_id: string; name: string; qty: number; unit?: string }[]
) {
  const { data } = await api.post('/pantry/sync-order', { items });
  return data;
}

// ─── Map API items to frontend StockLevel ────────────────────────────────────
export type StockLevel = 'high' | 'medium' | 'low';

export function toStockLevel(item: PantryItemAPI): StockLevel {
  if (item.total_qty === 0) return 'low';
  const pct = item.current_qty / item.total_qty;
  if (pct > 0.5) return 'high';
  if (pct > 0.2) return 'medium';
  return 'low';
}

// ─── Days left estimate ────────────────────────────────────────────────────────
export function daysLeft(item: PantryItemAPI): number {
  if (item.estimated_empty_at) {
    const diff = new Date(item.estimated_empty_at).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }
  if (item.depletion_rate && item.depletion_rate > 0) {
    return Math.floor(item.current_qty / item.depletion_rate);
  }
  // Fallback rough estimate
  if (item.total_qty > 0) {
    const pct = item.current_qty / item.total_qty;
    return Math.round(pct * 14);
  }
  return 0;
}
