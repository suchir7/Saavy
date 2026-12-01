/**
 * Savvy Global Store — Zustand
 * 
 * Data screens may use fallback data when the backend is unreachable.
 * Assistant results come from the backend and are labelled when they are samples.
 */

import { create } from 'zustand';
import { isAxiosError } from 'axios';
import * as AuthService from '../services/authService';
import * as AIService from '../services/aiService';
import * as PantryService from '../services/pantryService';
import { getToken } from '../services/api';
import { PantryItem, ChatMessage, Offer, SplitBill, FoodResult } from '../types';

// ─── Rich fallback data (shown when backend unreachable) ──────────────────────
const FALLBACK_PANTRY: PantryItem[] = [
  { id:'1', name:'Basmati Rice',  emoji:'🌾', quantity:2.4,  unit:'kg',   daysLeft:10, stockLevel:'high',   category:'Grains',     lastUpdated:'' },
  { id:'2', name:'Toor Dal',      emoji:'🟡', quantity:800,  unit:'g',    daysLeft:6,  stockLevel:'medium', category:'Grains',     lastUpdated:'' },
  { id:'3', name:'Amul Milk',     emoji:'🥛', quantity:400,  unit:'ml',   daysLeft:2,  stockLevel:'low',    category:'Dairy',      lastUpdated:'' },
  { id:'4', name:'Sunflower Oil', emoji:'🫙', quantity:180,  unit:'ml',   daysLeft:3,  stockLevel:'low',    category:'Oils',       lastUpdated:'' },
  { id:'5', name:'Garlic',        emoji:'🧄', quantity:1,    unit:'bulb', daysLeft:5,  stockLevel:'medium', category:'Vegetables', lastUpdated:'' },
  { id:'6', name:'Wheat Flour',   emoji:'🌾', quantity:1200, unit:'g',    daysLeft:14, stockLevel:'high',   category:'Grains',     lastUpdated:'' },
  { id:'7', name:'Onions',        emoji:'🧅', quantity:6,    unit:'pcs',  daysLeft:12, stockLevel:'high',   category:'Vegetables', lastUpdated:'' },
  { id:'8', name:'Tomatoes',      emoji:'🍅', quantity:4,    unit:'pcs',  daysLeft:4,  stockLevel:'medium', category:'Vegetables', lastUpdated:'' },
];

const FALLBACK_OFFERS: Offer[] = [
  { id:'1', restaurantName:'Wok Express',     emoji:'🍜', bgColor:'#FFF0EA', iconColor:'#E8551F', discount:'40%',  discountLabel:'off',      description:'Min ₹199 · Food',       paymentMethod:'PhonePe UPI',  paymentColor:'#6366F1', category:'food'    },
  { id:'2', restaurantName:'Instamart',        emoji:'🛒', bgColor:'#ECFDF5', iconColor:'#059669', discount:'Free', discountLabel:'delivery', description:'No minimum · Grocery',  paymentMethod:'HDFC Credit',  paymentColor:'#10B981', category:'grocery' },
  { id:'3', restaurantName:'Dineout',          emoji:'🍽️',bgColor:'#F5F3FF', iconColor:'#7C3AED', discount:'20%',  discountLabel:'cashback', description:'Up to ₹150 · Dine out', paymentMethod:'Any UPI',      paymentColor:'#7C3AED', category:'dineout' },
  { id:'4', restaurantName:'Behrouz Biryani',  emoji:'🍛', bgColor:'#FFF1F2', iconColor:'#E11D48', discount:'30%',  discountLabel:'off',      description:'Min ₹349 · Food',       paymentMethod:'Swiggy Money', paymentColor:'#E11D48', category:'food'    },
  { id:'5', restaurantName:'Paradise',         emoji:'🍚', bgColor:'#FFF8ED', iconColor:'#D97706', discount:'₹50',  discountLabel:'off',      description:'Min ₹249 · Biryani',    paymentMethod:'Paytm UPI',    paymentColor:'#D97706', category:'food'    },
];

