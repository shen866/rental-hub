import { useState } from 'react';
import { AppstoreOutline } from 'antd-mobile-icons';
import { useParams } from 'react-router-dom';
import ResponsiveOverlay from '../../components/ResponsiveOverlay/ResponsiveOverlay';
import { apartmentPath, BusinessLink } from '../../lib/businessRoutes';
import type useApartmentMenu from './useApartmentMenu';
import styles from './ApartmentNavigator.module.css';

/** 窄屏复用桌面导航的授权结果。当前页只作标记，跳转保留来源历史。 */
export default function ApartmentNavigator({
  groups,
  pathname,
}: {
  groups: ReturnType<typeof useApartmentMenu>;
  pathname: string;
}) {
  const { scopeId } = useParams();
  const [open, setOpen] = useState(false);
  const resolve = (path: string) =>
    scopeId ? apartmentPath(path, scopeId) : path;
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
          {groups.map(({ title, items }) => (
            <section key={title}>
              <h3>{title}</h3>
              <div>
                {items.map(({ path, label, icon: Icon }) => {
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
                      <span aria-hidden="true">
                        <Icon />
                      </span>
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
