import { useMemo, useReducer, useState, useRef, useLayoutEffect } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AppOutline,
  DownOutline,
  UserOutline,
  HistogramOutline,
  BillOutline,
  FileOutline,
} from 'antd-mobile-icons';
import {
  useAuthControllerGetProfile,
  type AuthUserDto,
} from '@rental-hub/api-client';
import ScopePicker, { all, type Selection } from '../auth/ScopePicker';
import OperatingView from '../auth/OperatingView';
import Drawer from './Drawer';
import Notice from './Notice';

/** 只恢复当前标签页同一账号的选择。成员身份与权限仍由服务端重新解析。 */
function restore(key: string) {
  const raw = sessionStorage.getItem(key);
  if (!raw) return all;
  try {
    const value = JSON.parse(raw) as Selection;
    if (
      (value.type === 'GROUP' || value.type === 'APARTMENT') &&
      typeof value.id === 'string' &&
      typeof value.name === 'string'
    )
      return { type: value.type, id: value.id, name: value.name };
  } catch {
    return all;
  }
  return all;
}

/** 导航共用同一经营范围，切换时卸载旧视图并重置滚动位置。 */
export default function ManagementShell({
  onLogout,
}: {
  onLogout: () => void;
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const busy = useIsMutating() > 0;
  const permission =
    pathname === '/bills'
      ? 'bill:view'
      : pathname === '/leases'
        ? 'lease:view'
        : 'room:view';
  const content = useRef<HTMLElement>(null);
  const [panel, setPanel] = useState<'scope' | 'user' | null>(null);
  const [chosen, setSelection] = useState<Selection>();
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  const profile = useAuthControllerGetProfile<
    Pick<AuthUserDto, 'username' | 'id'>,
    Error
  >({
    query: { select: ({ data }) => data || undefined },
  });
  const key = 'operating-selection:' + profile.data?.id;
  const selection = useMemo(() => chosen ?? restore(key), [chosen, key]);
  useLayoutEffect(() => {
    content.current?.scrollTo(0, 0);
  }, [pathname]);
  const close = () => setPanel(null);
  return (
    <div className="shell">
      <nav aria-label="主导航">
        <strong className="brand">
          <AppOutline />
          RentalHub
        </strong>
        <NavLink to="/">
          <HistogramOutline />
          工作台
        </NavLink>
        <NavLink to="/bills">
          <BillOutline />
          账单
        </NavLink>
        <NavLink to="/rooms">
          <AppOutline />
          房源
        </NavLink>
        <NavLink to="/leases">
          <FileOutline />
          租约
        </NavLink>
      </nav>
      <header>
        <h1>
          {{ '/rooms': '房源', '/bills': '账单', '/leases': '租约' }[
            pathname
          ] ?? '工作台'}
        </h1>
        <button
          className="switch"
          disabled={busy || !profile.data}
          aria-haspopup="dialog"
          onClick={() => setPanel('scope')}
        >
          <span>{selection.name}</span>
          <DownOutline />
        </button>
        <button
          aria-label="个人账号"
          disabled={busy}
          onClick={() => setPanel('user')}
        >
          <UserOutline />
        </button>
      </header>
      <main key={version} ref={content}>
        {profile.error ? (
          <Notice error={profile.error} retry={() => void profile.refetch()} />
        ) : profile.isPending ? (
          <Notice message="正在验证账号…" />
        ) : (
          <OperatingView
            key={permission}
            permission={permission}
            selection={selection}
            refresh={refresh}
          />
        )}
      </main>
      {panel === 'scope' && (
        <ScopePicker
          current={selection}
          onClose={close}
          onSelect={(value) => {
            close();
            if (pathname === '/bills')
              void navigate(pathname, { replace: true });
            if (value.type === 'ALL') sessionStorage.removeItem(key);
            else sessionStorage.setItem(key, JSON.stringify(value));
            setSelection(value);
            refresh();
          }}
        />
      )}
      {panel === 'user' && (
        <Drawer title="个人账号" onClose={close}>
          <strong>{profile.data?.username}</strong>
          <button
            className="option"
            onClick={() => {
              sessionStorage.removeItem(key);
              onLogout();
            }}
          >
            退出登录
          </button>
        </Drawer>
      )}
    </div>
  );
}