const FALLBACK_SPLITS: SplitBill[] = [
  {
    id:'1', title:'Zomato order · Nov 12', totalAmount:535, date:'Nov 12', settled:false,
    members:[
      { id:'u1', name:'Suchir (you)', initials:'SC', amount:214, percentage:40, status:'paid',    avatarColor:'#FFF0EA', avatarTextColor:'#E8551F' },
      { id:'u2', name:'Kiran',        initials:'KR', amount:171, percentage:32, status:'pending', avatarColor:'#F5F3FF', avatarTextColor:'#7C3AED' },
      { id:'u3', name:'Meghna',       initials:'MG', amount:150, percentage:28, status:'pending', avatarColor:'#FFF1F2', avatarTextColor:'#E11D48' },
    ],
  },
];

// ─── Store types ──────────────────────────────────────────────────────────────
interface SavvyStore {
  user: AuthService.AuthResponse['user'] | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authError: string | null;

  pantryItems: PantryItem[];
  pantryLoading: boolean;

  messages: ChatMessage[];
  isChatLoading: boolean;
  currentSessionId: string | undefined;
  pendingRecipe: AIService.RecipePreview | null;
  pendingFoodChoice: { dish: string | null; mode: 'order' | 'cook' | null; context: string } | null;

  offers: Offer[];
  offersLoading: boolean;
  selectedOfferCategory: string;

  splitBills: SplitBill[];
  notifications: any[];
  notificationsLoading: boolean;
  notificationsError: string | null;
  todaySavings: number;

