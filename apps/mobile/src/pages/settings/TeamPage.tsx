import { Tabs } from 'antd-mobile';
import { usePageTitle } from '../../components/AppHeader';
import StaffPanel from './StaffPanel';
import RolePanel from './RolePanel';

/** 员工和角色权限配置入口。 */
export default function TeamPage() {
  usePageTitle('员工与角色', '/settings');
  return (
    <div className="page">
      <Tabs className="mobile-tabs">
        <Tabs.Tab title="系统成员" key="staff">
          <StaffPanel />
        </Tabs.Tab>
        <Tabs.Tab title="角色权限" key="roles">
          <RolePanel />
        </Tabs.Tab>
      </Tabs>
    </div>
  );
}
