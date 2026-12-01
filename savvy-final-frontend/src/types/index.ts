// ─── Auth ─────────────────────────────────────────────────────────
export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  savvyId: string;          // e.g. @suchir
  householdId?: string;
  biometricsEnabled: boolean;
  healthMode: boolean;
  createdAt: string;
}

// ─── Pantry ───────────────────────────────────────────────────────
export type StockLevel = 'high' | 'medium' | 'low';

export interface PantryItem {
  id: string;
  name: string;
  emoji: string;
  quantity: number;
  unit: string;
  daysLeft: number;
  expiresAt?: string | null;
  stockLevel: StockLevel;
  category: string;
  lastUpdated: string;
}

// ─── Orders / Food ────────────────────────────────────────────────
export interface FoodResult {
  id: string;
  name: string;
  restaurant: string;
  price: number | null;
  rating?: number;
  deliveryTime?: number;
  emoji: string;
  valueScore?: number;
  distanceKm?: number | null;
  locality?: string | null;
  isBestValue?: boolean;
  cuisine: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  results?: FoodResult[];
  intent?: string;
  source?: 'swiggy' | 'mock';
  timestamp: string;
}

// ─── Offers ───────────────────────────────────────────────────────
export type OfferCategory = 'food' | 'grocery' | 'dineout';

export interface Offer {
  id: string;
  restaurantName: string;
  emoji: string;
  bgColor: string;
  iconColor: string;
  discount: string;
  discountLabel: string;
  description: string;
  paymentMethod: string;
  paymentColor: string;
  category: OfferCategory;
  expiresAt?: string;
}

// ─── Split Bills ──────────────────────────────────────────────────
export interface SplitMember {
  id: string;
  name: string;
  initials: string;
  amount: number;
  percentage: number;
  status: 'paid' | 'pending';
  avatarColor: string;
  avatarTextColor: string;
}

export interface SplitBill {
  id: string;
  title: string;
  totalAmount: number;
  date: string;
  members: SplitMember[];
  settled: boolean;
}

// ─── Navigation ───────────────────────────────────────────────────
export type RootStackParamList = {
  Splash: undefined;
  SignUp: undefined;
  SignIn: undefined;
  Main: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Pantry: undefined;
  AI: undefined;
  Offers: undefined;
  Profile: undefined;
};

export type HomeStackParamList = {
  HomeMain: undefined;
  SplitBills: undefined;
  AIOrder: undefined;
};
