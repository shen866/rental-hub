import { masterLeaseStatusLabels } from '../../lib/labels';
import { Button } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMasterLeasesControllerListQueryKey,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import MasterLeaseTerminationPopup from './MasterLeaseTerminationPopup';
import LandlordDepositSummary from './LandlordDepositSummary';
import MasterLeaseSignPopup from './MasterLeaseSignPopup';

/** 公寓拿房合同摘要，优先展示当前合同。 */
export default function MasterLeaseCard({
  apartmentId,
}: {
  apartmentId: string;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [terminating, setTerminating] = useState(false);
  const [signing, setSigning] = useState(false);
  const canView = hasPermission(user, 'master_lease:view');
  const canManage = hasPermission(user, 'master_lease:manage');
  const canViewLandlords = hasPermission(user, 'landlord:view');
  const query = useMasterLeasesControllerList(
    { apartmentId, pageSize: 20 },
    { query: { enabled: canView } },
  );
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: getMasterLeasesControllerListQueryKey({
        apartmentId,
        pageSize: 20,
      }),
    });
  };
  const contracts = query.data?.data.items ?? [];
  const hasBlockingContract = contracts.some(
    (item) => item.status === 'ACTIVE' || item.isTerminating,
  );
  const current =
    contracts.find((item) => item.status === 'ACTIVE') ?? contracts[0];
  const lifecycleLease = current?.status !== 'TERMINATED' ? current : undefined;
  return (
    <Section
      title="公寓合同信息"
      extra={
        current && (
          <StatusTag
            status={current.status}
            label={masterLeaseStatusLabels[current.status] ?? current.status}
          />
        )
      }
    >
      {!canView ? (
        <p className="empty-hint">当前账号没有查看拿房合同的权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!current}
          onRetry={() => void query.refetch()}
        >
          {current && (
            <DescriptionList
              items={[
                { label: '房东', value: current.landlord?.name ?? '—' },
                {
                  label: '拿房租金',
                  value: `${formatMoney(current.rentAmount)} / 期`,
                },
                { label: '合同开始', value: formatDate(current.startDate) },
                { label: '合同结束', value: formatDate(current.endDate) },
                { label: '付款日', value: `每月 ${current.paymentDay} 日` },
                {
                  label: '拿房押金',
                  value: formatMoney(current.depositAmount),
                },
              ]}
            />
          )}
        </AsyncContent>
      )}
      {canView && !hasBlockingContract && canManage && canViewLandlords && (
        <div className="card-actions">
          <Button size="small" color="primary" onClick={() => setSigning(true)}>
            录入拿房合同
          </Button>
        </div>
      )}
      {lifecycleLease && canManage && (
        <MasterLeaseTerminationPopup
          lease={lifecycleLease}
          visible={terminating || lifecycleLease.isTerminating}
          onClose={() => setTerminating(false)}
          canView={canView}
          onSuccess={async () => {
            await refresh();
            await queryClient.invalidateQueries();
          }}
        />
      )}
      {current && canView && (
        <LandlordDepositSummary masterLeaseId={current.id} />
      )}
      {lifecycleLease && canManage && (
        <div className="card-actions">
          <Button
            size="small"
            color="danger"
            fill="outline"
            onClick={() => setTerminating(true)}
          >
            {lifecycleLease.isTerminating
              ? '查看清退进度'
              : lifecycleLease.status === 'EXPIRED'
                ? '结束承包'
                : '提前终止合同'}
          </Button>
        </div>
      )}
      <MasterLeaseSignPopup
        apartmentId={apartmentId}
        visible={signing}
        onClose={() => setSigning(false)}
        onSuccess={refresh}
        canViewLandlords={canViewLandlords}
      />
    </Section>
  );
}
