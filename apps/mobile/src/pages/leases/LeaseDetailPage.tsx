import { Button } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useBillsControllerList,
  useCheckoutsControllerList,
  useLeasesControllerGetById,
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
import { formatDate, formatMoney } from '../../lib/format';
import BillDetailPopup from '../bills/BillDetailPopup';
import LeaseEditPopup from './LeaseEditPopup';
import LeaseTerminatePopup from './LeaseTerminatePopup';
import LeaseTransferPopup from './LeaseTransferPopup';

type Action = 'edit' | 'terminate' | 'transfer' | null;

/** 合同详情集中展示条款、账单与未完成合同的操作。 */
export default function LeaseDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [action, setAction] = useState<Action>(null);
  const [billId, setBillId] = useState<string | null>(null);
  const query = useLeasesControllerGetById(id);
  const billsQuery = useBillsControllerList({ leaseId: id, pageSize: 100 });
  const lease = query.data?.data as
    import('@rental-hub/api-client').LeaseDetailResponseDto | undefined;
  const checkoutsQuery = useCheckoutsControllerList(
    { status: 'INSPECTED', pageSize: 100 },
    { query: { enabled: lease?.status === 'TERMINATING' } },
  );
  const pendingCheckout = checkoutsQuery.data?.data.items.find(
    (checkout) => checkout.leaseId === id,
  );
  const bills = billsQuery.data?.data.items ?? [];
  const manageable = lease?.status === 'ACTIVE' || lease?.status === 'EXPIRED';
  usePageTitle(lease ? `合同 ${lease.ref}` : '合同详情', '/leases');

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
                  { label: '管理费', value: formatMoney(lease.managementFee) },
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
                    value: lease.autoRenew ? '开启' : '关闭',
                  },
                ]}
              />
            </Section>
            {manageable && (
              <Section title="合同办理">
                <div className="inline-actions">
                  <Button color="primary" onClick={() => setAction('edit')}>
                    变更合同
                  </Button>
                  <Button
                    color="primary"
                    fill="outline"
                    onClick={() => setAction('transfer')}
                  >
                    换房
                  </Button>
                  <Button
                    color="danger"
                    fill="outline"
                    onClick={() => setAction('terminate')}
                  >
                    退租
                  </Button>
                </div>
              </Section>
            )}
            {lease.status === 'TERMINATING' && (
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
            <Section
              title="租约账单"
              extra={<span className="metric-label">{bills.length} 期</span>}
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
            </Section>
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
      {lease && (
        <>
          <LeaseEditPopup
            lease={lease}
            visible={action === 'edit'}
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
