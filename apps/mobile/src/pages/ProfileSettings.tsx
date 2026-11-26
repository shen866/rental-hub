import ProfileNameItem from './ProfileNameItem';
import { List } from 'antd-mobile';
import { LockOutline, SetOutline, TeamOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import Section from '../components/Section';
import { hasPermission } from '../lib/permissions';
import metricStyles from '../styles/metric.module.css';

/** 个人中心直接提供团队偏好、系统设置和账号安全入口。 */
export default function ProfileSettings() {
  const navigate = useNavigate();
  const { user } = useAuth();
  return (
    <Section title="团队与设置">
      <List>
        <ProfileNameItem />
        {(hasPermission(user, 'user:manage') ||
          hasPermission(user, 'role:manage')) && (
          <List.Item
            prefix={<TeamOutline />}
            onClick={() => void navigate('/settings/team')}
            arrow
          >
            员工与角色
            <div className={metricStyles.metricLabel}>
              系统成员与角色权限配置
            </div>
          </List.Item>
        )}
        {hasPermission(user, 'user:manage') && (
          <List.Item
            prefix={<SetOutline />}
            onClick={() => void navigate('/settings/system')}
            arrow
          >
            系统设置
            <div className={metricStyles.metricLabel}>
              抄表提醒等全局业务规则
            </div>
          </List.Item>
        )}
        <List.Item
          prefix={<LockOutline />}
          onClick={() => void navigate('/settings/password')}
          arrow
        >
          修改密码
          <div className={metricStyles.metricLabel}>修改当前用户密码</div>
        </List.Item>
      </List>
    </Section>
  );
}