  signUp: (name: string, email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  restoreSession: () => Promise<void>;
  clearAuthError: () => void;

  loadPantry: () => Promise<void>;
  removePantryItem: (id: string) => Promise<void>;

  sendMessage: (content: string, inputMode?: 'text' | 'voice') => Promise<string | undefined>;
  clearChat: () => void;

  loadOffers: () => Promise<void>;
  setOfferCategory: (cat: string) => void;

  loadNotifications: () => Promise<void>;
}

const EMOJI_MAP: Record<string, string> = {
  rice:'🌾', dal:'🟡', milk:'🥛', oil:'🫙', garlic:'🧄',
  flour:'🌾', onion:'🧅', tomato:'🍅', egg:'🥚', butter:'🧈',
};

function buildWelcomeMessage(): ChatMessage {
  return {
    id: '0',
    role: 'assistant',
    content: "Hey! I'm Savvy 👋 Tell me what you feel like eating. If you haven't decided, I'll ask whether you'd like to order it or cook at home.",
    timestamp: new Date().toISOString(),
  };
}

function apiItemToFrontend(item: PantryService.PantryItemAPI): PantryItem {
  const nameKey = item.name.toLowerCase().split(' ')[0];
  return {
    id: item.id,
    name: item.name,
    emoji: EMOJI_MAP[nameKey] ?? '📦',
    quantity: item.current_qty,
    unit: item.unit ?? 'units',
    daysLeft: PantryService.daysLeft(item),
    expiresAt: item.expires_at,
    stockLevel: PantryService.toStockLevel(item),
    category: item.category ?? 'Other',
    lastUpdated: item.last_restocked_at,
  };
}

function formatRecipePreview(recipe: AIService.RecipePreview): string {
  const ingredients = recipe.ingredients
    .map(item => `• ${item.name} — ${item.qty} ${item.unit}`)
    .join('\n');
  const instructions = recipe.instructions
    .slice(0, 6)
    .map((step, index) => `${index + 1}. ${step}`)
    .join('\n');
  return `🍳 ${recipe.dish_name} · ${recipe.servings} servings\n\nIngredients\n${ingredients}\n\nQuick method\n${instructions}\n\nReply “OK” to review the missing groceries in Recipe → Cart. Nothing will be added until you confirm there.`;
}

function isRecipeConfirmation(message: string): boolean {
  return /^(yes|yeah|yep|ok|okay|sure|go ahead|proceed|add it|add them|yes please|okay proceed|ok proceed)$/i
    .test(message.trim().replace(/[.!?]+$/, '').replace(/\s+/g, ' '));
}

function isRecipeCancellation(message: string): boolean {
  return /^(no|nope|cancel|not now|maybe later|skip)$/i
    .test(message.trim().replace(/[.!?]+$/, '').replace(/\s+/g, ' '));
}

function getFoodModeChoice(message: string): 'order' | 'cook' | null {
  const answer = message.trim().toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ');
  if (/^(order|order it|i(?:'ll| will| want to) order(?: it)?|let's order|lets order|buy it|delivery)\b/.test(answer)) {
    return 'order';
  }
  if (/^(cook|cook it|i(?:'ll| will| want to) cook(?: it)?|i(?:'ll| will| want to) make it|i(?:'ll| will| want to) prepare it|let's cook|lets cook|at home)\b/.test(answer)) {
    return 'cook';
  }
  return null;
}

function getFoodChoiceDetails(message: string): string {
  return message.trim()
    .replace(/^(?:(?:i'll|i will|i want to|let's|lets)\s+)?(?:order|buy|purchase|cook|make|prepare)(?:\s+(?:it|at home))?\s*/i, '')
    .trim();
}

// ─── Store ────────────────────────────────────────────────────────────────────
export const useSavvyStore = create<SavvyStore>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: false,
  authError: null,

  pantryItems: FALLBACK_PANTRY,
  pantryLoading: false,

  messages: [buildWelcomeMessage()],
  isChatLoading: false,
  currentSessionId: undefined,
  pendingRecipe: null,
  pendingFoodChoice: null,

  offers: FALLBACK_OFFERS,
  offersLoading: false,
  selectedOfferCategory: 'All',

  splitBills: FALLBACK_SPLITS,
  notifications: [],
  notificationsLoading: false,
  notificationsError: null,
  todaySavings: 87,

  // ── Auth ──────────────────────────────────────────────────────────────────

  signUp: async (name, email, password) => {
    set({ isLoading: true, authError: null });
    try {
      const res = await AuthService.register({ name, email, password });
      set({ isLoading: false, isAuthenticated: true, user: res.user, todaySavings: 0 });
      get().loadPantry();
      get().loadOffers();
    } catch (err: any) {
      const msg = err.response?.data?.error ?? err.message ?? 'Registration failed. Please try again.';
      set({ isLoading: false, authError: msg });
      throw new Error(msg);
    }
  },

  signIn: async (email, password) => {
    set({ isLoading: true, authError: null });
    try {
      const res = await AuthService.login({ email, password });
      set({ isLoading: false, isAuthenticated: true, user: res.user });
      get().loadPantry();
      get().loadOffers();
    } catch (err: any) {
      const msg = err.response?.data?.error ?? err.message ?? 'Sign in failed. Check your credentials.';
      set({ isLoading: false, authError: msg });
      throw new Error(msg);
    }
  },

  signOut: async () => {
    await AuthService.signOut();
    set({
      user: null,
      isAuthenticated: false,
      messages: [buildWelcomeMessage()],
      currentSessionId: undefined,
      pendingRecipe: null,
      pendingFoodChoice: null,
      pantryItems: FALLBACK_PANTRY,
      todaySavings: 87,
    });
  },

  restoreSession: async () => {
    const token = await getToken();
    if (!token) return;
    try {
      const user = await AuthService.getProfile();
      set({ isAuthenticated: true, user });
      get().loadPantry();
      get().loadOffers();
    } catch {
      await AuthService.signOut();
    }
  },

  clearAuthError: () => set({ authError: null }),

  // ── Pantry ────────────────────────────────────────────────────────────────

  loadPantry: async () => {
    set({ pantryLoading: true });
    try {
      const items = await PantryService.getPantryItems();
      const mapped = items.map(apiItemToFrontend);
      set({ pantryItems: mapped, pantryLoading: false });
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 404) {
        set({ pantryItems: [], pantryLoading: false });
        return;
      }
      set({ pantryLoading: false });
    }
  },

  removePantryItem: async (id) => {
    set(s => ({ pantryItems: s.pantryItems.filter(i => i.id !== id) }));
    try {
      await PantryService.deletePantryItem(id);
    } catch (error) {
      await get().loadPantry();
      throw error;
    }
  },

  // ── AI Chat ───────────────────────────────────────────────────────────────

  sendMessage: async (content, inputMode = 'text') => {
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content,
      timestamp: new Date().toISOString(),
    };
    const pendingRecipe = get().pendingRecipe;
    if (pendingRecipe && isRecipeConfirmation(content)) {
      const assistantMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `Opening Recipe → Cart for ${pendingRecipe.dish_name}. Review the missing ingredients there before adding them.`,
        timestamp: new Date().toISOString(),
      };
      set(s => ({
        messages: [...s.messages, userMsg, assistantMsg],
        pendingRecipe: null,
        isChatLoading: false,
      }));
      return pendingRecipe.dish_name;
    }
    if (pendingRecipe && isRecipeCancellation(content)) {
      const assistantMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: 'No problem — I will not prepare a grocery cart. Tell me if you want to cook something else.',
        timestamp: new Date().toISOString(),
      };
      set(s => ({
        messages: [...s.messages, userMsg, assistantMsg],
        pendingRecipe: null,
        isChatLoading: false,
      }));
      return undefined;
    }

    let requestContent = content;
    const requestedFoodMode = pendingRecipe ? getFoodModeChoice(content) : null;
    if (pendingRecipe && requestedFoodMode === 'order') {
      requestContent = `I want to order ${getFoodChoiceDetails(content) || pendingRecipe.dish_name}.`;
    }
    const pendingFoodChoice = get().pendingFoodChoice;
    if (pendingFoodChoice && isRecipeCancellation(content)) {
      const assistantMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: 'No problem. Tell me what you would like to eat whenever you are ready.',
        timestamp: new Date().toISOString(),
      };
      set(s => ({
        messages: [...s.messages, userMsg, assistantMsg],
        pendingFoodChoice: null,
        isChatLoading: false,
      }));
      return undefined;
    }
    if (pendingFoodChoice) {
      const mode = pendingFoodChoice.mode || getFoodModeChoice(content);
      if (!mode) {
        const updatedContext = `${pendingFoodChoice.context} ${content}`.trim();
        const assistantMsg: ChatMessage = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: `Got it: ${content.trim()}. Would you like to ${pendingFoodChoice.dish ? `order ${pendingFoodChoice.dish}` : 'order food'} or cook at home? Reply “Order” or “Cook”.`,
          timestamp: new Date().toISOString(),
        };
        set(s => ({
          messages: [...s.messages, userMsg, assistantMsg],
          pendingFoodChoice: { ...pendingFoodChoice, context: updatedContext },
          isChatLoading: false,
        }));
        return undefined;
      }

      const details = pendingFoodChoice.mode ? content.trim() : getFoodChoiceDetails(content);
      const dish = details || pendingFoodChoice.dish;
      if (!dish) {
        const assistantMsg: ChatMessage = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: `Sure — what would you like to ${mode === 'order' ? 'order' : 'cook'}?`,
          timestamp: new Date().toISOString(),
        };
        set(s => ({
          messages: [...s.messages, userMsg, assistantMsg],
          pendingFoodChoice: { dish: null, mode, context: pendingFoodChoice.context },
          isChatLoading: false,
        }));
        return undefined;
      }
      requestContent = `I want to ${mode} ${dish}. Preserve any constraints from the original request: ${pendingFoodChoice.context}`;
    }
    set(s => ({
      messages: [...s.messages, userMsg],
      isChatLoading: true,
      pendingRecipe: null,
      pendingFoodChoice: null,
    }));

    try {
      // Call real backend
      const result = await AIService.detectIntent(requestContent, get().currentSessionId, inputMode);
      set({ currentSessionId: result.session_id });
      const intent = result.intent;

      let replyText = result.reply?.trim() || 'I couldn’t prepare a response. Please rephrase your request and try again.';
      let results: FoodResult[] | undefined;
      let nextPendingRecipe: AIService.RecipePreview | null = null;
      let nextPendingFoodChoice: { dish: string | null; mode: 'order' | 'cook' | null; context: string } | null = null;

      if (intent.intent === 'order_food' || intent.intent === 'dineout') {
        const backendResults: FoodResult[] = Array.isArray(result.results)
          ? AIService.enrichWithEmoji(result.results.filter((item: any) => typeof item?.name === 'string' && item.name.trim()).slice(0, 3)).map((r: any, index) => ({
              id: String(r.id || `restaurant-${index}-${r.name}`),
              name: r.name,
              restaurant: r.place_name && r.place_name !== r.name ? r.place_name : '',
              price: Number.isFinite(Number(r.price)) && Number(r.price) > 0 ? Number(r.price) : null,
              rating: typeof r.rating === 'number' && Number.isFinite(r.rating) ? r.rating : undefined,
              deliveryTime: intent.intent === 'dineout'
                ? undefined
                : typeof r.delivery_time_mins === 'number' && Number.isFinite(r.delivery_time_mins) ? r.delivery_time_mins : undefined,
              emoji: r.emoji || '🍽️',
              valueScore: typeof r.value_score === 'number' && Number.isFinite(r.value_score) ? r.value_score : undefined,
              distanceKm: typeof r.distance_km === 'number' && Number.isFinite(r.distance_km) ? r.distance_km : null,
              locality: r.locality || null,
              isBestValue: Boolean(r.isBestValue),
              cuisine: r.cuisine || 'Indian',
            }))
          : [];
        results = backendResults;

      } else if (intent.intent === 'recipe_cart') {
        if (result.recipe?.ingredients?.length) {
          nextPendingRecipe = result.recipe;
          replyText = `${replyText}\n\n${formatRecipePreview(result.recipe)}`;
        }

      } else if (intent.intent === 'choose_food_mode') {
        nextPendingFoodChoice = { dish: intent.dish || null, mode: null, context: content };
      }

      const assistantMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: replyText,
        results,
        intent: intent.intent,
        source: result.source,
        timestamp: new Date().toISOString(),
      };
      set(s => ({
        messages: [...s.messages, assistantMsg],
        isChatLoading: false,
        pendingRecipe: nextPendingRecipe,
        pendingFoodChoice: nextPendingFoodChoice,
      }));

    } catch (error) {
      const backendError = isAxiosError(error) ? error.response?.data?.error : null;
      const assistantMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: typeof backendError === 'string'
          ? backendError
          : "I couldn't reach the assistant. Please check that the backend is running and try again.",
        timestamp: new Date().toISOString(),
      };
      set(s => ({
        messages: [...s.messages, assistantMsg],
        isChatLoading: false,
        pendingRecipe: null,
        pendingFoodChoice: null,
      }));
    }
  },

  clearChat: () => set({
    messages: [buildWelcomeMessage()],
    currentSessionId: undefined,
    pendingRecipe: null,
    pendingFoodChoice: null,
  }),

  // ── Offers ────────────────────────────────────────────────────────────────

  loadOffers: async () => {
    set({ offersLoading: true });
    // Fallback offers are already loaded by default
    // In production, this fetches from backend
    try {
      const api = (await import('../services/api')).default;
      const { data } = await api.post('/ai/intent', { message: 'show me best food offers and coupons' });
      const coupons = data?.coupons;
      if (coupons && coupons.length > 0) {
        const mapped: Offer[] = coupons.map((o: any, i: number) => ({
          id: o.id ?? String(i),
          restaurantName: o.title ?? 'Special Offer',
          emoji: ['🍜','🛒','🍽️','🍛','🍔'][i % 5],
          bgColor: ['#FFF0EA','#ECFDF5','#F5F3FF','#FFF1F2','#FFF8ED'][i % 5],
          iconColor: ['#E8551F','#059669','#7C3AED','#E11D48','#D97706'][i % 5],
          discount: o.discount_type === 'percentage' ? `${o.discount_value}%` : o.discount_type === 'free_delivery' ? 'Free' : `₹${o.discount_value}`,
          discountLabel: o.discount_type === 'percentage' ? 'off' : o.discount_type === 'free_delivery' ? 'delivery' : 'off',
          description: o.description ?? `Min ₹${o.min_order ?? 0}`,
          paymentMethod: o.payment_modes?.[0] ?? 'Any UPI',
          paymentColor: '#6366F1',
          category: 'food' as const,
        }));
        set({ offers: mapped, offersLoading: false });
      } else {
        set({ offersLoading: false });
      }
    } catch {
      set({ offersLoading: false }); // Keep beautiful fallback offers
    }
  },

  setOfferCategory: (cat) => set({ selectedOfferCategory: cat }),

  loadNotifications: async () => {
    set({ notificationsLoading: true, notificationsError: null });
    try {
      const api = (await import('../services/api')).default;
      const { data } = await api.get('/alert/notifications?limit=10');
      if (!Array.isArray(data?.notifications)) {
        throw new Error('Invalid notifications response');
      }
      set({ notifications: data.notifications, notificationsLoading: false });
    } catch {
      set({
        notificationsLoading: false,
        notificationsError: 'Could not load updates. Pull down to try again.',
      });
    }
  },
}));
