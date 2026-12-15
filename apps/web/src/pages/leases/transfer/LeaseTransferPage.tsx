import { useState } from 'react';
import usePageBack from '../../../hooks/usePageBack';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Dialog, Toast } from 'antd-mobile';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../../lib/businessRoutes';
import {
  useRoomsControllerGetById,
  useLeaseTransferControllerCancel,
  useLeasesControllerGetById,
} from '@rental-hub/api-client';
import Form from '../../../components/Form';
import { useAuth } from '../../../auth/AuthContext';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { hasPermission } from '../../../lib/permissions';
import { businessToday, getErrorMessage } from '../../../lib/format';
import LeaseTransferPlanForm from './LeaseTransferPlanForm';
import { canChangeLease } from '../lease';
import LeaseTransferForm from './LeaseTransferForm';
import TransferSourceField from './TransferSourceField';
import styles from './LeaseTransfer.module.css';

/** 从租约工作台办理换房，直接打开时也复核可办理状态。 */
export default function LeaseTransferPage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useBusinessNavigate();
  const goBack = usePageBack();
  const entryLeaseId = params.get('leaseId')?.trim();
  const selected = location.state as { leaseId?: string } | null;
  const id = entryLeaseId || selected?.leaseId || '';
  const { user, apartment } = useAuth();
  const client = useQueryClient();
  const allowed = ['lease:view', 'lease:manage', 'room:view'].every(
    (permission) => hasPermission(user, permission),
  );
  const [changing, setChanging] = useState(false);
  const query = useLeasesControllerGetById(id, {
    query: { enabled: allowed && !!id },
  });
  const lease = query.data?.data || undefined;
  const handoverDate = lease?.plannedTransferDate;
  const targetId = lease?.plannedTransferRoomId;
  const target = useRoomsControllerGetById(targetId || '', {
    query: { enabled: allowed && !!targetId },
  });
  const cancel = useLeaseTransferControllerCancel({
    mutation: {
      onSuccess: async () => {
        Toast.show('已取消换房计划');
        goBack(`/leases/${id}`);
        await client.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const eligible =
    allowed && lease && !lease.checkoutPlan && canChangeLease(lease);
  function selectLease(leaseId: string) {
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: { leaseId } },
    );
  }

  async function cancelPlan() {
    if (
      await Dialog.confirm({
        content: '确认取消这次换房计划？',
        confirmText: '取消计划',
        cancelText: '返回',
      })
    )
      cancel.mutate({ id });
  }

  const sourceField =
    entryLeaseId && lease ? (
      <Form.Item label="旧房间">
        <span>
          {[
            !apartment && lease.room?.apartment?.name,
            lease.room?.roomNo,
            lease.tenant?.name,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </Form.Item>
    ) : (
      <TransferSourceField lease={lease} onSelect={selectLease} />
    );

  return (
    <DetailPageLayout
      desktopDrawer
      title={handoverDate ? '换房结算' : '登记换房计划'}
      back={
        entryLeaseId ? `/leases/${encodeURIComponent(entryLeaseId)}` : '/leases'
      }
    >
      {allowed && !id ? (
        <section className="task-form-card card-frame">
          <Form>{sourceField}</Form>
        </section>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!eligible}
          emptyDescription={
            allowed ? '当前租约无法办理换房。' : '当前账号没有办理换房的权限。'
          }
          onRetry={() => void query.refetch()}
        >
          {eligible &&
            (handoverDate && targetId && !changing ? (
              <>
                <section className={`card-frame ${styles.panel} p-4`}>
                  <h2>待换房 · {handoverDate}</h2>
                  {lease.planNote && <p>{lease.planNote}</p>}
                  {lease.rentChanges?.some(
                    (c) => !c.cancelledAt && c.effectiveDate > handoverDate,
                  ) && (
                    <p className="meta-text">
                      交接日后的变更不会自动转入新约，请重新核对条款。
                    </p>
                  )}
                  <Button
                    size="small"
                    fill="outline"
                    onClick={() => setChanging(true)}
                  >
                    修改计划
                  </Button>
                  <p>
                    {[
                      !apartment && lease.room?.apartment?.name,
                      lease.room?.roomNo,
                    ]
                      .filter(Boolean)
                      .join(' ')}{' '}
                    →{' '}
                    {target.data?.data
                      ? [
                          !apartment && target.data.data.apartment?.name,
                          target.data.data.roomNo,
                        ]
                          .filter(Boolean)
                          .join(' ')
                      : '目标房间'}
                  </p>
                  {target.isError && (
                    <Button size="small" onClick={() => void target.refetch()}>
                      重新加载目标房间
                    </Button>
                  )}
                  <Button
                    size="small"
                    fill="outline"
                    disabled={cancel.isPending}
                    loading={cancel.isPending}
                    onClick={() => void cancelPlan()}
                  >
                    取消换房计划
                  </Button>
                </section>
                {handoverDate <= businessToday() && (
                  <LeaseTransferForm
                    key={id + handoverDate + targetId}
                    lease={{ ...lease, ...lease.transferDefaults }}
                    newStartDate={handoverDate}
                    selectedRoomId={targetId}
                  />
                )}
              </>
            ) : (
              <LeaseTransferPlanForm
                key={id}
                lease={lease}
                onSaved={() => setChanging(false)}
                sourceField={
                  <>
                    {sourceField}
                    {changing && (
                      <Button
                        size="small"
                        fill="none"
                        onClick={() => setChanging(false)}
                      >
                        返回原计划
                      </Button>
                    )}
                  </>
                }
              />
            ))}
        </AsyncContent>
      )}
    </DetailPageLayout>
  );
}
