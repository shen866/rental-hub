import PageHeader from '../components/PageHeader';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import Section from '../components/Section';
import InvestmentPanel from './apartments/InvestmentPanel';
import layoutStyles from '../styles/layout.module.css';

/** 独立管理全局投资测算方案。 */
export default function InvestmentsPage() {
  const pageHeader = <PageHeader title={'投资测算'} back={'/'} />;
  const { user } = useAuth();
  const canView = hasPermission(user, 'investment:view');
  const canManage = hasPermission(user, 'investment:manage');

  if (!canView && !canManage) {
    return (
      <div className={layoutStyles.page}>
        {pageHeader}
        <Section title="投资测算">
          <p className={layoutStyles.emptyHint}>当前账号没有投资测算权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      <InvestmentPanel canView={canView} canManage={canManage} />
    </div>
  );
}
