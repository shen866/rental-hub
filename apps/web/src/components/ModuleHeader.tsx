import { type ReactNode, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useScrolledPastHeader } from '../hooks/useScrolledPastHeader';
import {
  availablePages,
  moduleLabels,
  type BusinessModule,
} from '../lib/navigation';
import PageTabs from './PageTabs';
import PageHeader from './PageHeader';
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
  const navigate = useNavigate();
  const { user } = useAuth();
  const headerRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const navAboveHeader = useScrolledPastHeader(headerRef, navRef);
  const links = availablePages(module, user);
  const active = links.find(
    ({ path }) =>
      location.pathname === path || location.pathname.startsWith(`${path}/`),
  );

  return (
    <>
      <PageHeader
        ref={headerRef}
        right={right}
        withModuleNav
        title={moduleLabels[module]}
        center={
          active && (
            <span
              className={moduleHeaderStyles.moduleHeaderCurrent}
              data-visible={navAboveHeader}
              aria-hidden={!navAboveHeader}
            >
              {active.label}
            </span>
          )
        }
      />
      <PageTabs
        ref={navRef}
        navigation
        label={`${moduleLabels[module]}业务导航`}
        items={links.map(({ path, label }) => ({ key: path, title: label }))}
        activeKey={active?.path}
        onChange={(path) => void navigate(path)}
      />
    </>
  );
}
