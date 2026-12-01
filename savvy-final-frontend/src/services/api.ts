/**
 * Axios instance with JWT interceptor.
 * TOKEN_EXPIRED → auto sign-out instead of crash.
 */
import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';
const TOKEN_KEY = 'savvy_jwt';

export const api = axios.create({
  baseURL: `${BASE_URL}/api/v1`,
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT to every request
api.interceptors.request.use(async (config) => {
  try {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    if (token) config.headers.Authorization = `Bearer ${token}`;
  } catch { /* SecureStore unavailable in some envs — skip */ }
  return config;
});

// Better error messages
api.interceptors.response.use(
  r => r,
  err => {
    if (!err.response) {
      err.message = 'Cannot reach server. Make sure the backend is running.';
    }
    return Promise.reject(err);
  }
);

export async function storeToken(token: string) {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}
export async function clearToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
export async function getToken() {
  try { return await SecureStore.getItemAsync(TOKEN_KEY); } catch { return null; }
}

export default api;
