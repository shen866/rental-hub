import { usePageTitle } from '../components/AppHeader';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import Section from '../components/Section';
import InvestmentPanel from './apartments/InvestmentPanel';

/** 独立管理全局投资测算方案。 */
export default function InvestmentsPage() {
  usePageTitle('投资测算', '/settings');
  const { user } = useAuth();
  const canView = hasPermission(user, 'investment:view');
  const canManage = hasPermission(user, 'investment:manage');

  if (!canView && !canManage) {
    return (
      <div className="page">
        <Section title="投资测算">
          <p className="empty-hint">当前账号没有投资测算权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      <InvestmentPanel canView={canView} canManage={canManage} />
    </div>
  );
}
