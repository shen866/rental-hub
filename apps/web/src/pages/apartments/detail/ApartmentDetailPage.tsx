import { Dialog, Tabs, Toast } from 'antd-mobile';
import { useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerGetById,
  useApartmentsControllerRemove,
} from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageFrame from '../../../components/DetailPageFrame/DetailPageFrame';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { getErrorMessage } from '../../../lib/format';
import { useScrolledPastHeader } from '../../../hooks/useScrolledPastHeader';
import ApartmentLandlordProfile from './landlords/ApartmentLandlordProfile';
import ApartmentMasterLeases from './contracts/ApartmentMasterLeases';
import ApartmentEditPopup from './ApartmentEditPopup';
import ApartmentRooms from './rooms/ApartmentRooms';
import ApartmentWorkbench from './overview/ApartmentWorkbench';

const workbenchTab = { key: 'workbench', title: '概览' };
const roomsTab = { key: 'rooms', title: '房间' };
const landlordsTab = { key: 'landlords', title: '房东档案' };
const contractsTab = { key: 'contracts', title: '拿房合同' };

/** 公寓详情按合同生效、到期和终止阶段组合信息。 */
export default function ApartmentDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [requestedTab, setRequestedTab] = useState(
    () => searchParams.get('tab') ?? workbenchTab.key,
  );
  const [visitedTabs, setVisitedTabs] = useState(() => new Set([requestedTab]));
  const headerRef = useRef<HTMLElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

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
  const selectedTab =
    tabs.find(({ key }) => key === requestedTab) ?? workbenchTab;
  const activeTab = selectedTab.key;

  const remove = useApartmentsControllerRemove({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '公寓已删除' });
        await queryClient.invalidateQueries();
        void navigate('/apartments', {
          replace: true,
          state: { returnToParent: true },
        });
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
  const title = apartment?.name ?? '公寓详情';
  const showTabs = canView && !!apartment && !query.isLoading && !query.isError;
  const tabsAboveHeader = useScrolledPastHeader(headerRef, tabsRef, showTabs);

  /** 明示删除范围，确认后调用永久删除接口。 */
  const deleteApartment = async () => {
    if (!apartment || remove.isPending) return;
    if (
      await Dialog.confirm({
        title: `永久删除「${apartment.name}」？`,
        content:
          '仅用于纠正误录。该公寓的房间、拿房合同、租约、账单、收付款及退出记录都将永久删除，无法恢复。',
        confirmText: '永久删除',
        cancelText: '取消',
      })
    )
      remove.mutate({ id });
  };
  const roomMode = evaluating
    ? 'evaluating'
    : terminated
      ? 'terminated'
      : 'operating';

  /** 保留已打开页签的内容和操作状态。 */
  const changeTab = (tab: string) => {
    setVisitedTabs((current) => new Set([...current, activeTab, tab]));
    setRequestedTab(tab);
  };

  return (
    <DetailPageFrame
      title={title}
      back="/apartments"
      headerRef={headerRef}
      subtitle={tabsAboveHeader ? selectedTab.title : undefined}
    >
      {showTabs && (
        <div ref={tabsRef}>
          <Tabs
            className="content-tabs"
            aria-label={`${title}页签`}
            activeKey={activeTab}
            onChange={changeTab}
          >
            {tabs.map(({ key, title }) => (
              <Tabs.Tab className="tab-item" key={key} title={title} />
            ))}
          </Tabs>
        </div>
      )}
      {!canView ? (
        <p className="supporting-text">当前账号没有查看公寓的权限。</p>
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
    </DetailPageFrame>
  );
}
