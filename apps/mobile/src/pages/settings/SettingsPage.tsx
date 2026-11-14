import { Button, Dialog, List, Switch } from 'antd-mobile';
import { LockOutline, SetOutline, TeamOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { usePageTitle } from '../../components/AppHeader';
import Section from '../../components/Section';
import { readTeamMode, writeTeamMode } from '../../lib/preferences';
import { hasPermission } from '../../lib/permissions';

/** 设置入口：团队、系统偏好、密码和退出登录。 */
export default function SettingsPage() {
  usePageTitle('设置', '/');
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [teamMode, setTeamMode] = useState(readTeamMode);
  const logout = async () => {
    if (await Dialog.confirm({ content: '确认退出当前账号？' })) {
      signOut();
      void navigate('/login', { replace: true });
    }
  };
  return (
    <div className="page">
      <Section title="当前账号">
        <div className="settings-profile">
          <span className="avatar">{user?.username.slice(0, 1)}</span>
          <div>
            <h2>{user?.username}</h2>
            <p>
              {user?.phone} · {user?.role?.name ?? '未配置角色'}
            </p>
          </div>
        </div>
      </Section>
      <Section title="团队与设置">
        <List>
          {teamMode &&
            (hasPermission(user, 'user:manage') ||
              hasPermission(user, 'role:manage')) && (
              <List.Item
                prefix={<TeamOutline />}
                onClick={() => void navigate('/settings/team')}
                arrow
              >
                员工与角色
                <div className="metric-label">系统成员与角色权限配置</div>
              </List.Item>
            )}
          <List.Item
            prefix={<SetOutline />}
            extra={
              <Switch
                checked={teamMode}
                onChange={(checked) => {
                  setTeamMode(checked);
                  writeTeamMode(checked);
                }}
              />
            }
          >
            团队模式
            <div className="metric-label">默认单人使用；请人帮忙时打开</div>
          </List.Item>
          <List.Item
            prefix={<SetOutline />}
            onClick={() => void navigate('/settings/system')}
            arrow
          >
            系统设置<div className="metric-label">组织、角色及业务规则说明</div>
          </List.Item>
          <List.Item
            prefix={<LockOutline />}
            onClick={() => void navigate('/settings/password')}
            arrow
          >
            修改密码<div className="metric-label">修改当前用户密码</div>
          </List.Item>
        </List>
      </Section>
      <Button
        className="danger-zone"
        block
        color="danger"
        fill="outline"
        onClick={() => void logout()}
      >
        退出登录
      </Button>
    </div>
  );
}
