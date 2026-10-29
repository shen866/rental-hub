import { NavBar } from 'antd-mobile';
import { useLocation, useNavigate } from 'react-router-dom';
import { resolveAppHeader } from './appHeaderConfig';
import { useHeaderActionValue } from './AppHeaderContext';

/** 一级业务页使用居中标题，工作台与我的在页面内展示身份信息。 */
export default function AppHeader() {
  const location = useLocation();
  const navigate = useNavigate();
  const action = useHeaderActionValue();
  const config = resolveAppHeader(location.pathname, location.search);

  if (config.mode === 'hidden') return null;
  return (
    <header className="app-header">
      <NavBar
        className="app-header-bar"
        back={config.back ? undefined : null}
        onBack={config.back ? () => void navigate(-1) : undefined}
        right={action ?? undefined}
      >
        {config.title}
      </NavBar>
    </header>
  );
}
