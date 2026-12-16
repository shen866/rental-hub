import { Button } from 'antd-mobile';
import { Link } from 'react-router-dom';
import { useAccountAccessControllerInbox } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import useApartmentSwitch from '../../auth/useApartmentSwitch';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import { BusinessLink, useBusinessNavigate } from '../../lib/businessRoutes';
import { hasPermission } from '../../lib/permissions';
import ApartmentMenu from './ApartmentMenu';

/** 集中展示本公寓的经营、对账和管理入口，切换前核对未确认收付款。 */
export default function ApartmentMenuPage() {
  const navigate = useBusinessNavigate();
  const { user, apartment } = useAuth();
  const { busy, switchApartment, hasPendingPayment } = useApartmentSwitch();
  const inbox = useAccountAccessControllerInbox({
    query: { enabled: !!apartment },
  });
  const canViewFlows =
    hasPermission(user, 'bill:view') || hasPermission(user, 'expense:view');
  if (!apartment) return null;
  return (
    <PrimaryPageLayout
      title="管理"
      actions={
        <Button
          className="shrink-0"
          size="small"
          onClick={() => void navigate('/account')}
        >
          个人账号
        </Button>
      }
    >
      <div className="flex items-center gap-3 justify-between rounded-ui-summary p-4 [background:var(--summary-gradient)] [color:var(--summary-ink)]">
        <div className="min-w-0 break-all">
          <strong className="line-clamp-2">{apartment.name}</strong>
          <p className="mt-1 text-ui-meta">
            {apartment.address} · {apartment.role}
          </p>
        </div>
        <Button
          size="small"
          className="shrink-0"
          disabled={busy}
          onClick={switchApartment}
        >
          切换公寓
        </Button>
      </div>
      {!!inbox.data?.data.length && (
        <Link
          className="flex items-center justify-between bg-surface rounded-ui-card p-4"
          to="/my-apartments/invitations"
        >
          待接受邀请 · {inbox.data.data.length}
          <span>查看邀请</span>
        </Link>
      )}
      {hasPendingPayment && (
        <div role="alert" className="card-frame bg-surface p-4">
          <strong>上笔收付款结果待核对</strong>
          <p>请先核对本公寓流水，避免重复收付。</p>
          {canViewFlows ? (
            <BusinessLink
              className="inline-flex min-h-11 items-center"
              to="/payments"
            >
              前往核对
            </BusinessLink>
          ) : (
            <p>请联系有流水权限的成员核对后再切换公寓。</p>
          )}
        </div>
      )}
      <ApartmentMenu />
    </PrimaryPageLayout>
  );
}
