import { Avatar, NavBar } from 'antd-mobile';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { resolveAppHeader } from './appHeaderConfig';
import { useHeaderActionValue } from './AppHeaderContext';

/**
 * 全局顶栏，始终展示在内容区与底部标签栏之上：
 * 工作台与我的显示头像加名称，其他页面显示当前页面名称并按需提供返回箭头；
 * 右侧插槽渲染当前页面注册的动作按钮。
 */
export default function AppHeader() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const action = useHeaderActionValue();
  const config = resolveAppHeader(location.pathname, location.search);

  if (config.mode === 'identity') {
    const username = user?.username ?? '管理员';
    return (
      <header className="app-header">
        <NavBar
          className="app-header-bar"
          back={null}
          left={
            <div className="app-header-identity">
              <Avatar
                className="app-header-avatar"
                src=""
                fallback={
                  <span className="app-header-avatar-fallback">
                    {username.slice(0, 1)}
                  </span>
                }
                alt={`${username}的头像`}
              />
              <strong className="app-header-username">{username}</strong>
            </div>
          }
          right={action ?? undefined}
        />
      </header>
    );
  }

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
