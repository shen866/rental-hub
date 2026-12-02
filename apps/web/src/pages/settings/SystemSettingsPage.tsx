import { Card, NavBar } from 'antd-mobile';
import usePageBack from '../../hooks/usePageBack';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import FeeTypeSettings from './FeeTypeSettings';
import SystemSettingsForm from './SystemSettingsForm';
import cardStyles from '../../styles/card.module.css';
import headerStyles from '../../styles/page-header.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 移动端系统设置页：管理员维护全局业务规则。 */
export default function SystemSettingsPage() {
  const goBack = usePageBack();
  const { user } = useAuth();
  const canManage = hasPermission(user, 'settings:manage');
  return (
    <div className={layoutStyles.page}>
      <header className={headerStyles.pageHeader}>
        <NavBar
          className={headerStyles.pageHeaderNav}
          onBack={() => goBack('/more')}
        >
          <h1>系统设置</h1>
        </NavBar>
      </header>
      {canManage ? (
        <>
          <SystemSettingsForm />
          <FeeTypeSettings />
        </>
      ) : (
        <Card
          className={cardStyles.card}
          headerClassName={cardStyles.sectionHeading}
          title={<h2>业务配置</h2>}
        >
          <p className={layoutStyles.emptyHint}>
            当前账号没有修改全局业务配置的权限。
          </p>
        </Card>
      )}
    </div>
  );
}
