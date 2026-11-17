import Section from '../../components/Section';
import PageHeader from '../../components/PageHeader';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import MeterReadingReminderSettings from './MeterReadingReminderSettings';
import WorkOrderWorkflowSettings from './WorkOrderWorkflowSettings';
import layoutStyles from '../../styles/layout.module.css';

/** 移动端系统设置页：管理员维护全局业务规则。 */
export default function SystemSettingsPage() {
  const { user } = useAuth();
  const canManage = hasPermission(user, 'user:manage');
  return (
    <div className={layoutStyles.page}>
      <PageHeader title={'系统设置'} back={'/more'} />
      {canManage ? (
        <>
          <MeterReadingReminderSettings />
          <WorkOrderWorkflowSettings />
        </>
      ) : (
        <Section title="业务配置">
          <p className={layoutStyles.emptyHint}>
            当前账号没有修改全局业务配置的权限。
          </p>
        </Section>
      )}
    </div>
  );
}
