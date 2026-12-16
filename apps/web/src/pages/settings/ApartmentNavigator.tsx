import { useState, type ReactNode } from 'react';
import { AppstoreOutline } from 'antd-mobile-icons';
import { useParams } from 'react-router-dom';
import ResponsiveOverlay from '../../components/ResponsiveOverlay/ResponsiveOverlay';
import { apartmentPath, BusinessLink } from '../../lib/businessRoutes';
import useDirectActions from '../dashboard/useDirectActions';
import type useApartmentMenu from './useApartmentMenu';
import styles from './ApartmentNavigator.module.css';

/** 窄屏复用桌面导航的授权结果。当前页只作标记，跳转保留来源历史。 */
export default function ApartmentNavigator({
  pages,
  groups,
  pathname,
}: {
  pages: { key: string; title: string; icon: ReactNode }[];
  groups: ReturnType<typeof useApartmentMenu>;
  pathname: string;
}) {
  const { scopeId, propertyId } = useParams();
  const [open, setOpen] = useState(false);
  const direct = useDirectActions();
  const resolve = (path: string) =>
    scopeId ? apartmentPath(path, scopeId) : path;
  const shortcuts = direct.filter(
    ({ path }) => pathname.split('?')[0] !== resolve(path.split('?')[0]),
  );
  const sections: {
    title: string;
    items: { path: string; label: string; icon: ReactNode }[];
  }[] = [
    {
      title: '常用页面',
      items: pages.map(({ key, title, icon }) => ({
        path: key,
        label: title,
        icon,
      })),
    },
    ...(shortcuts.length &&
    (propertyId || !pathname.split('?')[0].endsWith('/dashboard'))
      ? [
          {
            title: '快捷办理',
            items: shortcuts.map(({ path, title, icon: Icon }) => ({
              path,
              label: title,
              icon: <Icon />,
            })),
          },
        ]
      : []),
    ...groups.map(({ title, items }) => ({
      title,
      items: items.map(({ path, label, icon: Icon }) => ({
        path,
        label,
        icon: <Icon />,
      })),
    })),
  ];
  return (
    <>
      <button
        type="button"
        className="page-header-tool"
        aria-label="全部功能"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <AppstoreOutline aria-hidden="true" />
        菜单
      </button>
      <ResponsiveOverlay
        presentation="drawer"
        label="全部功能"
        visible={open}
        onClose={() => setOpen(false)}
      >
        <nav className={styles.directory} aria-label="公寓功能">
          {sections.map(({ title, items }) => (
            <section key={title}>
              <h3>{title}</h3>
              <div>
                {items.map(({ path, label, icon }) => {
                  const current = pathname === resolve(path);
                  return (
                    <BusinessLink
                      key={path}
                      to={path}
                      aria-current={current ? 'page' : undefined}
                      onClick={(event) => {
                        if (current) event.preventDefault();
                        setOpen(false);
                      }}
                    >
                      <span aria-hidden="true">{icon}</span>
                      {label}
                    </BusinessLink>
                  );
                })}
              </div>
            </section>
          ))}
        </nav>
      </ResponsiveOverlay>
    </>
  );
}
