import { Button, Collapse, Dialog, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useExpensesControllerList,
  useMasterLeasesControllerActivate,
  useMasterLeasesControllerGetById,
  useMasterLeasesControllerVoid,
} from '@rental-hub/api-client';
import type { MasterLease } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import EntityCard from '../../components/EntityCard';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { usePageTitle } from '../../components/AppHeader';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import {
  businessToday,
  formatDate,
  formatMoney,
  getErrorMessage,
} from '../../lib/format';
import { rentCycleLabels } from '../../lib/labels';
import LandlordDepositSummary from '../apartments/LandlordDepositSummary';
import MasterLeaseRenewPopup from '../apartments/MasterLeaseRenewPopup';
import MasterLeaseTerminationPopup from '../apartments/MasterLeaseTerminationPopup';

const statusLabels: Record<string, string> = {
  DRAFT: '草稿',
  ACTIVE: '履约中',
  EXPIRED: '已到期',
  TERMINATING: '清退中',
  RENEWED: '已续租',
  TERMINATED: '已终止',
  VOID: '已作废',
};

function formatEscalations(lease: MasterLease) {
  if (!lease.escalations?.length) return '无';
  return [...lease.escalations]
    .sort((left, right) => left.startCycle - right.startCycle)
    .map((step) =>
      step.type === 'RATE'
        ? `第 ${step.startCycle} 期起 +${step.value * 100}%`
        : `第 ${step.startCycle} 期起 +${formatMoney(step.value)}`,
    )
    .join('；');
}

