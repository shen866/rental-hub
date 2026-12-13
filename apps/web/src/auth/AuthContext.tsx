import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  useAuthControllerGetProfile,
  type AuthUserDto,
} from '@rental-hub/api-client';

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

/** 在同一来源下复用本地登录态。 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [user, setUser] = useState<AuthUserDto | null>(readUser);
  const profile = useAuthControllerGetProfile({
    query: { enabled: Boolean(token), retry: false },
  });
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
  useEffect(() => {
    const current = user;
    const refreshed = profile.data?.data;
    if (current && refreshed && refreshed.id === current.id) {
      const nextUser: AuthUserDto = {
        ...current,
        ...refreshed,
        role: refreshed.role
          ? {
              ...refreshed.role,
              description: current.role?.description,
              system: current.role?.system ?? false,
            }
          : null,
      };
      if (JSON.stringify(current) !== JSON.stringify(nextUser)) {
        localStorage.setItem('user', JSON.stringify(nextUser));
        setUser(nextUser);
      }
      return;
    }
    const profileError: unknown = profile.error;
    if (profileError instanceof ApiError && profileError.status === 401) {
      signOut();
    }
  }, [profile.data, profile.error, signOut, user]);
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
  // 只在未登录时直接打开业务链接才记录来源，退出或改密后不重开原任务。
  const [from] = useState(() =>
    token ? undefined : location.pathname + location.search + location.hash,
  );
  return token ? <Outlet /> : <Navigate to="/login" replace state={{ from }} />;
}
