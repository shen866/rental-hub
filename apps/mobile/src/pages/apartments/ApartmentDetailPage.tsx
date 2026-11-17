import { Dialog, Toast } from 'antd-mobile';
import { Tabs } from '../../components/FieldControls';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerGetById,
  useApartmentsControllerRemove,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import PageHeader from '../../components/PageHeader';
import ApartmentEditPopup from './ApartmentEditPopup';
import ApartmentRooms from './ApartmentRooms';
import ApartmentWorkbench from './ApartmentWorkbench';
import RenovationsPanel from './RenovationsPanel';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { getErrorMessage } from '../../lib/format';
import apartmentStyles from './apartment-detail.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 公寓详情按合同生效、到期和终止阶段组合信息。 */
export default function ApartmentDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'apartment:view');
  const canManage = hasPermission(user, 'apartment:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canManageRooms = hasPermission(user, 'room:manage');
  const canViewLedger = hasPermission(user, 'ledger:view');
  const canViewRenovations = hasPermission(user, 'work_order:view');
  const canManageRenovations = hasPermission(user, 'work_order:manage');
  const canCreateRenovations = canManageRenovations && canViewRooms;
  const showRenovations = canViewRenovations || canCreateRenovations;
  const queryClient = useQueryClient();
  const query = useApartmentsControllerGetById(id, {
    query: { enabled: canView },
  });
  const apartment = query.data?.data as
    import('@rental-hub/api-client').Apartment | undefined;
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const activeTab =
    requestedTab === 'rooms' ||
    (requestedTab === 'renovations' && showRenovations)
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
  const pageHeader = (
    <PageHeader title={apartment?.name ?? '公寓详情'} back="/apartments" />
  );

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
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
                <Tabs
                  className={apartmentStyles.apartmentDetailTabs}
                  stretch
                  autoScroll={false}
                  activeKey={activeTab}
                  onChange={(tab) => {
                    setVisitedTabs((current) => new Set([...current, tab]));
                    setSearchParams(
                      (current) => {
                        const next = new URLSearchParams(current);
                        next.set('tab', tab);
                        return next;
                      },
                      { replace: true },
                    );
                  }}
                >
                  <Tabs.Tab title="公寓工作台" key="workbench" />
                  <Tabs.Tab title="房间" key="rooms" />
                  {showRenovations && (
                    <Tabs.Tab title="装修与维护工程" key="renovations" />
                  )}
                </Tabs>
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
                      mode={
                        evaluating
                          ? 'evaluating'
                          : expired || terminated
                            ? 'terminated'
                            : 'operating'
                      }
                      canView={canViewRooms}
                      onChanged={() => void query.refetch()}
                      canManage={canManageRooms}
                    />
                  )}
                </div>
                {showRenovations &&
                  (activeTab === 'renovations' ||
                    visitedTabs.has('renovations')) && (
                    <div hidden={activeTab !== 'renovations'}>
                      <RenovationsPanel
                        key={apartment.id}
                        apartmentId={apartment.id}
                        canView={canViewRenovations}
                        canManage={canManageRenovations}
                        canViewRooms={canViewRooms}
                      />
                    </div>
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
    </div>
  );
}
