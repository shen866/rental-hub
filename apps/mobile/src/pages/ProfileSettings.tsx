import { List, Switch } from 'antd-mobile';
import { LockOutline, SetOutline, TeamOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import Section from '../components/Section';
import { readTeamMode, writeTeamMode } from '../lib/preferences';
import { hasPermission } from '../lib/permissions';

/** 个人中心直接提供团队偏好、系统设置和账号安全入口。 */
export default function ProfileSettings() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [teamMode, setTeamMode] = useState(readTeamMode);
  return (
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
  );
}
