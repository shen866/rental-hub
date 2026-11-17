import { Button } from 'antd-mobile';
import { EyeOutline } from 'antd-mobile-icons';
import IconActionButton from '../../components/IconActionButton';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { masterLeaseStatusLabels } from '../../lib/labels';
import {
  getMasterLeasesControllerListQueryKey,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import MasterLeaseSignPopup from './MasterLeaseSignPopup';
import apartmentStyles from './apartment-detail.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 公寓资料卡片内的拿房合同摘要，优先展示当前合同。 */
export default function MasterLeaseSummary({
  apartmentId,
}: {
  apartmentId: string;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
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
  return (
    <section
      className={apartmentStyles.apartmentContractSummary}
      aria-label="公寓合同信息"
    >
      <div className={apartmentStyles.apartmentContractHeading}>
        <div className={apartmentStyles.apartmentTitleWithStatus}>
          <h3>合同信息</h3>
          {current && (
            <StatusTag
              status={current.status}
              label={masterLeaseStatusLabels[current.status] ?? current.status}
            />
          )}
        </div>
        {current && canView && (
          <IconActionButton
            label="查看合同详情"
            icon={<EyeOutline />}
            onClick={() => void navigate(`/master-leases/${current.id}`)}
          />
        )}
      </div>
      {!canView ? (
        <p className={layoutStyles.emptyHint}>
          当前账号没有查看拿房合同的权限。
        </p>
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
        <div className={layoutStyles.cardActions}>
          <Button size="small" color="primary" onClick={() => setSigning(true)}>
            录入拿房合同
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
    </section>
  );
}
