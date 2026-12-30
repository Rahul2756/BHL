import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { UserProfile } from '../types/bfhl';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const TOKEN_KEY = 'bfhl_portal_token';

export function buildApiUrl(endpoint: string): string {
  if (/^https?:\/\//i.test(endpoint)) return endpoint;
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${API_BASE}${path}`;
}

export interface ApiError extends Error {
  status?: number;
  code?: string;
  data?: any;
}

interface ApiFetchOptions extends RequestInit {
  responseType?: 'json' | 'blob';
}

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (usernameOrEmail: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  apiFetch: <T = any>(endpoint: string, options?: ApiFetchOptions) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const apiFetch = useCallback(
    async <T = any>(endpoint: string, options: ApiFetchOptions = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
      if (!isFormData && options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      const targetUrl = buildApiUrl(endpoint);
      let res: Response | null = null;
      const retryDelays = [1500, 3000];
      for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
        res = await fetch(targetUrl, {
          ...options,
          headers,
        });
        if (
          (res.status === 530 || res.status === 502) &&
          attempt < retryDelays.length
        ) {
          await new Promise((r) => setTimeout(r, retryDelays[attempt]));
          continue;
        }
        break;
      }
      if (!res) {
        throw new Error('Network request failed.');
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        const fallbackMsg =
          res.status === 530
            ? 'Temporary tunnel connection drop (HTTP 530). Wait a few seconds and retry without refreshing.'
            : `Request failed (HTTP ${res.status})`;
        const err = new Error(
          errJson?.error || errJson?.message || fallbackMsg
        ) as ApiError;
        err.status = res.status;
        err.code = errJson?.code;
        err.data = errJson;

        if (res.status === 401 && token) {
          sessionStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
        }
        throw err;
      }

      if (options.responseType === 'blob') {
        return (await res.blob()) as unknown as T;
      }
      return (await res.json()) as T;
    },
    [token]
  );

  useEffect(() => {
    let active = true;
    async function verifySession() {
      if (!token) {
        if (active) {
          setUser(null);
          setIsLoading(false);
        }
        return;
      }
      try {
        const res = await fetch(buildApiUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const json = await res.json();
          if (active && json?.data?.user) {
            setUser(json.data.user);
          }
        } else if (active) {
          sessionStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
        }
      } catch {
        // Keep current token state on transient network error
      } finally {
        if (active) setIsLoading(false);
      }
    }
    verifySession();
    return () => {
      active = false;
    };
  }, [token]);

  const login = useCallback(async (usernameOrEmail: string, password: string) => {
    const res = await fetch(buildApiUrl('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usernameOrEmail, password }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.error || 'Sign-in failed. Check your credentials.');
    }
    const receivedToken = json?.data?.token;
    const receivedUser = json?.data?.user;
    if (!receivedToken || !receivedUser) {
      throw new Error('Invalid authentication response from server.');
    }
    sessionStorage.setItem(TOKEN_KEY, receivedToken);
    setToken(receivedToken);
    setUser(receivedUser);
  }, []);

  const logout = useCallback(async () => {
    try {
      if (token) {
        await fetch(buildApiUrl('/api/auth/logout'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    } finally {
      sessionStorage.removeItem(TOKEN_KEY);
      setToken(null);
      setUser(null);
    }
  }, [token]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user && !!token,
        isLoading,
        login,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
