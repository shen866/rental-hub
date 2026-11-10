import { Button } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useNavigate, useParams } from 'react-router-dom';
import { useCheckoutsControllerGetById } from '@rental-hub/api-client';
import type { Checkout, Settlement } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { usePageTitle } from '../../components/AppHeader';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { checkoutStatusLabels } from '../../lib/labels';
import { formatDate, formatMoney } from '../../lib/format';
import CheckoutSettleForm from './CheckoutSettleForm';

type CheckoutDetail = Checkout & { settlement?: Settlement | null };

function formatSettlementNet(value?: number | null) {
  if (value == null) return '—';
  if (value > 0) return `净补收 ${formatMoney(value)}`;
  if (value < 0) return `净退付 ${formatMoney(Math.abs(value))}`;
  return '两清';
}

/** 待结算验收单详情及租客侧现场结算入口。 */
export default function CheckoutDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const query = useCheckoutsControllerGetById(id);
  const checkout = query.data?.data as unknown as CheckoutDetail | undefined;
  const lease = checkout?.lease;
  const canSettle =
    checkout?.status === 'INSPECTED' && Boolean(checkout.leaseId);
  usePageTitle(
    '退租结算',
    checkout?.leaseId ? `/leases/${checkout.leaseId}` : '/',
  );

  return (
    <div className="page">
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!checkout}
        onRetry={() => void query.refetch()}
      >
        {checkout && (
          <>
            <Section
              title="验收单信息"
              extra={
                <StatusTag
                  status={checkout.status}
                  label={
                    checkoutStatusLabels[checkout.status] ?? checkout.status
                  }
                />
              }
            >
              <DescriptionList
                items={[
                  { label: '租客', value: lease?.tenant?.name ?? '—' },
                  {
                    label: '房间',
                    value: lease
                      ? `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''}`
                      : (checkout.masterLease?.apartment?.name ?? '—'),
                  },
                  {
                    label: '退租日期',
                    value: formatDate(checkout.terminateDate),
                  },
                  { label: '合同编号', value: lease?.ref ?? '—' },
                  { label: '每期租金', value: formatMoney(lease?.rentAmount) },
                  {
                    label: '房租 / 钥匙押金',
                    value: `${formatMoney(lease?.depositAmount)} / ${formatMoney(lease?.keyDepositAmount)}`,
                  },
                  {
                    label: '水费 / 电费单价',
                    value: `${formatMoney(lease?.waterUnitPrice)} / ${formatMoney(lease?.powerUnitPrice)}`,
                  },
                  {
                    label: '验收说明',
                    value: checkout.inspectionNote || '—',
                  },
                ]}
              />
            </Section>
            {canSettle && checkout.leaseId ? (
              <Section title="办理退租结算">
                <p className="popup-subtitle">
                  请先结清历史周期账单，再录入验收事实和本次轧差收付。提交后合同终止、房间释放，并生成结算账单。
                </p>
                <CheckoutSettleForm
                  checkoutId={checkout.id}
                  leaseId={checkout.leaseId}
                  initialValues={checkout}
                />
              </Section>
            ) : (
              <Section title="结算结果">
                {checkout.status === 'INSPECTED' && !checkout.leaseId ? (
                  <p className="empty-hint">
                    房东侧退房在拿房合同终止时一步完成结算，无需在此办理租客退租结算。
                  </p>
                ) : (
                  <DescriptionList
                    items={[
                      {
                        label: '验收单状态',
                        value:
                          checkoutStatusLabels[checkout.status] ??
                          checkout.status,
                      },
                      {
                        label: '轧差结果',
                        value: formatSettlementNet(
                          checkout.settlement?.settlementNetAmount,
                        ),
                      },
                      {
                        label: '损坏扣款',
                        value: formatMoney(checkout.damageDeduction),
                      },
                      {
                        label: '结算账单',
                        value: checkout.settlementBillId ?? '—',
                      },
                    ]}
                  />
                )}
              </Section>
            )}
            {!canSettle && checkout.leaseId && (
              <Button
                block
                color="primary"
                fill="outline"
                onClick={() =>
                  void navigate(`/leases/${checkout.leaseId}`, {
                    replace: true,
                  })
                }
              >
                查看合同 <RightOutline />
              </Button>
            )}
          </>
        )}
      </AsyncContent>
    </div>
  );
}
