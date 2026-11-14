import { Button, Collapse, Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useBillsControllerList,
  useCheckoutsControllerList,
  useLeasesControllerGetById,
  useLeasesControllerVoid,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import { usePageTitle } from '../../components/AppHeader';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import {
  billStatusLabels,
  leaseStatusLabels,
  rentCycleLabels,
} from '../../lib/labels';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import BillDetailPopup from '../bills/BillDetailPopup';
import LeaseEditPopup from './LeaseEditPopup';
import LeaseRenewPopup from './LeaseRenewPopup';
import LeaseTerminatePopup from './LeaseTerminatePopup';
import LeaseTransferPopup from './LeaseTransferPopup';
import LeaseContractsSection from './LeaseContractsSection';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { getErrorMessage } from '../../lib/format';

type Action = 'edit' | 'renew' | 'terminate' | 'transfer' | null;

const depositStatusLabels: Record<string, string> = {
  UNPAID: '未收',
  PARTIAL: '部分收付',
  PAID: '已收付',
  REFUNDED: '已退还',
  DEDUCTED: '已抵扣',
};

/** 合同详情集中展示条款、账单与未完成合同的操作。 */
export default function LeaseDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canVoid = hasPermission(user, 'contract:void');
  const canViewBills = hasPermission(user, 'bill:view');
  const [action, setAction] = useState<Action>(null);
  const [billId, setBillId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const query = useLeasesControllerGetById(id, {
    query: { enabled: canView },
  });
  const billsQuery = useBillsControllerList(
    { leaseId: id, page: 1, pageSize: 5 },
    { query: { enabled: canViewBills } },
  );
  const lease = query.data?.data as
    import('@rental-hub/api-client').LeaseDetailResponseDto | undefined;
  const voidLease = useLeasesControllerVoid({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '租约已作废' });
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const checkoutsQuery = useCheckoutsControllerList(
    { status: 'INSPECTED', pageSize: 100 },
    { query: { enabled: canView && lease?.status === 'TERMINATING' } },
  );
  const pendingCheckout = checkoutsQuery.data?.data.items.find(
    (checkout) => checkout.leaseId === id,
  );
  const bills = billsQuery.data?.data.items ?? [];
  const canUpdate = lease?.status === 'ACTIVE';
  const canRenewOrTerminate =
    lease?.status === 'ACTIVE' || lease?.status === 'EXPIRED';
  const isOpenEnded = !lease?.endDate;
  usePageTitle(lease ? `合同 ${lease.ref}` : '合同详情', '/leases');

  if (!canView) {
    return (
      <div className="page">
        <Section title="合同详情">
          <p className="empty-hint">当前账号没有查看租约的权限。</p>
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
              title="租约详情"
              extra={
                <StatusTag
                  status={lease.status}
                  label={leaseStatusLabels[lease.status]}
                />
              }
            >
              <DescriptionList
                items={[
                  { label: '租约编号', value: lease.ref },
                  {
                    label: '租客',
                    value: `${lease.tenant?.name ?? '—'} ${lease.tenant?.phone ?? ''}`,
                  },
                  {
                    label: '房间',
                    value: `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''}`,
                  },
                  {
                    label: '租期',
                    value: `${formatDate(lease.startDate)} 至 ${lease.endDate ? formatDate(lease.endDate) : '不定期'}`,
                  },
                  {
                    label: '付款周期',
                    value: rentCycleLabels[lease.rentCycle] ?? lease.rentCycle,
                  },
                  { label: '每期租金', value: formatMoney(lease.rentAmount) },
                  { label: '每月付款日', value: `${lease.paymentDay} 日` },
                ]}
              />
              <Collapse>
                <Collapse.Panel key="terms" title="查看完整租约条款">
                  <DescriptionList
                    items={[
                      {
                        label: '管理费',
                        value: formatMoney(lease.managementFee),
                      },
                      {
                        label: '房租 / 钥匙押金',
                        value: `${formatMoney(lease.depositAmount)} / ${formatMoney(lease.keyDepositAmount)}`,
                      },
                      {
                        label: '水费 / 电费单价',
                        value: `${formatMoney(lease.waterUnitPrice)} / ${formatMoney(lease.powerUnitPrice)}`,
                      },
                      {
                        label: '自动续租',
                        value: lease.endDate
                          ? lease.autoRenew
                            ? '开启'
                            : '关闭'
                          : `续租中（不定期）${lease.originalEndDate ? ` · 原结束日 ${formatDate(lease.originalEndDate)}` : ''}`,
                      },
                      {
                        label: '退租时间',
                        value: formatDate(lease.terminatedAt),
                      },
                      { label: '备注', value: lease.note || '—' },
                    ]}
                  />
                </Collapse.Panel>
              </Collapse>
            </Section>
            {lease.fees.length > 0 && (
              <Section title="附加费">
                <div className="record-list">
                  {lease.fees.map((fee) => (
                    <div className="record-row record-row-main" key={fee.id}>
                      <span>{fee.name}</span>
                      <strong>{formatMoney(fee.amount)} / 期</strong>
                    </div>
                  ))}
                </div>
              </Section>
            )}
            {lease.deposits.length > 0 && (
              <Section title="押金明细">
                <div className="record-list">
                  {lease.deposits.map((deposit) => (
                    <article className="record-row" key={deposit.id}>
                      <div className="record-row-main">
                        <strong>
                          {deposit.type === 'KEY' ? '钥匙押金' : '房间押金'}
                        </strong>
                        <StatusTag
                          status={deposit.status}
                          label={
                            depositStatusLabels[deposit.status] ??
                            deposit.status
                          }
                        />
                      </div>
                      <div className="record-row-description">
                        应收 {formatMoney(deposit.amount)} · 已收{' '}
                        {formatMoney(deposit.paidAmount)} · 已退{' '}
                        {formatMoney(deposit.refundedAmount)} · 已抵{' '}
                        {formatMoney(deposit.deductedAmount)}
                      </div>
                      {deposit.transactions.map((transaction) => (
                        <div
                          className="record-row-description"
                          key={transaction.id}
                        >
                          {transaction.type === 'CHARGE'
                            ? '收取'
                            : transaction.type === 'REFUND'
                              ? '退还'
                              : '抵扣'}{' '}
                          {formatMoney(transaction.amount)} ·{' '}
                          {formatDateTime(transaction.createdAt)}
                          {transaction.note ? ` · ${transaction.note}` : ''}
                        </div>
                      ))}
                    </article>
                  ))}
                </div>
              </Section>
            )}
            {canManage && canRenewOrTerminate && (
              <Section title="合同办理">
                <div className="inline-actions">
                  {canUpdate && (
                    <Button color="primary" onClick={() => setAction('edit')}>
                      变更合同
                    </Button>
                  )}
                  {isOpenEnded ? (
                    <Button disabled>续租</Button>
                  ) : (
                    <Button
                      color="primary"
                      fill="outline"
                      onClick={() => setAction('renew')}
                    >
                      续租
                    </Button>
                  )}
                  {canViewRooms && (
                    <Button
                      color="primary"
                      fill="outline"
                      onClick={() => setAction('transfer')}
                    >
                      换房
                    </Button>
                  )}
                  <Button
                    color="danger"
                    fill="outline"
                    onClick={() => setAction('terminate')}
                  >
                    退租
                  </Button>
                </div>
                {!canViewRooms && (
                  <p className="empty-hint">换房办理还需要房间查看权限。</p>
                )}
              </Section>
            )}
            {canManage && lease.status === 'TERMINATING' && (
              <Section title="退租进度">
                <p className="empty-hint">
                  退租已发起，当前合同等待验收结算。结算完成后将自动更新合同与房间状态。
                </p>
                <Button
                  block
                  color="primary"
                  loading={checkoutsQuery.isLoading}
                  onClick={() => {
                    if (pendingCheckout) {
                      void navigate(`/checkouts/${pendingCheckout.id}`);
                    } else {
                      void checkoutsQuery.refetch();
                    }
                  }}
                >
                  {pendingCheckout ? '办理退租结算' : '重新加载待结算验收单'}
                </Button>
              </Section>
            )}
            {canVoid && ['DRAFT', 'PENDING_PAYMENT'].includes(lease.status) && (
              <Section title="合同管理">
                <Button
                  block
                  color="danger"
                  fill="outline"
                  loading={voidLease.isPending}
                  disabled={voidLease.isPending}
                  onClick={async () => {
                    if (
                      await Dialog.confirm({
                        title: '作废这份租约？',
                        content: '作废后租约和首期账单将保留审计记录。',
                      })
                    ) {
                      voidLease.mutate({ id: lease.id });
                    }
                  }}
                >
                  作废租约
                </Button>
              </Section>
            )}
            <LeaseContractsSection
              leaseId={lease.id}
              contracts={lease.contracts}
              canManage={canManage}
            />
            {canViewBills && (
              <Section
                title="租约账单"
                extra={
                  <span className="metric-label">
                    {billsQuery.data?.data.total ?? 0} 期
                  </span>
                }
              >
                <AsyncContent
                  loading={billsQuery.isLoading}
                  error={billsQuery.error}
                  empty={!bills.length}
                  onRetry={() => void billsQuery.refetch()}
                >
                  <div className="record-list">
                    {bills.map((bill) => (
                      <button
                        className="record-row record-row-main full-width"
                        key={bill.id}
                        onClick={() => setBillId(bill.id)}
                      >
                        <div>
                          <div className="record-row-title">
                            {bill.name ?? bill.ref}
                          </div>
                          <div className="record-row-description">
                            {formatDate(bill.dueDate)} ·{' '}
                            {billStatusLabels[bill.status]}
                          </div>
                        </div>
                        <strong>{formatMoney(bill.totalAmount)}</strong>
                      </button>
                    ))}
                  </div>
                </AsyncContent>
                {(billsQuery.data?.data.total ?? 0) > bills.length && (
                  <Button
                    block
                    fill="outline"
                    onClick={() => void navigate(`/bills?leaseId=${lease.id}`)}
                  >
                    查看该租约全部账单
                  </Button>
                )}
              </Section>
            )}
            {canViewBills && (
              <Section title="抄表记录">
                <p className="empty-hint">
                  可查看该租约关联的水电抄表任务、历史读数与更正记录。
                </p>
                <Button
                  block
                  fill="outline"
                  onClick={() =>
                    void navigate(`/meter-readings?leaseId=${lease.id}`)
                  }
                >
                  查看该租约抄表记录
                </Button>
              </Section>
            )}
            {lease.amendments.length > 0 && (
              <Section title="合同变更记录">
                <div className="record-list">
                  {lease.amendments.map((item) => (
                    <div className="record-row" key={item.id}>
                      <div className="record-row-title">
                        {formatDate(item.createdAt)}
                      </div>
                      <div className="record-row-description">
                        合同条款已变更，历史版本已保留。
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            )}
          </>
        )}
      </AsyncContent>
      {lease && canManage && (
        <>
          <LeaseEditPopup
            lease={lease}
            visible={action === 'edit'}
            onClose={() => setAction(null)}
          />
          <LeaseRenewPopup
            lease={lease}
            visible={action === 'renew'}
            onClose={() => setAction(null)}
          />
          <LeaseTerminatePopup
            lease={lease}
            visible={action === 'terminate'}
            onClose={() => setAction(null)}
          />
          <LeaseTransferPopup
            lease={lease}
            visible={action === 'transfer'}
            onClose={() => setAction(null)}
          />
        </>
      )}
      <BillDetailPopup billId={billId} onClose={() => setBillId(null)} />
    </div>
  );
}
