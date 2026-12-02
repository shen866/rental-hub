import { type ReactNode, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useScrolledPastHeader } from '../hooks/useScrolledPastHeader';
import {
  availablePages,
  moduleLabels,
  type BusinessModule,
} from '../lib/navigation';
import headerStyles from '../styles/page-header.module.css';
import moduleHeaderStyles from './ModuleHeader.module.css';

/** 业务页签随内容滚动，离开标题栏下方后在标题栏显示当前页签。 */
export default function ModuleHeader({
  module,
  right,
}: {
  module: BusinessModule;
  right?: ReactNode;
}) {
  const location = useLocation();
  const { user } = useAuth();
  const headerRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const showTabs = module !== 'property';
  const navAboveHeader = useScrolledPastHeader(headerRef, navRef, showTabs);
  const links = availablePages(module, user);
  const active = links.find(
    ({ path }) =>
      location.pathname === path || location.pathname.startsWith(`${path}/`),
  );

  return (
    <>
      <header
        ref={headerRef}
        className={`${headerStyles.pageHeader} ${moduleHeaderStyles.withModuleNav}`}
      >
        <div className={moduleHeaderStyles.pageHeaderHeading}>
          <h1>{moduleLabels[module]}</h1>
          {showTabs && active && (
            <span
              className={moduleHeaderStyles.moduleHeaderCurrent}
              data-visible={navAboveHeader}
              aria-hidden={!navAboveHeader}
            >
              {active.label}
            </span>
          )}
          {right}
        </div>
      </header>
      {showTabs && (
        <nav
          ref={navRef}
          aria-label={`${moduleLabels[module]}业务导航`}
          className={moduleHeaderStyles.tabs}
        >
          {links.map(({ path, label }) => (
            <NavLink
              className={moduleHeaderStyles.tab}
              key={path}
              to={path}
              title={label}
            >
              {label}
            </NavLink>
          ))}
        </nav>
      )}
    </>
  );
}
