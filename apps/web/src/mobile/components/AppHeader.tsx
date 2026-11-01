import { NavBar } from 'antd-mobile';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useBackNavigation } from '../hooks/useBackNavigation';
import { resolveAppHeader } from './appHeaderConfig';
import { useHeaderActionValue } from './AppHeaderContext';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

/** 一级业务页使用居中标题，工作台展示问候语。 */
export default function AppHeader() {
  const location = useLocation();
  const goBack = useBackNavigation();
  const { user } = useAuth();
  const action = useHeaderActionValue();
  const config = resolveAppHeader(location.pathname, location.search);

  const title =
    location.pathname === '/'
      ? `${greeting()}，${user?.username ?? '管理员'}`
      : config.title;
  return (
    <header className="app-header">
      <NavBar
        className="app-header-bar"
        back={config.back ? undefined : null}
        onBack={config.back ? goBack : undefined}
        right={action ?? undefined}
      >
        {title}
      </NavBar>
    </header>
  );
}
