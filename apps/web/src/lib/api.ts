import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const baseURL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

// Access token lives in memory only (never localStorage).
let accessToken: string | null = null;

// One shared refresh request at a time (single-flight).
let refreshPromise: Promise<string | null> | null = null;

// Set by AuthProvider: called when the session cannot be restored.
let onSessionExpired: (() => void) | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

// Main client: adds the Bearer token and retries once after a refresh.
export const api = axios.create({ baseURL, withCredentials: true });

// Plain client for the refresh call itself (no interceptors, so no loops).
const bare = axios.create({ baseURL, withCredentials: true });

/**
 * Asks the API for a new access token using the httpOnly refresh cookie.
 * If a refresh is already running, everyone shares the same promise.
 * This is what stops React StrictMode from sending two refresh calls
 * (a second call with the same cookie would look like token reuse).
 */
export function refreshSession(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = bare
      .post<{ accessToken: string }>('/auth/refresh')
      .then((res) => {
        accessToken = res.data.accessToken;
        return accessToken;
      })
      .catch(() => {
        accessToken = null;
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

// Add the Bearer token to every request.
api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

// On 401: refresh once, then retry the original request.
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryableConfig | undefined;
    const status = error.response?.status;
    const url = original?.url ?? '';

    // Never try to refresh after a 401 from login or refresh itself.
    const isAuthCall = url.includes('/auth/login') || url.includes('/auth/refresh');

    if (status !== 401 || !original || original._retry || isAuthCall) {
      return Promise.reject(error);
    }

    original._retry = true;
    const token = await refreshSession();

    if (!token) {
      setAccessToken(null);
      onSessionExpired?.();
      return Promise.reject(error);
    }

    original.headers.Authorization = `Bearer ${token}`;
    return api(original);
  },
);