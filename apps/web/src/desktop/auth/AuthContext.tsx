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
import { useAuthControllerGetProfile } from '@rental-hub/api-client';
import { Spin } from 'antd';

import { useQueryClient } from '@tanstack/react-query';

const TOKEN_KEY = 'token';
const USER_KEY = 'user';

export interface CurrentUser {
  id: string;
  account: string;
  username: string;
  roleId?: string | null;
  role?: {
    code?: string;
    id: string;
    name: string;
    permissions: string[];
  } | null;
}

interface AuthContextValue {
  token: string | null;
  user: CurrentUser | null;
  signIn: (token: string, user: CurrentUser) => void;
  signOut: () => void;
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
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_KEY),
  );
  const [user, setUserState] = useState<CurrentUser | null>(readUser);

  const profile = useAuthControllerGetProfile({
    query: { enabled: Boolean(token), retry: false },
  });
  useEffect(() => {
    const current = profile.data?.data;
    if (!current) return;
    const refreshed: CurrentUser = {
      id: current.id,
      username: current.username,
      account: current.account,
      roleId: current.role?.id,
      role: current.role,
    };
    localStorage.setItem(USER_KEY, JSON.stringify(refreshed));
    setUserState(refreshed);
  }, [profile.data]);

  const signIn = useCallback(
    (nextToken: string, nextUser: CurrentUser) => {
      queryClient.clear();
      localStorage.setItem(TOKEN_KEY, nextToken);
      localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
      setToken(nextToken);
      setUserState(nextUser);
    },
    [queryClient],
  );

  const signOut = useCallback(() => {
    queryClient.clear();
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUserState(null);
  }, [queryClient]);

  const value = useMemo(
    () => ({
      token,
      user,
      signIn,
      signOut,
    }),
    [token, user, signIn, signOut],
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

export function usePermission() {
  const permissions = useAuth().user?.role?.permissions ?? [];
  return (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);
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
