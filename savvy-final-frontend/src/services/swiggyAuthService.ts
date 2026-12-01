import * as WebBrowser from 'expo-web-browser';
import api from './api';
WebBrowser.maybeCompleteAuthSession();
export interface SwiggyStatus { connected: boolean; mcp_available: boolean; expires_at: number | null; }
export async function getSwiggyStatus(): Promise<SwiggyStatus> {
  try { const { data } = await api.get('/swiggy/status'); return data; }
  catch { return { connected: false, mcp_available: false, expires_at: null }; }
}
export async function connectSwiggy(): Promise<boolean> {
  try {
    const { data } = await api.get('/swiggy/auth-url');
    const { url, state } = data;
    const result = await WebBrowser.openAuthSessionAsync(url, 'savvy://swiggy-callback');
    if (result.type !== 'success') return false;
    const params = new URLSearchParams(result.url.split('?')[1] || '');
    const code = params.get('code'); const returnedState = params.get('state');
    if (!code || returnedState !== state) return false;
    await api.post('/swiggy/callback', { code, state: returnedState });
    return true;
  } catch { return false; }
}
export async function disconnectSwiggy() { try { await api.post('/swiggy/disconnect', {}); } catch {} }
