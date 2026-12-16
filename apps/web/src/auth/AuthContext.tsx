import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  bindAccount,
  bindBusiness,
  type ApartmentSessionDto,
  useSetupControllerGetStatus,
  useAccountAccessControllerEnter,
  useAuthControllerGetProfile,
  type AuthUserDto,
} from '@rental-hub/api-client';

import { apartmentPath } from '../lib/businessRoutes';

interface AuthContextValue {
  token: string | null;
  user: AuthUserDto | null;
  signIn: (token: string, user: AuthUserDto) => void;
  signOut: () => void;
  apartment?: ApartmentSessionDto;
  operate: (session: ApartmentSessionDto, epoch: string) => void;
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

/** 在路由快照动画开始前记住首页位置和当前公寓，刷新只恢复同一代会话。 */
function useRouteHistory(
  token: string | null,
  apartment?: ApartmentSessionDto,
) {
  const location = useLocation();
  const home = useRef<{ homeIndex: number; homePath: string } | undefined>(
    undefined,
  );
  useLayoutEffect(() => {
    const entry = window.history.state as {
      key?: string;
      idx?: number;
      homeIndex?: number;
      homePath?: string;
      epoch?: string;
    } | null;
    if (!token) {
      home.current = undefined;
      return;
    }
    if (!entry || (entry.key ?? 'default') !== location.key) return;
    const path = location.pathname.replace(/\/+$/, '');
    const index = entry.idx ?? 0;
    if (path === '/my-apartments' || path === '/apartments')
      home.current = { homeIndex: index, homePath: path };
    else if (entry.homeIndex !== undefined && entry.homePath)
      home.current = { homeIndex: entry.homeIndex, homePath: entry.homePath };
    else if (home.current && index <= home.current.homeIndex)
      home.current = undefined;
    const epoch = localStorage.getItem('apartmentEpoch');
    const session =
      apartment &&
      path.startsWith('/a/' + apartment.apartmentId + '/') &&
      epoch &&
      !entry.epoch
        ? { epoch, apartmentId: apartment.apartmentId }
        : undefined;
    if (
      session ||
      (home.current &&
        (entry.homeIndex !== home.current.homeIndex ||
          entry.homePath !== home.current.homePath))
    )
      window.history.replaceState(
        { ...entry, ...home.current, ...session },
        '',
      );
  }, [location, token, apartment]);
}

/** 在同一来源下复用本地登录态。 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [apartment, setApartment] = useState<ApartmentSessionDto>();
  const operate = useCallback((session: ApartmentSessionDto, epoch: string) => {
    if (epoch !== localStorage.getItem('apartmentEpoch')) return;
    bindBusiness({
      token: session.apartmentToken,
      epoch,
      membershipId: session.membershipId,
    });
    setApartment(session);
  }, []);
  useEffect(() => {
    if (!apartment) return;
    function expired() {
      window.location.replace(import.meta.env.BASE_URL + 'my-apartments');
    }
    window.addEventListener('apartment-expired', expired);
    return () => window.removeEventListener('apartment-expired', expired);
  }, [apartment]);
  const [token, setToken] = useState(() => {
    const initial = localStorage.getItem('token');
    bindAccount(initial);
    return initial;
  });
  const [user, setUser] = useState<AuthUserDto | null>(readUser);
  useRouteHistory(token, apartment);
  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === 'token' || event.key === 'apartmentEpoch')
        window.location.reload();
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) window.location.reload();
    }
    window.addEventListener('pageshow', restore);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  const profile = useAuthControllerGetProfile({
    query: { enabled: Boolean(token), retry: false },
  });
  const signIn = useCallback(
    (nextToken: string, nextUser: AuthUserDto) => {
      if (localStorage.getItem('token') !== nextToken) queryClient.clear();
      localStorage.removeItem('apartmentEpoch');
      localStorage.setItem('token', nextToken);
      localStorage.setItem('user', JSON.stringify(nextUser));
      setApartment(undefined);
      bindAccount(nextToken);
      setToken(nextToken);
      setUser(nextUser);
    },
    [queryClient],
  );
  const signOut = useCallback(() => {
    queryClient.clear();
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setApartment(undefined);
    bindAccount(null);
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
    () => ({
      token,
      user:
        apartment && user
          ? {
              ...user,
              roleId: apartment.roleId,
              role: {
                id: apartment.roleId,
                name: apartment.role,
                system: apartment.systemRole,
                code: apartment.roleCode,
                permissions: apartment.permissions,
              },
            }
          : user,
      apartment,
      operate,
      signIn,
      signOut,
    }),
    [token, user, apartment, operate, signIn, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return context;
}

/** 只为本标签内同一代会话恢复页面，浏览器历史不保存公寓令牌。 */
function ResumeApartment({ id, epoch }: { id: string; epoch: string }) {
  const { operate } = useAuth();
  const enter = useAccountAccessControllerEnter({
    mutation: {
      gcTime: 0,
      onSuccess: ({ data }) => operate(data, epoch),
    },
  });
  const { mutate } = enter;
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate({ data: { apartmentId: id } });
  }, [mutate, id]);
  return enter.isError ? (
    <Navigate to="/my-apartments" replace />
  ) : (
    <p className="p-5 text-muted">正在核验公寓身份…</p>
  );
}