/** 展示单份拿房合同条款、押金及关联应付记录。 */
export default function MasterLeaseDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [renewVisible, setRenewVisible] = useState(false);
  const [terminateVisible, setTerminateVisible] = useState(false);
  const { user } = useAuth();
  const canView = hasPermission(user, 'master_lease:view');
  const canManage = hasPermission(user, 'master_lease:manage');
  const canVoid = hasPermission(user, 'contract:void');
  const canViewExpenses = hasPermission(user, 'expense:view');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const query = useMasterLeasesControllerGetById(id, {
    query: { enabled: canView },
  });
  const expenseQuery = useExpensesControllerList(
    { masterLeaseId: id, page: 1, pageSize: 5 },
    { query: { enabled: canView && canViewExpenses } },
  );
  const lease = query.data?.data;
  const canActivate = Boolean(
    lease && lease.status === 'DRAFT' && lease.startDate <= businessToday(),
  );
  const refresh = async () => {
    await queryClient.invalidateQueries();
  };
  const activate = useMasterLeasesControllerActivate({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '合同已激活' });
        await refresh();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const voidContract = useMasterLeasesControllerVoid({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '草稿合同已作废' });
        await refresh();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  usePageTitle(
    lease ? `拿房合同 · ${lease.apartment?.name ?? ''}` : '拿房合同详情',
    '/master-leases',
  );

  if (!canView) {
    return (
      <div className="page">
        <Section title="拿房合同详情">
          <p className="empty-hint">当前账号没有查看拿房合同的权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!lease}
        onRetry={() => void query.refetch()}
      >
        {lease && (
          <>
            <Section
              title="合同条款"
              extra={
                <StatusTag
                  status={lease.status}
                  label={statusLabels[lease.status] ?? lease.status}
                />
              }
            >
              <DescriptionList
                items={[
                  { label: '公寓', value: lease.apartment?.name ?? '—' },
                  { label: '房东', value: lease.landlord?.name ?? '—' },
                  {
                    label: '合同起止',
                    value: `${formatDate(lease.startDate)} 至 ${formatDate(lease.endDate)}`,
                  },
                  {
                    label: '租金周期',
                    value: rentCycleLabels[lease.rentCycle] ?? lease.rentCycle,
                  },
                  { label: '每期租金', value: formatMoney(lease.rentAmount) },
                  { label: '每月付款日', value: `${lease.paymentDay} 日` },
                ]}
              />
              <Collapse>
                <Collapse.Panel key="terms" title="查看完整合同条款">
                  <DescriptionList
                    items={[
                      {
                        label: '付房东押金',
                        value: formatMoney(lease.depositAmount),
                      },
                      {
                        label: '水电结算方式',
                        value:
                          lease.utilityBillingMode === 'LANDLORD_BILL'
                            ? '按房东账单'
                            : '按总表读数',
                      },
                      ...(lease.utilityBillingMode === 'LANDLORD_BILL'
                        ? []
                        : [
                            {
                              label: '总表水价',
                              value: `${formatMoney(lease.waterUnitPrice)} / 吨`,
                            },
                            {
                              label: '总表电价',
                              value: `${formatMoney(lease.powerUnitPrice)} / 度`,
                            },
                          ]),
                      {
                        label: '起收租日期',
                        value: formatDate(
                          lease.rentStartDate ?? lease.startDate,
                        ),
                      },
                      {
                        label: '约定交付日',
                        value: formatDate(
                          lease.deliveryDate ?? lease.startDate,
                        ),
                      },
                      {
                        label: '实际交付时间',
                        value: formatDate(lease.deliveredAt),
                      },
                      { label: '递增档位', value: formatEscalations(lease) },
                      {
                        label: '终止时间',
                        value: formatDate(lease.terminatedAt),
                      },
                    ]}
                  />
                </Collapse.Panel>
              </Collapse>
              <div className="inline-actions popup-section">
                {canViewApartments && (
                  <Button
                    color="primary"
                    onClick={() =>
                      void navigate(`/apartments/${lease.apartmentId}`)
                    }
                  >
                    打开公寓合同办理
                  </Button>
                )}
                <Button
                  fill="outline"
                  onClick={() =>
                    void navigate(`/meter-readings?masterLeaseId=${lease.id}`)
                  }
                >
                  查看总表抄表
                </Button>
                {canViewExpenses && (
                  <Button
                    fill="outline"
                    onClick={() =>
                      void navigate(`/expenses?masterLeaseId=${lease.id}`)
                    }
                  >
                    查看全部应付
                  </Button>
                )}
              </div>
            </Section>
            {lease.status === 'DRAFT' && (canManage || canVoid) && (
              <Section title="草稿办理">
                {canManage && !canActivate && (
                  <p className="empty-hint">合同将在生效日自动激活</p>
                )}
                <div className="inline-actions">
                  {canManage && canActivate && (
                    <Button
                      color="primary"
                      loading={activate.isPending}
                      disabled={activate.isPending || voidContract.isPending}
                      onClick={() => activate.mutate({ id: lease.id })}
                    >
                      激活合同
                    </Button>
                  )}
                  {canVoid && (
                    <Button
                      color="danger"
                      fill="outline"
                      loading={voidContract.isPending}
                      disabled={voidContract.isPending || activate.isPending}
                      onClick={async () => {
                        if (
                          await Dialog.confirm({
                            content: '确认作废该草稿拿房合同？',
                          })
                        )
                          voidContract.mutate({ id: lease.id });
                      }}
                    >
                      作废草稿
                    </Button>
                  )}
                </div>
              </Section>
            )}
            {canManage &&
              ['ACTIVE', 'EXPIRED', 'TERMINATING'].includes(lease.status) && (
                <Section title="合同办理">
                  <div className="inline-actions">
                    {lease.status !== 'TERMINATING' ? (
                      <>
                        <Button
                          color="primary"
                          onClick={() => setRenewVisible(true)}
                        >
                          续租
                        </Button>
                        <Button
                          color="danger"
                          fill="outline"
                          onClick={() => setTerminateVisible(true)}
                        >
                          退房 / 强制清退
                        </Button>
                      </>
                    ) : (
                      <Button
                        color="danger"
                        fill="outline"
                        onClick={() => setTerminateVisible(true)}
                      >
                        查看清退进度
                      </Button>
                    )}
                  </div>
                </Section>
              )}
            {lease.depositAmount > 0 &&
              lease.status !== 'DRAFT' &&
              lease.status !== 'VOID' && (
                <LandlordDepositSummary masterLeaseId={lease.id} />
              )}
            {canViewExpenses && (
              <Section title="最近应付记录">
                <AsyncContent
                  loading={expenseQuery.isLoading}
                  error={expenseQuery.error}
                  empty={!expenseQuery.data?.data.items.length}
                  onRetry={() => void expenseQuery.refetch()}
                >
                  <div className="record-list">
                    {(expenseQuery.data?.data.items ?? []).map((expense) => (
                      <EntityCard
                        key={expense.id}
                        title={
                          expense.expenseCategory ?? expense.payee ?? '应付费用'
                        }
                        subtitle={`${formatDate(expense.dueDate)} · ${expense.status}`}
                        ariaLabel={`应付 ${expense.expenseCategory ?? expense.payee ?? ''}`}
                        onClick={() =>
                          void navigate(`/expenses?masterLeaseId=${lease.id}`)
                        }
                      >
                        <div className="record-row-description">
                          应付 {formatMoney(expense.totalAmount)} · 已付{' '}
                          {formatMoney(expense.paidAmount)}
                        </div>
                      </EntityCard>
                    ))}
                  </div>
                </AsyncContent>
              </Section>
            )}
            {canManage && ['ACTIVE', 'EXPIRED'].includes(lease.status) && (
              <MasterLeaseRenewPopup
                lease={lease}
                visible={renewVisible}
                onClose={() => setRenewVisible(false)}
                onSuccess={refresh}
              />
            )}
            {canManage &&
              ['ACTIVE', 'EXPIRED', 'TERMINATING'].includes(lease.status) && (
                <MasterLeaseTerminationPopup
                  lease={lease}
                  visible={terminateVisible || lease.status === 'TERMINATING'}
                  onClose={() => setTerminateVisible(false)}
                  canView
                  onSuccess={refresh}
                />
              )}
          </>
        )}
      </AsyncContent>
    </div>
  );
}
