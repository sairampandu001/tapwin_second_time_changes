import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export interface User {
  id: string;
  phone: string;
  name: string;
  email?: string;
  wallet_balance: number;
  is_admin: boolean;
  total_games: number;
  total_wins: number;
}

interface AuthStore {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isLoading: boolean;
  setUser: (user: User) => void;
  setTokens: (access: string, refresh: string) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshAccessToken: () => Promise<string | null>;
  updateBalance: (balance: number) => void;
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      user:         null,
      accessToken:  null,
      refreshToken: null,
      isLoading:    false,

      setUser:   (user)   => set({ user }),
      setTokens: (access, refresh) => set({ accessToken: access, refreshToken: refresh }),

      // FIX 5: Use refresh token to silently renew access token
      refreshAccessToken: async () => {
        const { refreshToken } = get();
        if (!refreshToken) return null;
        try {
          const res = await axios.post(`${API_URL}/api/auth/refresh`, { refreshToken });
          const { accessToken, refreshToken: newRefresh, user } = res.data;
          set({ accessToken, refreshToken: newRefresh, user });
          return accessToken;
        } catch {
          set({ user: null, accessToken: null, refreshToken: null });
          return null;
        }
      },

      logout: async () => {
        try {
          const { accessToken, refreshToken } = get();
          if (accessToken) {
            await axios.post(
              `${API_URL}/api/auth/logout`,
              { refreshToken },
              { headers: { Authorization: `Bearer ${accessToken}` } }
            );
          }
        } catch { /* ignore logout errors */ }
        set({ user: null, accessToken: null, refreshToken: null });
        if (typeof window !== 'undefined') {
          window.location.href = '/login';
        }
      },

      refreshUser: async () => {
        const { accessToken } = get();
        if (!accessToken) return;
        try {
          const res = await axios.get(`${API_URL}/api/auth/me`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          set({ user: res.data });
        } catch (err: any) {
          if (err.response?.status === 401) {
            // Try to refresh the token
            await get().refreshAccessToken();
          }
        }
      },

      updateBalance: (balance) => {
        const user = get().user;
        if (user) set({ user: { ...user, wallet_balance: balance } });
      },
    }),
    {
      name:        'tapwin-auth-v2', // new key so old v1 tokens don't persist
      partialize:  (s) => ({
        accessToken:  s.accessToken,
        refreshToken: s.refreshToken,
        user:         s.user,
      }),
    }
  )
);
