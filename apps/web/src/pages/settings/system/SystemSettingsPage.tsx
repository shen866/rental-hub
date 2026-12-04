import { Card, NavBar } from 'antd-mobile';
import usePageBack from '../../../hooks/usePageBack';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import SystemSettingsForm from './SystemSettingsForm';

/** 移动端系统设置页：管理员维护全局业务规则。 */
export default function SystemSettingsPage() {
  const goBack = usePageBack();
  const { user } = useAuth();
  const canManage = hasPermission(user, 'settings:manage');
  return (
    <div className="flex flex-col gap-(--section-gap)">
      <header className="page-header">
        <NavBar
          className="[--height:var(--page-header-nav-height)]"
          onBack={() => goBack('/more')}
        >
          <h1>系统设置</h1>
        </NavBar>
      </header>
      {canManage ? (
        <SystemSettingsForm />
      ) : (
        <Card
          className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
          headerClassName="section-heading"
          title={<h2>业务配置</h2>}
        >
          <p className="text-muted text-ui-secondary leading-ui-body">
            当前账号没有修改全局业务配置的权限。
          </p>
        </Card>
      )}
    </div>
  );
}
