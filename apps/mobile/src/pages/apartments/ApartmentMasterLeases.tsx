import { Button } from 'antd-mobile';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMasterLeasesControllerListQueryKey,
  masterLeasesControllerList,
  useMasterLeasesControllerGetById,
  type Apartment,
  type MasterLease,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import EntityPicker from '../../components/EntityPicker';
import Section from '../../components/Section';
import useCardList from '../../hooks/useCardList';
import { formatDate } from '../../lib/format';
import { masterLeaseStatusLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';
import MasterLeaseDetails from './MasterLeaseDetails';
import MasterLeaseSignPopup from './MasterLeaseSignPopup';

const PAGE_SIZE = 20;

function contractOption(lease: MasterLease) {
  const status = lease.isTerminating
    ? '清退中'
    : masterLeaseStatusLabels[lease.status];
  return {
    value: lease.id,
    label: `${lease.landlord?.name ?? '房东'} · ${formatDate(lease.startDate)} 至 ${formatDate(lease.endDate)} · ${status}`,
  };
}

/** 优先展示公寓当前合同，并支持在同一页签查看历史合同。 */
export default function ApartmentMasterLeases({
  apartment,
}: {
  apartment: Apartment;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canView = hasPermission(user, 'master_lease:view');
  const canSign =
    hasPermission(user, 'master_lease:manage') &&
    hasPermission(user, 'landlord:view');
  const [signing, setSigning] = useState(false);
  const [params, setParams] = useSearchParams();
  const list = useCardList(
    masterLeasesControllerList,
    getMasterLeasesControllerListQueryKey,
    { apartmentId: apartment.id, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );
  const leases = list.data?.data.items ?? [];
  const currentId = apartment.currentMasterLeaseId;
  const requestedId = params.get('contract');
  const selectedId = requestedId || currentId || leases[0]?.id;
  const listedLease = leases.find(({ id }) => id === selectedId);
  const details = useMasterLeasesControllerGetById(selectedId ?? '', {
    query: { enabled: canView && !!selectedId && !listedLease },
  });
  const selected = listedLease ?? (details.data?.data || undefined);
  const lease = selected?.apartmentId === apartment.id ? selected : undefined;
  const canRecord =
    canSign &&
    apartment.status !== 'OPERATING' &&
    (!canView ||
      (list.isSuccess &&
        !leases.some(
          (item) => item.status === 'ACTIVE' || item.isTerminating,
        )));

  const canSwitch = (list.data?.data.total ?? 0) > 1;
  const showControls =
    !canView ||
    !list.isSuccess ||
    !leases.length ||
    canSwitch ||
    canRecord ||
    (!!requestedId && !lease && !details.isLoading);

  /** 切换合同时保留页签和其他公寓查询参数。 */
  const selectContract = (id?: string) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('checkout');
        if (id) next.set('contract', id);
        else next.delete('contract');
        return next;
      },
      { replace: true },
    );
  };

  return (
    <div className={layoutStyles.listContent}>
      {showControls && (
        <Section
          title={canSwitch ? '合同记录' : '拿房合同'}
          extra={
            canRecord && (
              <Button
                size="small"
                color="primary"
                onClick={() => setSigning(true)}
              >
                录入合同
              </Button>
            )
          }
        >
          {!canView ? (
            <p className={layoutStyles.emptyHint}>
              当前账号没有查看拿房合同的权限。
            </p>
          ) : (
            <AsyncContent
              loading={list.isLoading}
              error={list.isFetchNextPageError ? null : list.error}
              onRetry={() => void list.refetch()}
            >
              {leases.length === 0 ? (
                <p className={layoutStyles.emptyHint}>该公寓暂无拿房合同。</p>
              ) : canSwitch ? (
                <EntityPicker
                  title="切换拿房合同"
                  searchPlaceholder="搜索房东、日期或状态"
                  placeholder="选择合同"
                  value={selectedId ? [selectedId] : []}
                  options={leases.map(contractOption)}
                  selectedOption={lease && contractOption(lease)}
                  onChange={([id]) => selectContract(id)}
                  listFooter={<CardListLoader query={list} />}
                />
              ) : requestedId && !lease && !details.isLoading ? (
                <Button
                  size="small"
                  fill="none"
                  color="primary"
                  onClick={() => selectContract()}
                >
                  返回默认合同
                </Button>
              ) : null}
            </AsyncContent>
          )}
        </Section>
      )}
      {canView && selectedId && (
        <AsyncContent
          loading={!listedLease && details.isLoading}
          error={listedLease ? null : details.error}
          empty={!lease}
          emptyDescription="该合同不属于此公寓或已不存在。"
          onRetry={() => void details.refetch()}
        >
          {lease && (
            <MasterLeaseDetails
              key={lease.id}
              lease={lease}
              isCurrent={lease.id === currentId}
            />
          )}
        </AsyncContent>
      )}
      {canSign && (
        <MasterLeaseSignPopup
          apartmentId={apartment.id}
          visible={signing}
          onClose={() => setSigning(false)}
          onSuccess={async () => {
            await queryClient.invalidateQueries();
            selectContract();
          }}
        />
      )}
    </div>
  );
}
