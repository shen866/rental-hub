import { Dialog } from 'antd-mobile';
import {
  AppOutline,
  HistogramOutline,
  LeftOutline,
  LocationOutline,
  UserOutline,
} from 'antd-mobile-icons';
import { Outlet, useLocation, useParams } from 'react-router-dom';
import {
  useApartmentsControllerGetById,
  useSetupControllerGetStatus,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import useApartmentSwitch from '../../auth/useApartmentSwitch';
import usePageBack, { useApartmentHome } from '../../hooks/usePageBack';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { apartmentPath, BusinessLink } from '../../lib/businessRoutes';
import { hasPermission } from '../../lib/permissions';
import ApartmentNavigator from '../../pages/settings/ApartmentNavigator';
import useApartmentMenu, {
  useApartmentPages,
} from '../../pages/settings/useApartmentMenu';
import { PageIdentity } from '../PageIdentity';
import styles from './ManagementShell.module.css';

/** 公寓内只显示本寓入口。组织级汇总、账号和公寓选择留在外层。 */
export default function ManagementShell() {
  const { propertyId } = useParams();
  const location = useLocation();
  const { user, apartment } = useAuth();
  const { busy, switchApartment } = useApartmentSwitch();
  const desktop = useDesktopLayout();
  const back = usePageBack();
  const home = useApartmentHome();
  const organizationName =
    useSetupControllerGetStatus().data?.data.organizationName;
  const profile = useApartmentsControllerGetById(propertyId ?? '', {
    query: { enabled: !!propertyId && hasPermission(user, 'apartment:view') },
  });
  const groups = useApartmentMenu(!desktop);
  const pages = useApartmentPages();
  const property = apartment ?? (profile.data?.data || undefined);
  const inside = !!apartment || !!propertyId;
  const root = apartment ? '/my-apartments' : '/apartments';
  const dashboard = propertyId
    ? '/apartments/' + propertyId + '/dashboard'
    : '/dashboard';
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const resolve = (path: string) =>
    apartment ? apartmentPath(path, apartment.apartmentId) : path;
  const isDashboard = pathname === resolve(dashboard);
  const isRoot = pathname === root;
  const tabs = inside
    ? [
        { key: dashboard, title: '工作台', icon: <AppOutline /> },
        ...pages.map(({ path, title, icon: Icon }) => ({
          key: path,
          title,
          icon: <Icon />,
        })),
      ]
    : [
        { key: '/apartments', title: '公寓', icon: <LocationOutline /> },
        { key: '/dashboard', title: '经营总览', icon: <HistogramOutline /> },
        { key: '/more', title: '我的', icon: <UserOutline /> },
      ];
  const selected = [
    ...tabs.map((item) => item.key),
    ...groups.flatMap((group) => group.items.map((item) => item.path)),
  ]
    .filter(
      (path) =>
        pathname === resolve(path) || pathname.startsWith(resolve(path) + '/'),
    )
    .sort((a, b) => resolve(b).length - resolve(a).length)[0];
  const bottom = !inside && tabs.some((tab) => tab.key === pathname);
  const globalList = pathname === '/leases' || pathname === '/bills';
  function returnHome() {
    if (apartment) void switchApartment();
    else home(root);
  }
  function goBack() {
    if (inside && isDashboard) returnHome();
    else back(inside || globalList ? dashboard : root);
  }
  const identity = property && (
    <span className="flex min-w-0 items-center gap-1">
      <span className="truncate">{property.name}</span>
      {property.address && (
        <span className="max-w-[46%] shrink-0 truncate">
          · {property.address}
        </span>
      )}
    </span>
  );
  function inspect() {
    if (!property) return;
    void Dialog.alert({
      title: '当前公寓',
      content: (
        <div className="text-left break-all">
          <strong>{property.name}</strong>
          <p className="mt-2 text-muted">{property.address}</p>
          <p className="mt-3">
            {user?.username} · {user?.role?.name}
          </p>
        </div>
      ),
      confirmText: '知道了',
    });
  }
  return (
    <div className={styles.shell}>
      {(desktop || bottom) && (
        <nav className={styles.navigation} aria-label="主导航">
          {desktop &&
            (inside ? (
              <button
                type="button"
                className={styles.brand + ' text-left'}
                disabled={busy}
                onClick={returnHome}
                aria-label="切换公寓"
              >
                <span className="flex gap-1 items-center text-brand-ink text-ui-secondary">
                  <LeftOutline aria-hidden="true" />
                  我的公寓
                </span>
                <span className="mt-3 line-clamp-2 break-all">
                  {property?.name ?? '公寓工作台'}
                </span>
                <span className="mt-1 line-clamp-2 text-ui-meta text-muted font-normal">
                  {[property?.address, user?.role?.name]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
            ) : (
              <div className={styles.brand}>
                {organizationName || 'Rental Hub'}
              </div>
            ))}
          {tabs.map(({ key, title, icon }) => (
            <BusinessLink
              className={styles.navLink}
              key={key}
              to={key}
              onClick={(event) => {
                if (pathname === resolve(key)) event.preventDefault();
                else if (
                  key === root &&
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.shiftKey
                ) {
                  event.preventDefault();
                  returnHome();
                }
              }}
              aria-current={selected === key ? 'location' : undefined}
            >
              <span className={styles.navIcon} aria-hidden="true">
                {icon}
              </span>
              {title}
            </BusinessLink>
          ))}
          {desktop &&
            groups.map(({ title, items }) => (
              <section key={title}>
                <h2 className="mx-3 mt-4 mb-1 text-ui-meta text-muted font-medium">
                  {title}
                </h2>
                {items.map((item) => (
                  <BusinessLink
                    key={item.path}
                    to={item.path}
                    className={styles.navLink}
                    onClick={(event) => {
                      if (pathname === resolve(item.path))
                        event.preventDefault();
                    }}
                    aria-current={
                      selected === item.path ? 'location' : undefined
                    }
                  >
                    <span className={styles.navIcon} aria-hidden="true">
                      <item.icon />
                    </span>
                    {item.label}
                  </BusinessLink>
                ))}
              </section>
            ))}
        </nav>
      )}
      <main
        className={[
          styles.content,
          styles.contained,
          bottom && styles.withBottomNav,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <PageIdentity.Provider
          value={
            isRoot
              ? undefined
              : {
                  label: isDashboard ? undefined : identity,
                  inspect: property ? inspect : undefined,
                  back: (
                    <button
                      type="button"
                      className={styles.back}
                      disabled={inside && isDashboard && busy}
                      onClick={goBack}
                      aria-label="返回"
                    >
                      <LeftOutline aria-hidden="true" />
                    </button>
                  ),
                  home: inside && !isDashboard && !desktop && (
                    <BusinessLink className={styles.tool} to={dashboard}>
                      <AppOutline aria-hidden="true" />
                      工作台
                    </BusinessLink>
                  ),
                  menu: inside && !desktop && (
                    <ApartmentNavigator
                      pages={tabs}
                      groups={groups}
                      pathname={pathname}
                    />
                  ),
                }
          }
        >
          <Outlet key={pathname} />
        </PageIdentity.Provider>
      </main>
    </div>
  );
}
