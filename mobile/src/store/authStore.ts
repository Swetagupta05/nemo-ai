import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { AuthUser } from '@/types/finance';
import { useChatSheetStore } from '@/store/chatSheetStore';

const TOKEN_KEY = 'nemo_auth_token';
const API_URL_KEY = 'nemo_api_url';

function defaultApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  }
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000';
  }
  return 'http://localhost:4000';
}

async function saveSecure(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.setItem(key, value);
    } catch {}
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function readSecure(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function deleteSecure(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.removeItem(key);
    } catch {}
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  apiBaseUrl: string;
  hydrated: boolean;
  setSession: (token: string, user: AuthUser) => Promise<void>;
  setUser: (user: AuthUser) => void;
  setApiBaseUrl: (url: string) => Promise<void>;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  apiBaseUrl: defaultApiUrl(),
  hydrated: false,

  setSession: async (token, user) => {
    await saveSecure(TOKEN_KEY, token);
    set({ token, user });
  },

  setUser: (user) => set({ user }),

  setApiBaseUrl: async (url) => {
    const cleaned = url.trim().replace(/\/$/, '');
    await saveSecure(API_URL_KEY, cleaned);
    set({ apiBaseUrl: cleaned });
  },

  logout: async () => {
    await deleteSecure(TOKEN_KEY);
    useChatSheetStore.getState().resetConversation();
    set({ token: null, user: null });
  },

  hydrate: async () => {
    const [token, savedUrl] = await Promise.all([
      readSecure(TOKEN_KEY),
      readSecure(API_URL_KEY),
    ]);
    set({
      token,
      apiBaseUrl: savedUrl || defaultApiUrl(),
      hydrated: true,
    });
  },
}));
