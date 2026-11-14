import { Button, Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  getApartmentsControllerGetByIdQueryKey,
  useApartmentsControllerDeliver,
  useApartmentsControllerGetById,
  useApartmentsControllerRemove,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import { usePageTitle } from '../../components/AppHeader';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { apartmentStatusLabels } from '../../lib/labels';
import ApartmentEditPopup from './ApartmentEditPopup';
import ApartmentOverview from './ApartmentOverview';
import ApartmentProfilePopup from './ApartmentProfilePopup';
import ApartmentRooms from './ApartmentRooms';
import MasterLeaseCard from './MasterLeaseCard';
import PreparationCosts from './PreparationCosts';
import ApartmentMetersPanel from './ApartmentMetersPanel';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { getErrorMessage } from '../../lib/format';

/** 公寓详情按评估、筹备和经营阶段组合信息。 */
export default function ApartmentDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'apartment:view');
  const canManage = hasPermission(user, 'apartment:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canManageRooms = hasPermission(user, 'room:manage');
  const canViewLedger = hasPermission(user, 'ledger:view');
  const queryClient = useQueryClient();
  const query = useApartmentsControllerGetById(id, {
    query: { enabled: canView },
  });
  const apartment = query.data?.data as
    import('@rental-hub/api-client').Apartment | undefined;
  const [period, setPeriod] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [editing, setEditing] = useState(false);
  const active = apartment?.status === 'DELIVERED';
  const preparing =
    apartment?.status === 'PENDING_DELIVERY' ||
    apartment?.status === 'DELIVERY_OVERDUE';
  const evaluating = apartment?.status === 'DRAFT';
  const terminated = apartment?.status === 'TERMINATED';
  const canEditMeters =
    canManage &&
    ['DRAFT', 'PENDING_DELIVERY', 'DELIVERY_OVERDUE', 'DELIVERED'].includes(
      apartment?.status ?? '',
    );
  const deliver = useApartmentsControllerDeliver({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '已确认公寓交付' });
        await queryClient.invalidateQueries({
          queryKey: getApartmentsControllerGetByIdQueryKey(id),
        });
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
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
  usePageTitle(apartment?.name ?? '公寓详情', '/apartments');

  return (
    <div className="page">
      {!canView ? (
        <p className="empty-hint">当前账号没有查看公寓的权限。</p>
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
                {active ? (
                  <ApartmentProfilePopup
                    apartment={apartment}
                    canManage={canManage}
                    onEdit={() => setEditing(true)}
                  />
                ) : (
                  <Section
                    title="公寓基本信息"
                    extra={
                      <div className="inline-actions">
                        <StatusTag
                          status={apartment.status}
                          label={apartmentStatusLabels[apartment.status]}
                        />
                        {canManage && (
                          <Button
                            size="small"
                            color="primary"
                            fill="none"
                            onClick={() => setEditing(true)}
                          >
                            编辑
                          </Button>
                        )}
                      </div>
                    }
                  >
                    <DescriptionList
                      items={[
                        { label: '公寓名称', value: apartment.name },
                        { label: '地址', value: apartment.address },
                        {
                          label: '房间数量',
                          value: `${apartment.rooms?.length ?? 0} 间`,
                        },
                        {
                          label: '水电收费方式',
                          value:
                            apartment.pricingMode ===
                            'UTILITY_MARGIN_AND_MANAGEMENT_FEE'
                              ? '管理费和水电差价'
                              : apartment.pricingMode === 'UTILITY_MARGIN'
                                ? '仅收水电差价'
                                : '仅收管理费',
                        },
                      ]}
                    />
                  </Section>
                )}
                {active && canViewLedger && (
                  <ApartmentOverview
                    apartmentId={id}
                    period={period}
                    onPeriodChange={setPeriod}
                  />
                )}
                {preparing && (
                  <>
                    <PreparationCosts apartmentId={id} />
                    {canManage && (
                      <Button
                        block
                        color="primary"
                        loading={deliver.isPending}
                        disabled={deliver.isPending}
                        onClick={async () => {
                          if (
                            await Dialog.confirm({
                              content: '确认该公寓已实际交付？',
                            })
                          ) {
                            deliver.mutate({ id });
                          }
                        }}
                      >
                        确认实际交付
                      </Button>
                    )}
                  </>
                )}
                {(evaluating || preparing || active || terminated) && (
                  <MasterLeaseCard apartmentId={id} />
                )}
                {(active || preparing || evaluating || terminated) && (
                  <ApartmentRooms
                    apartmentId={id}
                    mode={
                      evaluating
                        ? 'evaluating'
                        : preparing
                          ? 'preparing'
                          : terminated
                            ? 'terminated'
                            : 'operating'
                    }
                    canView={canViewRooms}
                    onChanged={() => void query.refetch()}
                    canManage={canManageRooms}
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
                {canManage && (
                  <Section title="公寓管理">
                    <Button
                      block
                      color="danger"
                      fill="outline"
                      loading={remove.isPending}
                      disabled={remove.isPending}
                      onClick={async () => {
                        if (
                          await Dialog.confirm({
                            content:
                              '确认删除该公寓？存在待首款或生效租约时，后端会拒绝删除。',
                          })
                        )
                          remove.mutate({ id });
                      }}
                    >
                      删除公寓
                    </Button>
                  </Section>
                )}
                <ApartmentMetersPanel
                  apartmentId={id}
                  rooms={apartment.rooms ?? []}
                  canView={canView}
                  canManage={canManage}
                  canCreate={canEditMeters}
                />
              </>
            )}
          </AsyncContent>
        </>
      )}
    </div>
  );
}
