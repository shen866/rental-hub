import Section from '../../components/Section';
import { usePageTitle } from '../../components/AppHeader';

/** 移动端系统设置页：展示服务端统一管理说明，设备偏好即时保存。 */
export default function SystemSettingsPage() {
  usePageTitle('系统设置', '/settings');
  return (
    <div className="page">
      <Section title="业务配置">
        <p className="empty-hint">
          组织、角色及业务规则由服务端统一管理，员工与权限配置请前往“员工与角色”。当前未提供独立的设备偏好设置。
        </p>
      </Section>
    </div>
  );
}
