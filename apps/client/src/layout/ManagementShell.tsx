import { clsx } from 'clsx';
import {
  useAuthControllerGetProfile,
  type AuthUserDto,
} from '@rental-hub/api-client';
import { useIsMutating } from '@tanstack/react-query';
import { useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import AccountAccess from '../auth/AccountAccess';
import { Entry, type Panel } from '../auth/entry';
import OperatingView from '../auth/OperatingView';
import ScopePicker, { all, type Selection } from '../auth/ScopePicker';
import { Notice } from '../components/business';
import {
  drawerBodyPadding,
  headerIconClasses,
  mainContentClasses,
  mainFrameClasses,
} from '../components/ui/styles';
import { Button, Drawer, Icon } from '../components/ui';
import { operations } from '../pages/operations/routes';
import Directory from './Directory';
import { PageHeader } from './PageHeader';
import { PortfolioSwitch } from './PortfolioSwitch';
import { TabBar } from './TabBar';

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
  const location = useLocation();
  const { pathname, search } = location;
  const state = location.state as { fromBills?: boolean } | null;
  const personal = pathname === '/profile' || pathname.startsWith('/profile/');
  const flows =
    pathname === '/bills' &&
    new URLSearchParams(search).get('view') === 'flows';
  const apartmentFilter =
    pathname === '/bills' || pathname === '/leases'
      ? new URLSearchParams(search).get('apt')
      : null;
  const navigate = useNavigate();
  const busy = useIsMutating() > 0;
  const operation = operations.find(([path]) => path === pathname);
  const permission =
    pathname === '/imports'
      ? 'import:manage'
      : (operation?.[2] ??
        (pathname === '/apartments'
          ? 'apartment:view'
          : pathname === '/team'
            ? 'user:manage'
            : pathname === '/bills'
              ? 'bill:view'
              : pathname === '/leases'
                ? 'lease:view'
                : 'room:view'));
  const content = useRef<HTMLElement>(null);
  const [panel, setPanel] = useState<Panel | null>(
    () =>
      (['create', 'join', 'bind', 'password'] as const).find(
        (k) => pathname === '/profile/' + k,
      ) ?? null,
  );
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
  }, [pathname, flows]);
  function selectScope(value: Selection) {
    if (value.type === 'ALL') sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
    setSelection(value);
    refresh();
  }
  const close = () => {
    setPanel(null);
    if (personal && pathname === '/profile/' + panel)
      void navigate('/profile', { replace: true });
  };
  return (
    <div id="app">
      <TabBar>
        <b
          className={clsx(
            'tw:flex tw:items-center tw:gap-2.5',
            'tw:text-heading tw:tracking-brand',
            'tw:pt-0 tw:px-2.5 tw:pb-9',
            'tw:max-wide:text-section-title',
            'tw:max-desktop:hidden',
          )}
        >
          {logo}RentalHub
        </b>
        {(
          [
            ['/', '工作台', 'App'],
            ['/bills', '账单', 'Bill'],
            ['/recruit', '招租', 'Recruit'],
            ['/rooms', '房源', 'Home'],
            ['/leases', '租约', 'File'],
          ] as const
        ).map(([path, label, icon]) => (
          <NavLink
            className={clsx(
              'tw:justify-start tw:gap-3.75',
              'tw:text-control-size tw:text-secondary tw:font-normal',
              'tw:py-0 tw:px-lg tw:min-h-12.5 tw:min-w-0',
              'tw:aria-[current=page]:text-accent tw:aria-[current=page]:bg-selected',
              'tw:aria-[current=page]:font-semibold',
              'tw:max-desktop:flex-1 tw:max-desktop:flex-col tw:max-desktop:justify-center',
              'tw:max-desktop:text-micro tw:max-desktop:gap-0.75 tw:max-desktop:min-h-12.75',
              'tw:max-desktop:p-0 tw:max-desktop:aria-[current=page]:[background:none]',
              'tw:hover:opacity-100 tw:hover:[filter:brightness(0.89)] tw:hover:bg-selected',
              'tw:rounded-button',
            )}
            to={path}
            key={path}
          >
            <Icon name={icon} size={23} />
            {label}
          </NavLink>
        ))}
      </TabBar>
      <Entry.Provider value={setPanel}>
        <main data-page-scroll className={mainFrameClasses} ref={content}>
          <div id="content" className={mainContentClasses}>
            <PageHeader
              onBack={
                personal || pathname === '/imports'
                  ? () => void navigate('/')
                  : flows
                    ? () => {
                        if (state?.fromBills) void navigate(-1);
                        else void navigate('/bills', { replace: true });
                      }
                    : undefined
              }
              title={
                personal
                  ? '个人与系统'
                  : ({
                      '/imports': '数据迁移',
                      '/all': '全部功能',
                      '/apartments': '公寓档案',
                      '/team': '成员与岗位',
                      ...Object.fromEntries(
                        operations.map(([path, title]) => [path, title]),
                      ),
                      '/rooms': '房源',
                      '/bills': flows ? '收支流水' : '账单',
                      '/recruit': '招租',
                      '/leases': '租约',
                    }[pathname] ?? '工作台')
              }
            >
              {!personal && (
                <PortfolioSwitch
                  name={selection.name}
                  disabled={busy || !profile.data}
                  onClick={() => setPanel('scope')}
                />
              )}
              <NavLink
                className={headerIconClasses}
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
              <Button
                appearance="plain"
                className={headerIconClasses}
                aria-label="个人与系统"
                title="个人与系统"
                disabled={busy}
                onClick={() => void navigate('/profile')}
              >
                <Icon name="UserCircle" size={26} />
              </Button>
            </PageHeader>

            {profile.error ? (
              <Notice
                error={profile.error}
                busy={profile.isFetching}
                retry={() => void profile.refetch()}
              />
            ) : profile.isPending ? (
              <Notice message="正在验证账号…" />
            ) : personal ? (
              <Outlet context={selectScope} />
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
          <Drawer
            grouped
            title="全部功能"
            onClose={close}
            bodyClassName="tw:p-0"
          >
            <div className={drawerBodyPadding}>
              <Directory onNavigate={close} />
            </div>
          </Drawer>
        )}
      </Entry.Provider>
      {(panel === 'password' || panel === 'bind') && (
        <AccountAccess
          mode={panel}
          bound={!!profile.data?.smsRegistered}
          onClose={close}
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
          onSelect={(value, initialize) => {
            close();
            if (initialize)
              void navigate('/rooms?view=initialize&apt=' + value.id);
            else if (
              pathname === '/imports' ||
              operation ||
              pathname === '/bills' ||
              pathname === '/leases' ||
              pathname === '/rooms' ||
              pathname === '/recruit'
            )
              void navigate(pathname, { replace: true });
            selectScope(value);
          }}
        />
      )}
    </div>
  );
}

const logo = (
  <svg
    className="tw:w-9 tw:max-wide:w-7.5"
    width="36"
    height="36"
    viewBox="0 0 36 36"
  >
    <rect width="36" height="36" rx="11" fill="var(--brand)" />
    <path
      d="M8 26V13l10-6 10 6v13h-6V16l-4-2.4-4 2.4v10z"
      className="tw:fill-inverse"
    />
    <path d="M16 26v-7h4v7" className="tw:fill-logo-door" />
  </svg>
);
