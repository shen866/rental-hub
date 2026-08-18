import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Spin } from 'antd';

const TOKEN_KEY = 'token';
const USER_KEY = 'user';

export interface CurrentUser {
  id: string;
  phone: string;
  username: string;
  roleId?: string | null;
  role?: { id: string; name: string; permissions: string[] } | null;
}

interface AuthContextValue {
  token: string | null;
  user: CurrentUser | null;
  grantedPermissions: string[];
  signIn: (token: string, user: CurrentUser) => void;
  signOut: () => void;
  setUser: (user: CurrentUser) => void;
  hasPermission: (p: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readUser(): CurrentUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as CurrentUser) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_KEY),
  );
  const [user, setUserState] = useState<CurrentUser | null>(readUser);

  const grantedPermissions = useMemo(
    () => user?.role?.permissions ?? [],
    [user],
  );

  const hasPermission = useCallback(
    (p: string) =>
      grantedPermissions.includes('*') || grantedPermissions.includes(p),
    [grantedPermissions],
  );

  const signIn = useCallback((nextToken: string, nextUser: CurrentUser) => {
    localStorage.setItem(TOKEN_KEY, nextToken);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUserState(nextUser);
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUserState(null);
  }, []);

  const setUser = useCallback((nextUser: CurrentUser) => {
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setUserState(nextUser);
  }, []);

  const value = useMemo(
    () => ({
      token,
      user,
      grantedPermissions,
      hasPermission,
      signIn,
      signOut,
      setUser,
    }),
    [
      token,
      user,
      grantedPermissions,
      hasPermission,
      signIn,
      signOut,
      setUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth 必须在 AuthProvider 内使用');
  }
  return ctx;
}

export function RequireAuth() {
  const { token, user } = useAuth();
  const location = useLocation();
  if (!token) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (!user) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 80 }}>
        <Spin size="large" />
      </div>
    );
  }
  return <Outlet />;
}
