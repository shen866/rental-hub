import { LeftOutline, SetOutline } from 'antd-mobile-icons';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';

/** 二级页面通过该 Hook 把动态标题与返回目标提供给全局 Header。 */
const PageHeaderContext = createContext<
  (config: { title: string; back?: string }) => void
>(() => {});

export function usePageTitle(title: string, back?: string) {
  const setHeader = useContext(PageHeaderContext);
  useEffect(() => {
    setHeader({ title, back });
    return () => setHeader({ title: '', back: undefined });
  }, [title, back, setHeader]);
}

export function PageHeaderProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<{ title: string; back?: string }>({
    title: '',
  });
  return (
    <PageHeaderContext.Provider value={setConfig}>
      <AppHeader config={config} />
      {children}
    </PageHeaderContext.Provider>
  );
}

const routeTitles: Array<[RegExp, string]> = [
  [/^\/$/, '工作台'],
  [/^\/apartments$/, '房源'],
  [/^\/bills$/, '账单'],
  [/^\/leases$/, '合同'],
  [/^\/settings$/, '设置'],
  [/^\/settings\/team$/, '员工与角色'],
  [/^\/settings\/system$/, '系统设置'],
  [/^\/settings\/password$/, '修改密码'],
];

function routeTitle(pathname: string) {
  return routeTitles.find(([pattern]) => pattern.test(pathname))?.[1] ?? '';
}

const tabPaths = ['/', '/apartments', '/bills', '/leases'];

/** 全站统一顶部栏：四个 Tab 首页左侧是设置入口并展示账号区，其余页面左侧是返回并隐藏账号区。 */
export default function AppHeader({
  config,
}: {
  config: { title: string; back?: string };
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const setupStatus = useSetupControllerGetStatus();
  const organizationName = setupStatus.data?.data.organizationName ?? '';
  const isTabPage = tabPaths.includes(location.pathname);
  const title = isTabPage
    ? routeTitle(location.pathname)
    : config.title || routeTitle(location.pathname);

  const goBack = () => {
    if (location.key !== 'default') void navigate(-1);
    else if (config.back) void navigate(config.back);
    else void navigate('/');
  };

  return (
    <header className="app-header">
      <div className="header-main">
        {isTabPage ? (
          <button
            className="menu-entry"
            onClick={() => void navigate('/settings')}
            aria-label="进入设置"
          >
            <SetOutline className="header-icon" />
          </button>
        ) : (
          <button
            className="menu-entry"
            onClick={goBack}
            aria-label="返回上一页"
          >
            <LeftOutline className="header-icon" />
          </button>
        )}
        <h1 className="header-title">{title}</h1>
      </div>
      {isTabPage && (
        <div className="header-side">
          <button
            className="user-entry"
            onClick={() => void navigate('/settings')}
            aria-label="进入设置"
          >
            <span className="user-identity">
              <span className="user-name">{user?.username ?? '当前用户'}</span>
              {organizationName && (
                <span className="user-org">{organizationName}</span>
              )}
            </span>
            <span className="avatar">
              {user?.username?.slice(0, 1) ?? '用'}
            </span>
          </button>
        </div>
      )}
    </header>
  );
}
