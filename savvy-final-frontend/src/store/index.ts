/**
 * Savvy Global Store — Zustand
 * 
 * DEMO-READY: Every action works with beautiful mock data when 
 * the backend is unreachable. Real API calls are attempted first,
 * fallback data shown instantly on any error.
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

// ─── Food results for AI chat demo ────────────────────────────────────────────
const FOOD_POOLS: Record<string, FoodResult[]> = {
  spicy: [
    { id:'r1', name:'Spicy Schezwan Rice',    restaurant:'Wok Express',     price:139, rating:4.3, deliveryTime:22, emoji:'🌶️', valueScore:8.4, isBestValue:true,  cuisine:'Chinese'      },
    { id:'r2', name:'Andhra Chicken Fry',     restaurant:'Behrouz',         price:149, rating:4.5, deliveryTime:30, emoji:'🍗', valueScore:7.9, isBestValue:false, cuisine:'Andhra'       },
    { id:'r3', name:'Peri Peri Noodles',      restaurant:'Noodle Co',       price:129, rating:4.1, deliveryTime:18, emoji:'🍜', valueScore:7.3, isBestValue:false, cuisine:'Fusion'       },
  ],
  biryani: [
    { id:'r1', name:'Hyderabadi Dum Biryani', restaurant:'Paradise',        price:189, rating:4.7, deliveryTime:35, emoji:'🍛', valueScore:9.1, isBestValue:true,  cuisine:'Hyderabadi'  },
    { id:'r2', name:'Chicken Biryani',        restaurant:'Behrouz Biryani', price:199, rating:4.5, deliveryTime:28, emoji:'🍚', valueScore:8.2, isBestValue:false, cuisine:'Mughlai'      },
    { id:'r3', name:'Veg Biryani',            restaurant:'Dum House',       price:149, rating:4.2, deliveryTime:25, emoji:'🥗', valueScore:7.6, isBestValue:false, cuisine:'South Indian' },
  ],
  healthy: [
    { id:'r1', name:'Grilled Chicken Bowl',   restaurant:'EatFit',          price:179, rating:4.4, deliveryTime:25, emoji:'🥗', valueScore:8.1, isBestValue:true,  cuisine:'Healthy'      },
    { id:'r2', name:'Quinoa Salad',           restaurant:'Salad Days',      price:149, rating:4.2, deliveryTime:20, emoji:'🥙', valueScore:7.8, isBestValue:false, cuisine:'Continental'  },
    { id:'r3', name:'Multigrain Wrap',        restaurant:'Subway',          price:129, rating:4.0, deliveryTime:15, emoji:'🌯', valueScore:7.2, isBestValue:false, cuisine:'Continental'  },
  ],
  pizza: [
    { id:'r1', name:'Margherita Pizza',       restaurant:'Domino\'s',       price:199, rating:4.1, deliveryTime:30, emoji:'🍕', valueScore:7.9, isBestValue:true,  cuisine:'Italian'      },
    { id:'r2', name:'Pepperoni Pizza',        restaurant:'Pizza Hut',       price:249, rating:4.3, deliveryTime:35, emoji:'🍕', valueScore:7.4, isBestValue:false, cuisine:'Italian'      },
    { id:'r3', name:'BBQ Chicken Pizza',      restaurant:'La Pino\'z',      price:179, rating:4.0, deliveryTime:25, emoji:'🍕', valueScore:7.2, isBestValue:false, cuisine:'Italian'      },
  ],
  default: [
    { id:'r1', name:'Butter Chicken',         restaurant:'Punjabi Tadka',   price:189, rating:4.6, deliveryTime:28, emoji:'🍛', valueScore:8.8, isBestValue:true,  cuisine:'North Indian' },
    { id:'r2', name:'Masala Dosa',            restaurant:'MTR',             price:99,  rating:4.5, deliveryTime:20, emoji:'🫓', valueScore:8.4, isBestValue:false, cuisine:'South Indian' },
    { id:'r3', name:'Veg Hakka Noodles',      restaurant:'Mainland China',  price:159, rating:4.2, deliveryTime:25, emoji:'🍜', valueScore:7.5, isBestValue:false, cuisine:'Chinese'      },
  ],
};

function getResultsForIntent(intent: any): FoodResult[] {
  const spice   = intent?.spice_level ?? '';
  const cuisine = (intent?.cuisine ?? '').toLowerCase();
  const dish    = (intent?.dish ?? '').toLowerCase();
  const keywords = (intent?.keywords ?? []).join(' ').toLowerCase();
  const combined = cuisine + dish + keywords + spice;

  let pool =
    combined.includes('spicy') || spice === 'spicy'           ? FOOD_POOLS.spicy   :
    combined.includes('biryani')                               ? FOOD_POOLS.biryani :
    combined.includes('healthy') || combined.includes('veg')  ? FOOD_POOLS.healthy :
    combined.includes('pizza')                                 ? FOOD_POOLS.pizza   :
    FOOD_POOLS.default;

  if (intent?.budget_inr) {
    const filtered = pool.filter(r => r.price <= intent.budget_inr);
    pool = filtered.length > 0 ? filtered : pool;
  }
  return pool;
}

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

  sendMessage: (content: string) => Promise<string | undefined>;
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

  sendMessage: async (content) => {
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
    } else if (pendingRecipe) {
      requestContent = [
        'The user has already chosen cooking and is continuing a recipe conversation.',
        `They rejected the previous suggestion (${pendingRecipe.dish_name}).`,
        `Their new request is: ${content}`,
        'Suggest a different specific dish that follows their earlier dietary and health preferences.',
        'Return a recipe intent and do not ask whether they want to order or cook.',
      ].join(' ');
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
        const assistantMsg: ChatMessage = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: `Would you like to order${pendingFoodChoice.dish ? ` ${pendingFoodChoice.dish}` : ' food'} or cook at home? Reply “Order” or “Cook”.`,
          timestamp: new Date().toISOString(),
        };
        set(s => ({ messages: [...s.messages, userMsg, assistantMsg], isChatLoading: false }));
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
      const result: any = await AIService.detectIntent(requestContent, get().currentSessionId, 'text');
      set({ currentSessionId: result.session_id });
      const intent = result.intent;

      let replyText = '';
      let results: FoodResult[] | undefined;
      let nextPendingRecipe: AIService.RecipePreview | null = null;
      let nextPendingFoodChoice: { dish: string | null; mode: 'order' | 'cook' | null; context: string } | null = null;

      if (intent.intent === 'order_food' || intent.intent === 'dineout') {
        const parts: string[] = [];
        if (intent.budget_inr) parts.push(`within ₹${intent.budget_inr}`);
        if (intent.cuisine)    parts.push(intent.cuisine);
        if (intent.spice_level) parts.push(intent.spice_level);
        replyText = `Got it! Here are the best picks${parts.length ? ` for ${parts.join(', ')}` : ''}, ranked by value score (rating × portion ÷ price):`;

        const backendResults: FoodResult[] = Array.isArray(result.results) && result.results.length > 0
          ? AIService.enrichWithEmoji(result.results).map((r: any) => ({
              id: String(r.id || Math.random()),
              name: r.name,
              restaurant: r.place_name || r.name,
              price: Number(r.price || 0),
              rating: Number(r.rating || 4.2),
              deliveryTime: Number(r.delivery_time_mins || 25),
              emoji: r.emoji || '🍽️',
              valueScore: Number(r.value_score || 8.0),
              isBestValue: Boolean(r.isBestValue),
              cuisine: r.cuisine || 'Indian',
            }))
          : [];
        results = backendResults.length > 0 ? backendResults : getResultsForIntent(intent);

      } else if (intent.intent === 'order_grocery') {
        const itemsList = Array.isArray(result.results) && result.results.length > 0
          ? result.results.slice(0, 3).map((p: any) => `${p.name} (₹${p.price})`).join(', ')
          : null;
        replyText = itemsList
          ? `🛒 Found on Instamart: ${itemsList}. Ready to add to your cart!`
          : `🛒 Searching Instamart for "${intent.keywords?.join(', ') ?? content}". Adding the best matches to your cart...`;

      } else if (intent.intent === 'recipe_cart') {
        if (result.recipe?.ingredients?.length) {
          nextPendingRecipe = result.recipe;
          replyText = formatRecipePreview(result.recipe);
        } else {
          replyText = `I couldn't prepare a recipe preview for ${intent.dish || content}. Please try the dish name again.`;
        }

      } else if (intent.intent === 'choose_food_mode') {
        nextPendingFoodChoice = { dish: intent.dish || null, mode: null, context: content };
        replyText = `Would you like to ${intent.dish ? `order ${intent.dish}` : 'order food'} or cook at home? Reply “Order” or “Cook”.`;

      } else if (intent.intent === 'check_offers') {
        const topOffer = Array.isArray(result.coupons) && result.coupons[0]
          ? `${result.coupons[0].title} (${result.coupons[0].coupon_code})`
          : '40% off at Wok Express with PhonePe UPI';
        replyText = `🏷️ Top offer right now: ${topOffer}. Check the Offers tab to auto-match with your payment method!`;

      } else {
        // General — use chat
        try {
          replyText = await AIService.chat(content, get().messages.slice(-6).map(m => ({ role: m.role, content: m.content })));
        } catch {
          replyText = "I'm here to help with food orders, grocery runs, and recipes. What would you like?";
        }
      }

      const assistantMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: replyText,
        results,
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
