import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { SpinLoading } from 'antd-mobile';
import type { AuthUserDto } from '@rental-hub/api-client';

type AuthValue = {
  token: string | null;
  user: AuthUserDto | null;
  signIn: (token: string, user: AuthUserDto) => void;
  signOut: () => void;
};

const AuthContext = createContext<AuthValue | null>(null);

function storedUser(): AuthUserDto | null {
  try {
    const value = localStorage.getItem('user');
    return value ? (JSON.parse(value) as AuthUserDto) : null;
  } catch {
    return null;
  }
}

/** 提供与 API 客户端共用的本地登录态。 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [user, setUser] = useState<AuthUserDto | null>(storedUser);
  const value = useMemo<AuthValue>(
    () => ({
      token,
      user,
      signIn(nextToken, nextUser) {
        localStorage.setItem('token', nextToken);
        localStorage.setItem('user', JSON.stringify(nextUser));
        setToken(nextToken);
        setUser(nextUser);
      },
      signOut() {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setToken(null);
        setUser(null);
      },
    }),
    [token, user],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return value;
}

export function RequireAuth() {
  const { token } = useAuth();
  const location = useLocation();
  if (!token)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function PageLoading() {
  return (
    <div className="page-loading">
      <SpinLoading color="primary" />
    </div>
  );
}
