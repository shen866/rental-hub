import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { isSystemUser } from './systemPermissions';

const TOKEN_KEY = 'token';
const ORG_ID_KEY = 'orgId';
const ORG_NAME_KEY = 'orgName';
const USER_KEY = 'user';

export interface CurrentUser {
  id: string;
  phone: string;
  username: string;
  systemRole?: string;
}

export interface CurrentOrg {
  id: string;
  name: string;
}

interface AuthContextValue {
  token: string | null;
  user: CurrentUser | null;
  org: CurrentOrg | null;
  /** 登录/注册成功后调用：写入 token 与用户信息 */
  signIn: (token: string, user: CurrentUser) => void;
  signOut: () => void;
  /** 选择/切换组织：写入 localStorage，api-client mutator 会自动携带 */
  selectOrg: (org: CurrentOrg) => void;
  setUser: (user: CurrentUser) => void;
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

function readOrg(): CurrentOrg | null {
  const id = localStorage.getItem(ORG_ID_KEY);
  if (!id) {
    return null;
  }
  return { id, name: localStorage.getItem(ORG_NAME_KEY) ?? '' };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_KEY),
  );
  const [user, setUserState] = useState<CurrentUser | null>(readUser);
  const [org, setOrg] = useState<CurrentOrg | null>(readOrg);

  const signIn = useCallback((nextToken: string, nextUser: CurrentUser) => {
    localStorage.setItem(TOKEN_KEY, nextToken);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUserState(nextUser);
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ORG_ID_KEY);
    localStorage.removeItem(ORG_NAME_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUserState(null);
    setOrg(null);
  }, []);

  const selectOrg = useCallback((nextOrg: CurrentOrg) => {
    localStorage.setItem(ORG_ID_KEY, nextOrg.id);
    localStorage.setItem(ORG_NAME_KEY, nextOrg.name);
    setOrg(nextOrg);
  }, []);

  const setUser = useCallback((nextUser: CurrentUser) => {
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setUserState(nextUser);
  }, []);

  const value = useMemo(
    () => ({ token, user, org, signIn, signOut, selectOrg, setUser }),
    [token, user, org, signIn, signOut, selectOrg, setUser],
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

/** 路由守卫：未登录跳 /login，已登录未选组织跳 /select-org（系统用户除外，可直接进 /admin） */
export function RequireAuth() {
  const { token, user, org } = useAuth();
  const location = useLocation();
  if (!token) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (!org && !isSystemUser(user?.systemRole)) {
    return <Navigate to="/select-org" replace />;
  }
  return <Outlet />;
}

/** 路由守卫：平台运营后台，仅 ADMIN / OPERATOR 可进 */
export function RequireSystemRole() {
  const { token, user } = useAuth();
  const location = useLocation();
  if (!token) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (!isSystemUser(user?.systemRole)) {
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}
