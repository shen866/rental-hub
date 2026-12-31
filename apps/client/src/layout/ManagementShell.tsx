import { clsx } from 'clsx';
import {
  useAccountAccessControllerSelf,
  useAuthControllerGetProfile,
  type AuthUserDto,
} from '@rental-hub/api-client';
import { useIsMutating } from '@tanstack/react-query';
import { useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  NavLink,
  Outlet,
  useLocation,
  useMatch,
  useNavigate,
} from 'react-router-dom';
import { SystemSwitch } from '@rental-hub/frontend/SystemSwitch';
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
} from '@rental-hub/ui/styles';
import { Button, Drawer, Icon, LoadingState } from '@rental-hub/ui';
import { operations } from '../pages/operations/routes';
import ManagementApartmentPicker from './ManagementApartmentPicker';
import Directory, {
  type DirectoryPosition,
  type DirectoryNavigation,
} from './Directory';
import { viewTitles } from './directoryItems';
import { PageHeader } from './PageHeader';
import { PortfolioSwitch } from './PortfolioSwitch';
import { TabBar } from './TabBar';

const primaryPages = [
  ['/', '工作台', 'App'],
  ['/bills', '账单', 'Bill'],
  ['/recruit', '招租', 'Recruit'],
  ['/rooms', '房源', 'Home'],
  ['/leases', '租约', 'File'],
] as const;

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
/** 导航共用同一公寓组合，切换时卸载旧视图并重置滚动位置。 */
export default function ManagementShell({
  onLogout,
}: {
  onLogout: () => void;
}) {
  const location = useLocation();
  const { pathname, search } = location;
  const params = new URLSearchParams(search);
  const view = params.get('view');
  const homeTitle = primaryPages.find(([path]) => path === pathname)?.[1];
  // 从全量公寓档案办理单栋业务，沿用目标公寓的授权，保留原组合供返回后使用。
  const detailApartmentId =
    params.get('from') === 'apartment' &&
    ['/rooms', '/imports', '/contracts', '/fees'].includes(pathname)
      ? params.get('apt')
      : null;
  const primary =
    !detailApartmentId &&
    !!homeTitle &&
    (!view ||
      (pathname === '/rooms' && ['calendar', 'list'].includes(view)) ||
      (pathname === '/bills' && ['ALL', 'COLLECTIBLE'].includes(view)) ||
      (pathname === '/leases' && view === 'OCCUPIED'));
  const viewTitle =
    !primary && view && viewTitles.get(pathname + '?view=' + view);
  const managingGroups = useMatch('/apartment-groups');
  const managingApartments = useMatch('/apartments');
  const teamApartmentId = useMatch('/apartments/:apartmentId/team')?.params
    .apartmentId;
  const personal = pathname === '/profile' || pathname.startsWith('/profile/');

  const apartmentFilter =
    teamApartmentId ??
    detailApartmentId ??
    (pathname === '/bills' || pathname === '/leases'
      ? params.get('apt')
      : null);
  const navigate = useNavigate();
  const busy = useIsMutating() > 0;
  const operation = operations.find(([path]) => path === pathname);
  const reading = pathname === '/all' && view === 'read';
  const permission = reading
    ? 'bill:view'
    : pathname === '/imports'
      ? 'import:manage'
      : (operation?.[2] ??
        (managingApartments
          ? 'apartment:view'
          : teamApartmentId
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
  const [origin, setOrigin] = useState<{
    key: string;
    position: DirectoryPosition;
  }>();
  const position = origin?.key === location.key ? origin.position : undefined;
  const profile = useAuthControllerGetProfile<
    Pick<AuthUserDto, 'username' | 'id' | 'smsRegistered'>,
    Error
  >({
    query: { select: ({ data }) => data || undefined },
  });
  const access = useAccountAccessControllerSelf({
    query: { enabled: primary && !!profile.data },
    request: { cache: 'no-store' },
  });
  const directory: DirectoryNavigation = {
    position,
    leave(snapshot) {
      setOrigin(
        snapshot ? { key: location.key, position: snapshot } : undefined,
      );
      setPanel(null);
    },
  };
  useLayoutEffect(() => {
    if (primary && position) setPanel('directory');
  }, [primary, position]);
  const [chosen, setSelection] = useState<Selection>();
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  const key = 'operating-selection:' + profile.data?.id;
  const selection = useMemo(() => chosen ?? restore(key), [chosen, key]);
  useLayoutEffect(() => {
    content.current?.scrollTo(0, 0);
  }, [pathname, primary]);
  function selectScope(value: Selection) {
    if (value.type === 'ALL') sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
    setSelection(value);
    refresh();
  }
  const close = () => {
    if (panel === 'directory') setOrigin(undefined);
    setPanel(null);
    if (personal && pathname === '/profile/' + panel)
      void navigate('/profile', { replace: true });
  };
  const accountStatus = profile.error ? (
    <Notice
      error={profile.error}
      busy={profile.isFetching}
      retry={() => void profile.refetch()}
    />
  ) : profile.isPending ? (
    <LoadingState>正在验证账号…</LoadingState>
  ) : null;
  const operatingView = (
    <OperatingView
      key={
        version +
        permission +
        (apartmentFilter ?? '') +
        (pathname === '/recruit' ? search : '')
      }
      apartmentFilter={apartmentFilter}
      permission={permission}
      selection={
        managingApartments ||
        teamApartmentId ||
        pathname === '/fees' ||
        detailApartmentId
          ? all
          : selection
      }
      refresh={refresh}
      removed={(id) => {
        if (selection.type === 'APARTMENT' && selection.id === id)
          selectScope(all);
        else refresh();
      }}
      rename={(id, name) => {
        if (selection.type === 'APARTMENT' && selection.id === id) {
          const next = { ...selection, name };
          sessionStorage.setItem(key, JSON.stringify(next));
          setSelection(next);
        }
        refresh();
      }}
    />
  );
  const legacyScope =
    pathname === '/profile/roles' || pathname === '/profile/apartments';
  const scopePicker = (legacyScope ||
    (primary && panel === 'scope') ||
    panel === 'create' ||
    panel === 'join') && (
    <ScopePicker
      initial={panel === 'create' || panel === 'join' ? panel : undefined}
      current={selection}
      onClose={
        legacyScope ? () => void navigate('/', { replace: true }) : close
      }
      onSelect={(value, initialize) => {
        close();
        if (legacyScope) void navigate('/', { replace: true });
        else if (initialize)
          void navigate('/rooms?view=initialize&apt=' + value.id);
        else if (
          pathname === '/bills' ||
          pathname === '/leases' ||
          pathname === '/rooms' ||
          pathname === '/recruit'
        )
          void navigate(pathname, { replace: true });
        selectScope(value);
      }}
    />
  );
  const title =
    (teamApartmentId && '成员与岗位') ||
    (pathname === '/expenses' && params.get('item') === 'new' && '登记支出') ||
    viewTitle ||
    homeTitle ||
    operation?.[1] ||
    (personal
      ? '个人中心'
      : ({
          '/apartments': params.get('apt') ? '公寓详情' : '公寓管理',
          '/apartment-groups': '公寓组合',
          '/all': '全部功能',
          '/imports': '数据迁移',
          '/assistant': '小栖 AI',
        }[pathname] ?? '全部功能'));
  function selectTeam(id: string) {
    close();
    void navigate('/apartments/' + id + '/team', {
      state: { fromTeamPicker: true },
    });
  }
  function back() {
    if (
      pathname === '/fees' &&
      detailApartmentId &&
      location.key === 'default'
    ) {
      void navigate(
        '/apartments?apt=' + encodeURIComponent(detailApartmentId),
        { replace: true },
      );
      return;
    }
    if (teamApartmentId) {
      const state = location.state as {
        fromApartmentDetail?: boolean;
        fromTeamPicker?: boolean;
      } | null;
      if (state?.fromTeamPicker) {
        void navigate(-1);
        setPanel('team');
        return;
      }
      if (state?.fromApartmentDetail) void navigate(-1);
      else
        void navigate(
          '/apartments?apt=' + encodeURIComponent(teamApartmentId),
          { replace: true },
        );
      return;
    }
    if (managingApartments && params.get('apt')) {
      const state = location.state as { fromApartmentList?: boolean } | null;
      if (state?.fromApartmentList) void navigate(-1);
      else void navigate('/apartments', { replace: true });
      return;
    }
    if (location.key !== 'default') void navigate(-1);
    else void navigate(homeTitle ? pathname : '/', { replace: true });
  }
  return (
    <div id="app">
      {primary && (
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
          {primaryPages.map(([path, label, icon]) => (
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
      )}
      <Entry.Provider value={setPanel}>
        <main
          data-page-scroll
          className={
            primary
              ? mainFrameClasses
              : 'tw:h-dvh tw:overflow-y-auto tw:overscroll-contain tw:px-lg tw:desktop:px-xl tw:pb-[max(var(--lg),env(safe-area-inset-bottom))]'
          }
          ref={content}
        >
          <div id="content" className={mainContentClasses}>
            <PageHeader title={title} onBack={primary ? undefined : back}>
              {primary && (
                <>
                  <PortfolioSwitch
                    name={selection.name}
                    disabled={busy || !profile.data}
                    onClick={() => setPanel('scope')}
                  />
                  {!access.error && !!access.data?.data.grants?.length && (
                    <SystemSwitch
                      current="client"
                      root={import.meta.env.BASE_URL}
                    />
                  )}
                  <NavLink
                    className={headerIconClasses}
                    aria-label="全部"
                    title="全部功能"
                    aria-haspopup="dialog"
                    to="/all"
                    onClick={(e) => {
                      if (
                        !e.ctrlKey &&
                        !e.metaKey &&
                        !e.shiftKey &&
                        !e.altKey
                      ) {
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
                    aria-label="个人中心"
                    title="个人中心"
                    disabled={busy}
                    onClick={() => void navigate('/profile')}
                  >
                    <Icon name="UserCircle" size={26} />
                  </Button>
                </>
              )}
            </PageHeader>

            {accountStatus ??
              (managingGroups ? (
                <Outlet context={{ current: selection, selectScope }} />
              ) : personal ? (
                <Outlet />
              ) : pathname === '/all' && !reading ? (
                <Outlet context={{ directory }} />
              ) : (
                operatingView
              ))}
          </div>
        </main>
        {!accountStatus && !teamApartmentId && panel === 'team' && (
          <ManagementApartmentPicker
            onSelect={selectTeam}
            onClose={close}
            onBack={primary ? () => setPanel('directory') : undefined}
          />
        )}
        {primary && panel === 'directory' && (
          <Drawer
            size="large"
            grouped
            title="全部功能"
            onClose={close}
            bodyClassName="tw:p-0"
          >
            <div className={drawerBodyPadding}>
              <Directory navigation={directory} />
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
      {scopePicker}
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
