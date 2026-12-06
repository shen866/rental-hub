import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { Card } from 'antd-mobile';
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
    <DetailPageLayout
      desktopDrawer
      title="系统设置"
      back={() => goBack('/more')}
    >
      {canManage ? (
        <SystemSettingsForm />
      ) : (
        <Card
          className="card-frame"
          headerClassName="section-heading"
          title={<h2>业务配置</h2>}
        >
          <p className="supporting-text">
            当前账号没有修改全局业务配置的权限。
          </p>
        </Card>
      )}
    </DetailPageLayout>
  );
}
