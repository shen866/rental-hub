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
  getApartmentAdminControllerAuthorizationQueryKey,
  useApartmentAdminControllerAuthorization,
  bindAccount,
  bindBusiness,
  type ApartmentSessionDto,
  useAccountAccessControllerEnter,
  useAuthControllerGetProfile,
  type AuthUserDto,
} from '@rental-hub/api-client';

export type SessionUser = AuthUserDto & {
  role?: { name: string; permissions: string[] };
};

interface AuthContextValue {
  token: string | null;
  user: SessionUser | null;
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
    if (path === '/my-apartments')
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

const authorizationIntervalMs = 30_000;

/** 权限取决于当前成员。变更后销毁整页，避免旧抽屉、文件和查询结果在新岗位下复用。 */
function useApartmentAuthorization(apartment?: ApartmentSessionDto) {
  const { data, refetch } = useApartmentAdminControllerAuthorization({
    query: {
      queryKey: [
        ...getApartmentAdminControllerAuthorizationQueryKey(),
        apartment?.membershipId,
        apartment && localStorage.getItem('apartmentEpoch'),
      ],
      enabled: !!apartment,
      gcTime: 0,
      retry: false,
      refetchInterval: authorizationIntervalMs,
      refetchOnWindowFocus: 'always',
      refetchOnReconnect: 'always',
    },
    request: { cache: 'no-store' },
  });
  useEffect(() => {
    if (!apartment) return;
    function expired() {
      window.location.replace(import.meta.env.BASE_URL + 'my-apartments');
    }
    function verify() {
      void refetch({ cancelRefetch: false });
    }
    const current = data?.data;
    if (
      current &&
      (current.membershipId !== apartment.membershipId ||
        current.roleId !== apartment.roleId ||
        current.role !== apartment.role ||
        current.isOwner !== apartment.isOwner ||
        current.permissions.length !== apartment.permissions.length ||
        current.permissions.some(
          (permission) => !apartment.permissions.includes(permission),
        ))
    ) {
      expired();
      return;
    }
    window.addEventListener('focus', verify);
    window.addEventListener('apartment-forbidden', verify);
    window.addEventListener('apartment-expired', expired);
    return () => {
      window.removeEventListener('focus', verify);
      window.removeEventListener('apartment-forbidden', verify);
      window.removeEventListener('apartment-expired', expired);
    };
  }, [apartment, data, refetch]);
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
  useApartmentAuthorization(apartment);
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
    localStorage.removeItem('apartmentEpoch');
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
    if (refreshed && (!current || refreshed.id === current.id)) {
      const nextUser = refreshed;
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
              role: {
                name: apartment.role,
                permissions: apartment.permissions,
              },
            }
          : user
            ? { ...user, role: undefined }
            : null,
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
  const location = useLocation();
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const { scopeId } = useParams();
  const account =
    path === '/' ||
    path === '/account' ||
    path === '/account/password' ||
    path === '/account/phone' ||
    path === '/my-apartments' ||
    path.startsWith('/my-apartments/');
  const platform = path === '/platform' || path.startsWith('/platform/');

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
  if (account || platform) return <Outlet />;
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
  return <Outlet key={apartment.membershipId} />;
}