/** 区分账号、平台和公寓路由。后退时拒绝在另一套公寓下重新打开旧任务。 */
export function RequireAuth() {
  const { token, apartment } = useAuth();
  const status = useSetupControllerGetStatus();
  const scoped = status.data?.data.apartmentMode;
  const location = useLocation();
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const { scopeId } = useParams();
  const account =
    path === '/account' ||
    path === '/account/password' ||
    path === '/my-apartments' ||
    path.startsWith('/my-apartments/');
  const platform = path === '/platform' || path.startsWith('/platform/');
  const business = !!scopeId;
  const entry = window.history.state as {
    key?: string;
    apartmentId?: string;
    epoch?: string;
  } | null;
  const currentEntry = (entry?.key ?? 'default') === location.key;
  const epoch = localStorage.getItem('apartmentEpoch');
  const stale = currentEntry && !!entry?.epoch && entry.epoch !== epoch;
  const [from] = useState(() =>
    token ? undefined : location.pathname + location.search + location.hash,
  );
  const directLink = useMemo(
    () =>
      scopeId
        ? { target: location.pathname + location.search + location.hash }
        : undefined,
    [scopeId, location.pathname, location.search, location.hash],
  );
  if (!token) return <Navigate to="/login" replace state={{ from }} />;
  if (!status.data)
    return (
      <button
        type="button"
        className="p-5 text-primary"
        onClick={() => void status.refetch()}
      >
        重新加载系统状态
      </button>
    );
  if (!scoped)
    return account || platform || business ? (
      <Navigate to="/apartments" replace />
    ) : (
      <Outlet />
    );
  if (account || platform) return <Outlet />;
  if (path === '/apartments' || path === '/dashboard')
    return <Navigate to="/my-apartments" replace />;
  if (path === '/settings/password')
    return <Navigate to="/account/password" replace />;
  if (path === '/settings/import-model')
    return <Navigate to="/platform/model" replace />;
  if (path === '/apartments/add/new')
    return <Navigate to="/my-apartments/new" replace />;
  if (stale || (scopeId && apartment && scopeId !== apartment.apartmentId))
    return <Navigate to="/my-apartments" replace />;
  if (!apartment) {
    if (
      scopeId &&
      currentEntry &&
      scopeId === entry?.apartmentId &&
      epoch &&
      epoch === entry.epoch
    )
      return <ResumeApartment id={scopeId} epoch={epoch} />;
    return <Navigate to="/my-apartments" replace state={directLink} />;
  }
  if (!business)
    return (
      <Navigate
        to={apartmentPath(
          path + location.search + location.hash,
          apartment.apartmentId,
        )}
        replace
      />
    );
  return <Outlet key={apartment.membershipId} />;
}
