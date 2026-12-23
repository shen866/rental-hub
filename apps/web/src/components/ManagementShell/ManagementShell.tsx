import { Dialog } from 'antd-mobile';
import { LeftOutline } from 'antd-mobile-icons';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import useApartmentSwitch from '../../auth/useApartmentSwitch';
import usePageBack from '../../hooks/usePageBack';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { apartmentPath, BusinessLink } from '../../lib/businessRoutes';
import { operationGroups } from '../../pages/operationGroups';
import ApartmentNavigator from '../../pages/settings/ApartmentNavigator';
import useApartmentMenu from '../../pages/settings/useApartmentMenu';
import { PageIdentity } from '../PageIdentity';
import MobileRouteOutlet from '../MobileRouteOutlet/MobileRouteOutlet';
import styles from './ManagementShell.module.css';

/** 公寓内只显示本寓入口。授权汇总、账号和公寓选择留在外层。 */
export default function ManagementShell() {
  const location = useLocation();
  const { user, apartment } = useAuth();
  const { busy, switchApartment } = useApartmentSwitch();
  const desktop = useDesktopLayout();
  const back = usePageBack();

  const property = apartment;
  const dashboard = '/dashboard';
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const groups = useApartmentMenu(!desktop, pathname);
  if (!apartment) return null;
  const resolve = (path: string) => apartmentPath(path, apartment.apartmentId);
  const isDashboard = pathname === resolve(dashboard);

  const currentPath = pathname + location.search;
  const primary = groups[0]?.items ?? [];
  const currentGroup = operationGroups.find((group) =>
    group.sections.some((section) => pathname === resolve(section.path)),
  );
  const showBottomNav =
    !desktop && (isDashboard || !!currentGroup) && primary.length > 1;
  const selected =
    primary.find((item) => item.label === currentGroup?.title)?.path ??
    groups
      .flatMap((group) => group.items.map((item) => item.path))
      .filter(
        (path) =>
          currentPath === resolve(path) ||
          pathname === resolve(path) ||
          pathname.startsWith(resolve(path) + '/'),
      )
      .sort((a, b) => resolve(b).length - resolve(a).length)[0];
  /** 主导航和底栏共用当前分组标记，同一地址不重复入栈。 */
  function renderLink({ path, label, icon: Icon }: (typeof primary)[number]) {
    return (
      <BusinessLink
        key={path}
        to={path}
        className={styles.navLink}
        aria-current={selected === path ? 'location' : undefined}
        onClick={(event) => {
          if (currentPath === resolve(path)) event.preventDefault();
        }}
      >
        <span className={styles.navIcon} aria-hidden="true">
          <Icon />
        </span>
        {label}
      </BusinessLink>
    );
  }
  function returnHome() {
    void switchApartment();
  }
  function goBack() {
    if (isDashboard) returnHome();
    else back(dashboard);
  }
  const identity = property && (
    <span className="flex min-w-0 items-center justify-center gap-1">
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
      {showBottomNav && (
        <nav className={styles.navigation} aria-label="底部导航">
          {primary.map(renderLink)}
        </nav>
      )}
      {desktop && (
        <nav className={styles.navigation} aria-label="主导航">
          <button
            type="button"
            className={styles.brand + ' text-left'}
            disabled={busy}
            onClick={returnHome}
            aria-label="切换公寓"
          >
            <span className="flex gap-1 items-center text-brand-ink text-ui-secondary">
              <LeftOutline aria-hidden="true" />
              运营面板
            </span>
            <span className="mt-3 line-clamp-2 break-all">
              {property?.name ?? '公寓'}
            </span>
            <span className="mt-1 line-clamp-2 text-ui-meta text-muted font-normal">
              {[property?.address, user?.role?.name]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </button>
          {groups.map(({ title, items }, index) => (
            <section key={title} className={index ? 'mt-6' : undefined}>
              <h2 className="mx-3 mb-0.5 text-ui-meta text-muted font-medium">
                {title}
              </h2>
              {items.map(renderLink)}
            </section>
          ))}
        </nav>
      )}
      <main
        className={[
          styles.content,
          styles.contained,
          showBottomNav && styles.withBottomNav,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <PageIdentity.Provider
          value={{
            label: isDashboard ? undefined : identity,
            inspect: property ? inspect : undefined,
            back: (
              <button
                type="button"
                className="page-header-back"
                disabled={isDashboard && busy}
                onClick={goBack}
                aria-label="返回"
              >
                <LeftOutline aria-hidden="true" />
              </button>
            ),
            menu: !desktop && (
              <ApartmentNavigator groups={groups} pathname={currentPath} />
            ),
          }}
        >
          <MobileRouteOutlet
            key={apartment.membershipId}
            primaryPaths={[
              '/dashboard',
              ...operationGroups.flatMap((group) =>
                group.sections.map((section) => section.path),
              ),
              '/master-leases',
            ].map(resolve)}
          />
        </PageIdentity.Provider>
      </main>
    </div>
  );
}
