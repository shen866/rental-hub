import { Dialog } from 'antd-mobile';
import { AppOutline, LeftOutline } from 'antd-mobile-icons';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import useApartmentSwitch from '../../auth/useApartmentSwitch';
import usePageBack from '../../hooks/usePageBack';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { apartmentPath, BusinessLink } from '../../lib/businessRoutes';
import ApartmentNavigator from '../../pages/settings/ApartmentNavigator';
import useApartmentMenu, {
  useApartmentPages,
} from '../../pages/settings/useApartmentMenu';
import { PageIdentity } from '../PageIdentity';
import styles from './ManagementShell.module.css';

/** 公寓内只显示本寓入口。授权汇总、账号和公寓选择留在外层。 */
export default function ManagementShell() {
  const location = useLocation();
  const { user, apartment } = useAuth();
  const { busy, switchApartment } = useApartmentSwitch();
  const desktop = useDesktopLayout();
  const back = usePageBack();

  const groups = useApartmentMenu(!desktop);
  const pages = useApartmentPages('navigation');
  const property = apartment;
  const dashboard = '/dashboard';
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  if (!apartment) return null;
  const resolve = (path: string) => apartmentPath(path, apartment.apartmentId);
  const isDashboard = pathname === resolve(dashboard);

  const currentPath = pathname + location.search;
  const tabs = [
    { key: dashboard, title: '工作台', icon: <AppOutline /> },
    ...pages.map(({ path, title, icon: Icon }) => ({
      key: path,
      title,
      icon: <Icon />,
    })),
  ];
  const selected = [
    ...tabs.map((item) => item.key),
    ...groups.flatMap((group) => group.items.map((item) => item.path)),
  ]
    .filter(
      (path) =>
        currentPath === resolve(path) ||
        pathname === resolve(path) ||
        pathname.startsWith(resolve(path) + '/'),
    )
    .sort((a, b) => resolve(b).length - resolve(a).length)[0];
  function returnHome() {
    void switchApartment();
  }
  function goBack() {
    if (isDashboard) returnHome();
    else back(dashboard);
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
      {desktop && (
        <nav className={styles.navigation} aria-label="主导航">
          {desktop && (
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
                {property?.name ?? '公寓'}
              </span>
              <span className="mt-1 line-clamp-2 text-ui-meta text-muted font-normal">
                {[property?.address, user?.role?.name]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
          )}
          {tabs.map(({ key, title, icon }) => (
            <BusinessLink
              className={styles.navLink}
              key={key}
              to={key}
              onClick={(event) => {
                if (pathname === resolve(key)) event.preventDefault();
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
                      if (currentPath === resolve(item.path))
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
        className={[styles.content, styles.contained].filter(Boolean).join(' ')}
      >
        <PageIdentity.Provider
          value={{
            label: isDashboard ? undefined : identity,
            inspect: property ? inspect : undefined,
            back: (
              <button
                type="button"
                className={styles.back}
                disabled={isDashboard && busy}
                onClick={goBack}
                aria-label="返回"
              >
                <LeftOutline aria-hidden="true" />
              </button>
            ),
            centered: isDashboard,
            menu: !desktop && (
              <ApartmentNavigator
                pages={tabs}
                groups={groups}
                pathname={currentPath}
              />
            ),
          }}
        >
          <Outlet key={currentPath} />
        </PageIdentity.Provider>
      </main>
    </div>
  );
}
