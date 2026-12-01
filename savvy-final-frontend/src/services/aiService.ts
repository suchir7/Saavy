/**
 * AI Service
 * Wraps the backend's multi-provider AI conversation endpoints.
 */

import api from './api';

export interface IntentResult {
  session_id: string;
  reply: string;
  reply_source: 'ai' | 'template';
  source: 'swiggy' | 'mock';
  results?: FoodItem[];
  coupons?: { title?: string; coupon_code?: string }[];
  intent: {
    intent: string;
    budget_inr: number | null;
    servings: number | null;
    location: string | null;
    min_rating: number | null;
    max_distance_km: number | null;
    cuisine: string | null;
    dish: string | null;
    keywords: string[];
    dietary: string | null;
    spice_level: string | null;
    urgency: string | null;
    raw_query: string;
  };
  recipe?: RecipePreview;
}

export interface RecipePreview {
  dish_name: string;
  servings: number;
  ai_provider?: string;
  ingredients: { name: string; qty: number | string; unit: string }[];
  instructions: string[];
}

export interface FoodItem {
  id: string;
  name: string;
  rating: number;
  delivery_time_mins: number;
  price: number;
  is_veg: boolean;
  cuisine: string;
  image?: string;
  place_id: string;
  place_name: string;
  value_score?: number;
  reasoning?: string;
  isBestValue?: boolean;
  emoji?: string;
}

// ─── Detect intent (primary AI entry point) ────────────────────────────────────
export async function detectIntent(
  message: string,
  sessionId?: string,
  inputMode: 'text' | 'voice' = 'text'
): Promise<IntentResult> {
  const { data } = await api.post<IntentResult>('/ai/intent', {
    message,
    session_id: sessionId,
    input_mode: inputMode,
  });
  return data;
}

// ─── General chat turn ─────────────────────────────────────────────────────────
export async function chat(
  message: string,
  history: { role: 'user' | 'assistant'; content: string }[] = []
): Promise<string> {
  const { data } = await api.post<{ reply: string }>('/ai/chat', { message, history });
  return data.reply;
}

// ─── Health nudge ──────────────────────────────────────────────────────────────
export async function getHealthNudge(): Promise<{ nudge: string; streak: number }> {
  const { data } = await api.post('/ai/nudge', {});
  return data;
}

// ─── Emoji map for food results ────────────────────────────────────────────────
const CUISINE_EMOJI: Record<string, string> = {
  chinese: '🍜', south_indian: '🫓', north_indian: '🍛',
  biryani: '🍚', pizza: '🍕', burger: '🍔', desserts: '🍰',
  chinese_fried: '🥡', andhra: '🌶️', fast_food: '🍟',
  healthy: '🥗', default: '🍽️',
};

export function enrichWithEmoji(items: FoodItem[]): FoodItem[] {
  return items.map((item, idx) => {
    const cuisineKey = item.cuisine?.toLowerCase().replace(/[^a-z]/g, '_') ?? 'default';
    const emoji = CUISINE_EMOJI[cuisineKey] ?? CUISINE_EMOJI.default;
    return {
      ...item,
      emoji,
      isBestValue: idx === 0,
    };
  });
}
