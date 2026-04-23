import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

const api = axios.create({
  baseURL:  `${API_URL}/api`,
  timeout:  15000,
  headers:  { 'Content-Type': 'application/json' },
});

const getStoredTokens = () => {
  if (typeof window === 'undefined') return { accessToken: null, refreshToken: null };
  try {
    const stored = localStorage.getItem('tapwin-auth-v2');
    if (!stored) return { accessToken: null, refreshToken: null };
    const { state } = JSON.parse(stored);
    return {
      accessToken:  state?.accessToken  || null,
      refreshToken: state?.refreshToken || null,
    };
  } catch {
    return { accessToken: null, refreshToken: null };
  }
};

// ── Request interceptor: attach access token ─────────────────────────
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const { accessToken } = getStoredTokens();
  if (accessToken && config.headers) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

// ── Response interceptor: silent refresh on 401 ───────────────────────
let isRefreshing  = false;
let failedQueue: Array<{ resolve: (v: string) => void; reject: (e: any) => void }> = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) prom.reject(error);
    else prom.resolve(token!);
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // If 401 and not already retrying and not the refresh endpoint itself
    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/refresh') &&
      !originalRequest.url?.includes('/auth/logout')
    ) {
      if (isRefreshing) {
        // Queue this request until the refresh completes
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers!.Authorization = `Bearer ${token}`;
          return api(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const { refreshToken } = getStoredTokens();

      if (!refreshToken) {
        processQueue(error, null);
        isRefreshing = false;
        if (typeof window !== 'undefined') window.location.href = '/login';
        return Promise.reject(error);
      }

      try {
        const res = await axios.post(`${API_URL}/api/auth/refresh`, { refreshToken });
        const { accessToken: newAccess, refreshToken: newRefresh, user } = res.data;

        // Update stored tokens
        const stored = localStorage.getItem('tapwin-auth-v2');
        if (stored) {
          const parsed = JSON.parse(stored);
          parsed.state.accessToken  = newAccess;
          parsed.state.refreshToken = newRefresh;
          parsed.state.user         = user;
          localStorage.setItem('tapwin-auth-v2', JSON.stringify(parsed));
        }

        api.defaults.headers.common['Authorization'] = `Bearer ${newAccess}`;
        originalRequest.headers!.Authorization       = `Bearer ${newAccess}`;

        processQueue(null, newAccess);
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        localStorage.removeItem('tapwin-auth-v2');
        if (typeof window !== 'undefined') window.location.href = '/login';
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default api;
