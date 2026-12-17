import { useIsMutating } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { RightOutline } from 'antd-mobile-icons';
import {
  useAccountAccessControllerSelf,
  usePlatformControllerOverview,
  usePlatformControllerAppeals,
} from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import AccountHomeLayout from './AccountHomeLayout';
import PlatformHealth from './PlatformHealth';
import PlatformOverview from './PlatformOverview';
import { platformAccess } from './platform-access';

/** 按当前授权加载各区，部分数据不可用时仍可进入管理功能。 */
export default function PlatformDashboardPage() {
  const navigate = useNavigate();
  const busy = useIsMutating() > 0;
  const self = useAccountAccessControllerSelf({
    query: { refetchOnWindowFocus: true },
  });
  const { can, items } = platformAccess(self.data?.data.grants ?? []);
  const overview = usePlatformControllerOverview({
    query: { enabled: can('overview') },
  });
  const appeals = usePlatformControllerAppeals({
    query: { enabled: can('admin') },
  });
  const pending = appeals.data?.data.length;
  if (self.isSuccess && !self.data.data.grants.length)
    return <Navigate to="/my-apartments" replace />;
  return (
    <AccountHomeLayout home="/platform" switchable={self.isSuccess} busy={busy}>
      <AsyncContent
        loading={self.isPending}
        error={self.error}
        onRetry={() => void self.refetch()}
      >
        {(can('overview') || can('health')) && (
          <div className="grid gap-4 lg:grid-cols-[repeat(auto-fit,minmax(24rem,1fr))]">
            {can('overview') && (
              <AsyncContent
                loading={overview.isPending}
                error={overview.error}
                onRetry={() => void overview.refetch()}
              >
                {overview.data && (
                  <PlatformOverview stats={overview.data.data} />
                )}
              </AsyncContent>
            )}
            {can('health') && <PlatformHealth />}
          </div>
        )}
        {can('admin') && (
          <AsyncContent
            loading={appeals.isPending}
            error={appeals.error}
            onRetry={() => void appeals.refetch()}
          >
            {!!pending && (
              <ActionCard
                className="card-frame"
                onView={() => void navigate('/platform/accounts')}
              >
                <div className="flex items-center justify-between gap-2 text-status-warning">
                  <strong>待处理换号申诉 · {pending} 项</strong>
                  <RightOutline aria-hidden="true" />
                </div>
              </ActionCard>
            )}
          </AsyncContent>
        )}
        {!!items.length && (
          <section className="grid gap-3">
            <h2 className="text-ui-section font-semibold">系统管理功能</h2>
            <div className="card-grid">
              {items.map(({ key, icon: Icon, label, description }) => (
                <ActionCard
                  key={key}
                  className="card-frame h-full"
                  aria-label={label}
                  onView={() => void navigate('/platform/' + key)}
                >
                  <div className="flex items-center gap-3">
                    <span className="record-icon">
                      <Icon aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <strong className="record-title">{label}</strong>
                      <p className="supporting-text mt-1">{description}</p>
                    </div>
                    <RightOutline className="text-muted" aria-hidden="true" />
                  </div>
                </ActionCard>
              ))}
            </div>
          </section>
        )}
      </AsyncContent>
    </AccountHomeLayout>
  );
}
