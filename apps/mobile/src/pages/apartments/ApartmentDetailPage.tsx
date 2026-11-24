import { Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerGetById,
  useApartmentsControllerRemove,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import PageHeader from '../../components/PageHeader';
import DetailPageLayout from '../../components/DetailPageLayout';
import ApartmentMasterLeases from './ApartmentMasterLeases';
import ApartmentEditPopup from './ApartmentEditPopup';
import ApartmentRooms from './ApartmentRooms';
import ApartmentWorkbench from './ApartmentWorkbench';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { getErrorMessage } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';

const workbenchTab = { key: 'workbench', title: '概览' };
const roomsTab = { key: 'rooms', title: '房间' };
const contractsTab = { key: 'contracts', title: '拿房合同' };

/** 公寓详情按合同生效、到期和终止阶段组合信息。 */
export default function ApartmentDetailPage({
  workflow,
}: {
  workflow?: 'batchRooms' | 'signContract';
}) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const canView = hasPermission(user, 'apartment:view');
  const canManage = hasPermission(user, 'apartment:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canManageRooms = hasPermission(user, 'room:manage');
  const canViewLedger = hasPermission(user, 'ledger:view');
  const showContracts =
    hasPermission(user, 'master_lease:view') ||
    (hasPermission(user, 'master_lease:manage') &&
      hasPermission(user, 'landlord:view'));
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const legacyRenovationsTab = requestedTab === 'renovations';
  const queryClient = useQueryClient();
  const query = useApartmentsControllerGetById(id, {
    query: { enabled: canView && !legacyRenovationsTab },
  });
  const apartment = query.data?.data as
    import('@rental-hub/api-client').Apartment | undefined;
  const activeTab =
    requestedTab === 'rooms' || (requestedTab === 'contracts' && showContracts)
      ? requestedTab
      : 'workbench';
  const [visitedTabs, setVisitedTabs] = useState(() => new Set([activeTab]));
  const [editing, setEditing] = useState(false);
  const evaluating = apartment?.status === 'PREPARING';
  const terminated = apartment?.status === 'CLOSED';
  const expired = apartment?.status === 'PENDING';
  const remove = useApartmentsControllerRemove({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '公寓已删除' });
        await queryClient.invalidateQueries();
        void navigate('/apartments', { replace: true });
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  /** 删除前确认，并保留后端合同与结算状态约束。 */
  const deleteApartment = async () => {
    if (remove.isPending) return;
    if (
      await Dialog.confirm({
        content:
          '确认删除该公寓？存在未解约的合同或尚未完成的退房结算时，不能删除。',
      })
    )
      remove.mutate({ id });
  };
  const tabs = [workbenchTab, roomsTab];
  if (showContracts) tabs.push(contractsTab);

  /** 将已打开的页签保留在页面上，并把当前页签写入地址栏。 */
  const changeTab = (tab: string) => {
    setVisitedTabs((current) => new Set([...current, tab]));
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('tab', tab);
        if (tab !== 'contracts') next.delete('contract');
        return next;
      },
      { replace: true },
    );
  };

  if (legacyRenovationsTab) {
    return (
      <Navigate
        to={`/work-orders?type=RENOVATION&apartmentId=${encodeURIComponent(id)}`}
        replace
      />
    );
  }

  const roomMode = evaluating
    ? 'evaluating'
    : expired || terminated
      ? 'terminated'
      : 'operating';
  if (workflow) {
    const batch = workflow === 'batchRooms';
    const back = `/apartments/${id}?tab=${batch ? 'rooms' : 'contracts'}`;
    const title = batch ? '批量添加房间' : '录入拿房合同';
    const close = () => {
      if (location.state === 'apartment-detail') void navigate(-1);
      else void navigate(back, { replace: true });
    };
    return (
      <div className={layoutStyles.page}>
        {!apartment && <PageHeader title={title} back={back} onBack={close} />}
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!apartment}
          emptyDescription="公寓不存在或当前账号没有查看权限。"
          onRetry={() => void query.refetch()}
        >
          {apartment &&
            (batch ? (
              <ApartmentRooms
                apartmentId={id}
                mode={roomMode}
                canView={canViewRooms}
                canManage={canManageRooms}
                onChanged={() => void query.refetch()}
                workflow={{ back, close }}
              />
            ) : (
              <ApartmentMasterLeases
                apartment={apartment}
                workflow={{ back, close }}
              />
            ))}
        </AsyncContent>
      </div>
    );
  }

  return (
    <DetailPageLayout
      title={apartment?.name ?? '公寓详情'}
      back="/apartments"
      tabs={
        canView && apartment && !query.isLoading && !query.isError
          ? { items: tabs, activeKey: activeTab, onChange: changeTab }
          : undefined
      }
    >
      {!canView ? (
        <p className={layoutStyles.emptyHint}>当前账号没有查看公寓的权限。</p>
      ) : (
        <>
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!apartment}
            onRetry={() => void query.refetch()}
          >
            {apartment && (
              <>
                <div hidden={activeTab !== 'workbench'}>
                  {(activeTab === 'workbench' ||
                    visitedTabs.has('workbench')) && (
                    <ApartmentWorkbench
                      apartment={apartment}
                      canManage={canManage}
                      canViewLedger={canViewLedger}
                      onEdit={() => setEditing(true)}
                      onDelete={() => void deleteApartment()}
                      deleting={remove.isPending}
                    />
                  )}
                </div>
                <div hidden={activeTab !== 'rooms'}>
                  {(activeTab === 'rooms' || visitedTabs.has('rooms')) && (
                    <ApartmentRooms
                      apartmentId={id}
                      mode={roomMode}
                      canView={canViewRooms}
                      onChanged={() => void query.refetch()}
                      canManage={canManageRooms}
                    />
                  )}
                </div>
                {activeTab === 'contracts' && (
                  <ApartmentMasterLeases
                    key={apartment.id}
                    apartment={apartment}
                  />
                )}
                {canManage && (
                  <ApartmentEditPopup
                    apartment={apartment}
                    visible={editing}
                    onClose={() => setEditing(false)}
                    onSaved={() => void query.refetch()}
                  />
                )}
              </>
            )}
          </AsyncContent>
        </>
      )}
    </DetailPageLayout>
  );
}
