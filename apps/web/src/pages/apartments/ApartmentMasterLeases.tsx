import ActionButton from '../../components/ActionButton';
import { FileOutline } from 'antd-mobile-icons';
import { Link, useNavigate } from 'react-router-dom';
import {
  getMasterLeasesControllerListQueryKey,
  masterLeasesControllerList,
  type Apartment,
  type MasterLease,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import Section from '../../components/Section';
import useCardList from '../../hooks/useCardList';
import { formatDate } from '../../lib/format';
import { masterLeaseStatusLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 20;

function contractLabel(lease: MasterLease) {
  const status = lease.isTerminating
    ? '清退中'
    : masterLeaseStatusLabels[lease.status];
  return `${lease.landlord?.name ?? '房东'} · ${formatDate(lease.startDate)} 至 ${formatDate(lease.endDate)} · ${status}`;
}

/** 列出当前公寓的合同，支持录入合同及打开详情。 */
export default function ApartmentMasterLeases({
  apartment,
}: {
  apartment: Apartment;
}) {
  const { user } = useAuth();
  const canView = hasPermission(user, 'master_lease:view');
  const canSign =
    hasPermission(user, 'master_lease:manage') &&
    hasPermission(user, 'landlord:view');
  const navigate = useNavigate();
  const list = useCardList(
    masterLeasesControllerList,
    getMasterLeasesControllerListQueryKey,
    { apartmentId: apartment.id, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );
  const leases = list.data?.data.items ?? [];
  const canRecord =
    canSign &&
    apartment.status !== 'OPERATING' &&
    (!canView ||
      (list.isSuccess &&
        !leases.some(
          (item) => item.status === 'ACTIVE' || item.isTerminating,
        )));

  return (
    <Section
      title="拿房合同"
      extra={
        canRecord && (
          <ActionButton
            icon={<FileOutline />}
            size="small"
            color="primary"
            onClick={() =>
              void navigate(`/apartments/${apartment.id}/contracts/new`)
            }
          >
            录入合同
          </ActionButton>
        )
      }
    >
      {canView ? (
        <AsyncContent
          loading={list.isLoading}
          error={list.isFetchNextPageError ? null : list.error}
          empty={!leases.length}
          emptyDescription="该公寓暂无拿房合同。"
          onRetry={() => void list.refetch()}
        >
          <div className={layoutStyles.listContent}>
            {leases.map((lease) => (
              <Link key={lease.id} to={`/master-leases/${lease.id}`}>
                {contractLabel(lease)}
              </Link>
            ))}
          </div>
          <CardListLoader query={list} />
        </AsyncContent>
      ) : (
        <p>当前账号没有查看拿房合同的权限。</p>
      )}
    </Section>
  );
}
