import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthUserDto } from '@rental-hub/api-client';

interface AuthContextValue {
  token: string | null;
  user: AuthUserDto | null;
  signIn: (token: string, user: AuthUserDto) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readUser(): AuthUserDto | null {
  try {
    const value = localStorage.getItem('user');
    return value ? (JSON.parse(value) as AuthUserDto) : null;
  } catch {
    return null;
  }
}

/** 提供与桌面端兼容的本地登录态。 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [user, setUser] = useState<AuthUserDto | null>(readUser);
  const signIn = useCallback(
    (nextToken: string, nextUser: AuthUserDto) => {
      if (localStorage.getItem('token') !== nextToken) queryClient.clear();
      localStorage.setItem('token', nextToken);
      localStorage.setItem('user', JSON.stringify(nextUser));
      setToken(nextToken);
      setUser(nextUser);
    },
    [queryClient],
  );
  const signOut = useCallback(() => {
    queryClient.clear();
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
  }, [queryClient]);
  const value = useMemo(
    () => ({ token, user, signIn, signOut }),
    [token, user, signIn, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return context;
}

export function RequireAuth() {
  const { token } = useAuth();
  const location = useLocation();
  return token ? (
    <Outlet />
  ) : (
    <Navigate to="/login" replace state={{ from: location.pathname }} />
  );
}
