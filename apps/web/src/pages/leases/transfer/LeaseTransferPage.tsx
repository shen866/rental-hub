import { Form, ProgressBar } from 'antd-mobile';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useLeasesControllerGetById } from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { hasPermission } from '../../../lib/permissions';
import { canChangeLease } from '../lease';
import LeaseTransferForm from './LeaseTransferForm';
import TransferSourceField from './TransferSourceField';

/** 从租约工作台办理换房，直接打开时也复核可办理状态。 */
export default function LeaseTransferPage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const entryLeaseId = params.get('leaseId')?.trim();
  const selected = location.state as { leaseId?: string } | null;
  const id = entryLeaseId || selected?.leaseId || '';
  const { user } = useAuth();
  const allowed = ['lease:view', 'lease:manage', 'room:view'].every(
    (permission) => hasPermission(user, permission),
  );
  const query = useLeasesControllerGetById(id, {
    query: { enabled: allowed && !!id },
  });
  const lease = query.data?.data || undefined;
  const eligible =
    allowed && lease && !lease.checkoutPlan && canChangeLease(lease);
  function selectLease(leaseId: string) {
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: { leaseId } },
    );
  }

  const sourceField =
    entryLeaseId && lease ? (
      <Form.Item label="旧房间">
        <span>
          {[lease.room?.apartment?.name, lease.room?.roomNo, lease.tenant?.name]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </Form.Item>
    ) : (
      <TransferSourceField lease={lease} onSelect={selectLease} />
    );

  return (
    <DetailPageLayout
      title="同租客换房"
      back={
        entryLeaseId ? `/leases/${encodeURIComponent(entryLeaseId)}` : '/leases'
      }
    >
      {allowed && !id ? (
        <section className="w-full max-w-205 border border-solid border-line mx-auto bg-surface rounded-ui-card shadow-ui-card">
          <header className="grid gap-3 py-5 px-4 [border-bottom:1px_solid_var(--line)] [&_p]:text-muted [&_p]:text-ui-meta">
            <div
              className="[&_span]:text-muted [&_span]:text-ui-meta flex items-baseline justify-between gap-2
              [&_h2]:[scroll-margin-top:calc(var(--page-header-nav-height)_+_var(--space-32))]"
            >
              <h2>选择房间</h2>
              <span>1 / 4</span>
            </div>
            <ProgressBar percent={25} />
          </header>
          <Form layout="vertical">{sourceField}</Form>
        </section>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!eligible}
          emptyDescription={
            allowed ? '当前租约无法办理换房。' : '当前账号没有办理换房的权限。'
          }
          onRetry={() => void query.refetch()}
        >
          {eligible && (
            <LeaseTransferForm
              key={id}
              lease={lease}
              sourceField={sourceField}
            />
          )}
        </AsyncContent>
      )}
    </DetailPageLayout>
  );
}
