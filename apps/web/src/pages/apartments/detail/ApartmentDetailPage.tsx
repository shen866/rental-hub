import { Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerGetById,
  useApartmentsControllerRemove,
} from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { getErrorMessage } from '../../../lib/format';
import ApartmentLandlordProfile from './landlords/ApartmentLandlordProfile';
import ApartmentMasterLeases from './contracts/ApartmentMasterLeases';
import ApartmentEditPopup from './ApartmentEditPopup';
import ApartmentRooms from './rooms/ApartmentRooms';
import ApartmentWorkbench from './overview/ApartmentWorkbench';
import layoutStyles from '../../../styles/layout.module.css';

const workbenchTab = { key: 'workbench', title: '概览' };
const roomsTab = { key: 'rooms', title: '房间' };
const landlordsTab = { key: 'landlords', title: '房东档案' };
const contractsTab = { key: 'contracts', title: '拿房合同' };

/** 公寓详情按合同生效、到期和终止阶段组合信息。 */
export default function ApartmentDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState(false);

  const canView = hasPermission(user, 'apartment:view');

  const query = useApartmentsControllerGetById(id, {
    query: { enabled: canView },
  });

  const showContracts =
    hasPermission(user, 'master_lease:view') ||
    (hasPermission(user, 'master_lease:manage') &&
      hasPermission(user, 'landlord:view'));
  const showLandlords = hasPermission(user, 'landlord:view');
  const tabs = [workbenchTab, roomsTab];
  if (showContracts) tabs.push(contractsTab);
  if (showLandlords) tabs.push(landlordsTab);
  const requestedTab = searchParams.get('tab');
  const activeTab =
    tabs.find(({ key }) => key === requestedTab)?.key ?? workbenchTab.key;

  const [visitedTabs, setVisitedTabs] = useState(() => new Set([activeTab]));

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

  const canManage = hasPermission(user, 'apartment:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canManageRooms = hasPermission(user, 'room:manage');
  const canViewLedger = hasPermission(user, 'ledger:view');
  const apartment = query.data?.data as
    import('@rental-hub/api-client').Apartment | undefined;
  const evaluating = apartment?.status === 'PREPARING';
  const terminated = apartment?.status === 'CLOSED';
  const expired = apartment?.status === 'PENDING';

  /** 当前拿房合同在到期后仍保留关联，解约后才允许进入删除确认。 */
  const deleteApartment = async () => {
    if (!apartment || remove.isPending) return;
    if (apartment.currentMasterLeaseId) {
      Toast.show({ content: '有未解约的合同，无法删除公寓。' });
      return;
    }
    if (
      await Dialog.confirm({ content: `确认删除公寓「${apartment.name}」？` })
    )
      remove.mutate({ id });
  };
  const roomMode = evaluating
    ? 'evaluating'
    : expired || terminated
      ? 'terminated'
      : 'operating';

  /** 将已打开的页签保留在页面上，并把当前页签写入地址栏。 */
  const changeTab = (tab: string) => {
    setVisitedTabs((current) => new Set([...current, tab]));
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('tab', tab);
        return next;
      },
      { replace: true },
    );
  };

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
                {activeTab === 'landlords' && (
                  <ApartmentLandlordProfile
                    key={apartment.landlordContact?.id ?? id}
                    landlordId={apartment.landlordContact?.id}
                  />
                )}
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
