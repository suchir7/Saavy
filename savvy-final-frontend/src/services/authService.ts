/**
 * Auth Service
 * Wraps /api/v1/auth/* endpoints + SecureStore persistence.
 */

import api, { storeToken, clearToken } from './api';

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  phone?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    health_mode: boolean;
    dietary_preference: string | null;
    household_id: string | null;
  };
}

// ─── Register ──────────────────────────────────────────────────────────────────
export async function register(payload: RegisterPayload): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>('/auth/register', payload);
  await storeToken(data.token);
  return data;
}

// ─── Login ─────────────────────────────────────────────────────────────────────
export async function login(payload: LoginPayload): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>('/auth/login', payload);
  await storeToken(data.token);
  return data;
}

// ─── Sign out ──────────────────────────────────────────────────────────────────
export async function signOut() {
  await clearToken();
}

// ─── Get current profile ───────────────────────────────────────────────────────
export async function getProfile() {
  const { data } = await api.get('/user/me');
  return data.user;
}

// ─── Update profile / preferences ─────────────────────────────────────────────
export async function updateProfile(updates: Record<string, any>) {
  const { data } = await api.patch('/user/me', updates);
  return data;
}

// ─── Save Expo push token ──────────────────────────────────────────────────────
export async function savePushToken(token: string) {
  await api.patch('/user/push-token', { token });
}
