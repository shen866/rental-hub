import { TabBar } from 'antd-mobile';
import {
  AppOutline,
  BillOutline,
  FileOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { PageHeaderProvider } from './AppHeader';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

const tabs = [
  { key: '/', title: '工作台', icon: <AppOutline /> },
  { key: '/apartments', title: '房源', icon: <UnorderedListOutline /> },
  { key: '/bills', title: '账单', icon: <BillOutline /> },
  { key: '/leases', title: '合同', icon: <FileOutline /> },
];

/** 主应用框架：统一 Header、业务内容和四个业务 Tab。 */
export default function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const visibleTabs = tabs.filter((tab) => {
    if (tab.key === '/') return true;
    if (tab.key === '/apartments')
      return (
        hasPermission(user, 'apartment:view') ||
        hasPermission(user, 'apartment:manage')
      );
    if (tab.key === '/bills')
      return (
        hasPermission(user, 'bill:view') || hasPermission(user, 'bill:manage')
      );
    return (
      hasPermission(user, 'lease:view') ||
      (hasPermission(user, 'lease:manage') && hasPermission(user, 'room:view'))
    );
  });
  const activeTab = visibleTabs.find((tab) => location.pathname === tab.key);
  const activeKey = activeTab?.key ?? '/';

  return (
    <PageHeaderProvider>
      <div className="app-shell">
        <main className={`app-content${activeTab ? ' with-bottom-nav' : ''}`}>
          <Outlet />
        </main>
        {activeTab && visibleTabs.length > 1 && (
          <nav className="bottom-nav" aria-label="主导航">
            <TabBar
              className="bottom-nav-tabs"
              activeKey={activeKey}
              onChange={(key) => void navigate(key)}
            >
              {visibleTabs.map((tab) => (
                <TabBar.Item
                  key={tab.key}
                  className="bottom-nav-item"
                  icon={(active) => (
                    <span
                      className={`bottom-nav-icon${active ? ' is-active' : ''}`}
                    >
                      {tab.icon}
                    </span>
                  )}
                  title={(active) => (
                    <span
                      className={`bottom-nav-title${active ? ' is-active' : ''}`}
                    >
                      {tab.title}
                    </span>
                  )}
                />
              ))}
            </TabBar>
          </nav>
        )}
      </div>
    </PageHeaderProvider>
  );
}
