import { PortfolioSwitch } from './business/Cards';
import { operations } from '../pages/operations/routes';
import AccountAccess from '../auth/AccountAccess';
import { Entry, type Panel } from '../auth/entry';
import { Icon, logo } from './Icon';
import Directory from './Directory';
import { useMemo, useReducer, useState, useRef, useLayoutEffect } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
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
  const { pathname, search } = useLocation();
  const apartmentFilter =
    pathname === '/bills' || pathname === '/leases'
      ? new URLSearchParams(search).get('apt')
      : null;
  const navigate = useNavigate();
  const busy = useIsMutating() > 0;
  const operation = operations.find(([path]) => path === pathname);
  const permission =
    operation?.[2] ??
    (pathname === '/apartments'
      ? 'apartment:view'
      : pathname === '/team'
        ? 'user:manage'
        : pathname === '/bills'
          ? 'bill:view'
          : pathname === '/leases'
            ? 'lease:view'
            : 'room:view');
  const content = useRef<HTMLElement>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [chosen, setSelection] = useState<Selection>();
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  const profile = useAuthControllerGetProfile<
    Pick<AuthUserDto, 'username' | 'id' | 'smsRegistered'>,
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
    <div id="app">
      <nav aria-label="主导航" aria-hidden={panel !== null}>
        <b className="brand">{logo}RentalHub</b>
        {(
          [
            ['/', '工作台', 'App'],
            ['/bills', '账单', 'Bill'],
            ['/recruit', '招租', 'Recruit'],
            ['/rooms', '房源', 'Home'],
            ['/leases', '租约', 'File'],
          ] as const
        ).map(([path, label, icon]) => (
          <NavLink to={path} key={path}>
            <Icon name={icon} size={23} />
            {label}
          </NavLink>
        ))}
      </nav>
      <Entry.Provider value={setPanel}>
        <main ref={content} aria-hidden={panel !== null}>
          <div id="content">
            <header>
              <h1>
                {{
                  '/all': '全部功能',
                  '/apartments': '公寓档案',
                  '/team': '成员与岗位',
                  ...Object.fromEntries(
                    operations.map(([path, title]) => [path, title]),
                  ),
                  '/rooms': '房源',
                  '/bills': '账单',
                  '/recruit': '招租',
                  '/leases': '租约',
                }[pathname] ?? '工作台'}
              </h1>
              <div className="grow" />
              <PortfolioSwitch
                name={selection.name}
                disabled={busy || !profile.data}
                onClick={() => setPanel('scope')}
              />
              <NavLink
                className="headIcon"
                aria-label="全部"
                title="全部功能"
                aria-haspopup="dialog"
                to="/all"
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    setPanel('directory');
                  }
                }}
              >
                <Icon name="Tiles" />
              </NavLink>
              <button
                className="headIcon"
                aria-label="个人账号"
                disabled={busy}
                onClick={() => setPanel('user')}
              >
                <Icon name="UserCircle" size={26} />
              </button>
            </header>

            {profile.error ? (
              <Notice
                error={profile.error}
                retry={() => void profile.refetch()}
              />
            ) : profile.isPending ? (
              <Notice message="正在验证账号…" />
            ) : (
              <OperatingView
                key={
                  version +
                  permission +
                  (apartmentFilter ?? '') +
                  (pathname === '/recruit' ? search : '')
                }
                apartmentFilter={apartmentFilter}
                permission={permission}
                selection={selection}
                refresh={refresh}
                rename={(id, name) => {
                  if (selection.type === 'APARTMENT' && selection.id === id) {
                    const next = { ...selection, name };
                    sessionStorage.setItem(key, JSON.stringify(next));
                    setSelection(next);
                  }
                  refresh();
                }}
              />
            )}
          </div>
        </main>
        {panel === 'directory' && (
          <Drawer title="全部功能" onClose={close}>
            <Directory onNavigate={close} />
          </Drawer>
        )}
      </Entry.Provider>
      {(panel === 'password' || panel === 'bind') && (
        <AccountAccess
          mode={panel}
          bound={!!profile.data?.smsRegistered}
          onClose={() => setPanel('user')}
          onDone={() => onLogout()}
        />
      )}
      {(panel === 'scope' ||
        panel === 'create' ||
        panel === 'join' ||
        panel === 'groups') && (
        <ScopePicker
          initial={panel === 'scope' ? undefined : panel}
          current={selection}
          onTeam={() => {
            close();
            void navigate('/team');
          }}
          onClose={close}
          onSelect={(value) => {
            close();
            if (
              operation ||
              pathname === '/bills' ||
              pathname === '/leases' ||
              pathname === '/rooms' ||
              pathname === '/recruit'
            )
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
          <button className="option" onClick={() => setPanel('password')}>
            修改密码
          </button>
          <button className="option" onClick={() => setPanel('bind')}>
            绑定或更换手机
          </button>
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
