import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, refreshSession, setAccessToken, setSessionExpiredHandler } from '../lib/api';
import { queryClient } from '../lib/queryClient';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  rollNo: string | null;
  roles: ('STUDENT' | 'FACULTY' | 'ADMIN')[];
  canCreateEvents: boolean;
  departmentId: string | null;
  year: number | null;
  avatar?: string | null;
  bio?: string | null;
}
export interface SignupDetails {
  rollNo?: string;
  departmentId?: string;
  year?: number;
}
interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, details?: SignupDetails) => Promise<void>;  updateUser: (user: AuthUser) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Restore the session when the page loads.
  // It uses the same shared refreshSession() as the axios interceptor, so
  // React StrictMode (which runs this effect twice in dev) sends only ONE
  // refresh request. A second request with the same cookie would look like
  // token reuse and revoke every session.
  useEffect(() => {
    let active = true;

    setSessionExpiredHandler(() => {
      setUser(null);
    });

    (async () => {
      try {
        const token = await refreshSession();
        if (token) {
          const res = await api.get<AuthUser>('/me');
          if (active) setUser(res.data);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
      setSessionExpiredHandler(null);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    // Errors (401, 403 EMAIL_NOT_VERIFIED) go to the Login page.
    const res = await api.post<{ accessToken: string }>('/auth/login', { email, password });
    setAccessToken(res.data.accessToken);
    const me = await api.get<AuthUser>('/me');
    setUser(me.data);
  }, []);

    const register = useCallback(
    async (name: string, email: string, password: string, details?: SignupDetails) => {
      await api.post('/auth/register', { name, email, password, ...details });
    },
    [],
  );
  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Even if the call fails, clear the local session.
    }
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, isLoading, login, register, logout, updateUser: setUser }),
    [user, isLoading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}