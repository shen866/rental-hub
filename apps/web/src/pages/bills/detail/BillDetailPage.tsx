import { Button, Card, Tag } from 'antd-mobile';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../../lib/businessRoutes';
import { useBillsControllerStatement } from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { formatDate, formatDateTime, formatMoney } from '../../../lib/format';
import StatementFees from './StatementFees';
import StatementCollectButton from '../StatementCollectButton';
import ShareBillPopup from '../ShareBillPopup';
import BillFeeDetails from './BillFeeDetails';
import { statementStatus, statementStatusColor } from '../statement-status';

/** 整单详情显示固定票面及实时余额，费用操作只加载当前账单的明细。 */
export default function BillDetailPage() {
  const { statementId = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const [sharing, setSharing] = useState(false);
  const [feeId, setFeeId] = useState(() => params.get('fee'));

  const canView = hasPermission(user, 'bill:view');
  const collect = hasPermission(user, 'payment:collect');
  const query = useBillsControllerStatement(statementId, {
    query: { enabled: canView && !!statementId },
  });
  const bill = query.data?.data;
  const fee = bill?.fees.find((f) => f.id === feeId);
  const lease = bill?.fees[0]?.lease;
  const tenant = lease?.tenant?.name || '租客';
  const status = bill && statementStatus(bill);

  function openRelatedFee(relatedStatementId: string, relatedFeeId: string) {
    if (relatedStatementId === statementId) {
      setFeeId(relatedFeeId);
    } else {
      const search = new URLSearchParams({ fee: relatedFeeId });
      void navigate({
        pathname: `/bills/${relatedStatementId}`,
        search: search.toString(),
      });
    }
  }

  return (
    <DetailPageLayout
      inShell
      title={
        lease?.room?.roomNo ? lease.room.roomNo + ' · 账单详情' : '账单详情'
      }
      back="/bills"
      footer={
        canView &&
        collect &&
        bill &&
        !query.isLoading &&
        !query.error && (
          <div className="mx-auto grid w-full max-w-190 grid-flow-col auto-cols-fr gap-2.5">
            <Button size="middle" block onClick={() => setSharing(true)}>
              分享账单
            </Button>
            <ShareBillPopup
              statement={bill}
              visible={sharing}
              onClose={() => setSharing(false)}
            />
            {bill.collectibleAmount > 0 && (
              <StatementCollectButton statement={bill} />
            )}
            {bill.recoverableAmount > 0 && (
              <Button
                size="middle"
                block
                onClick={() =>
                  void navigate(
                    `/leases/${bill.leaseId}/collect?purpose=recovery&statementId=${bill.id}`,
                  )
                }
              >
                登记追缴
              </Button>
            )}
          </div>
        )
      }
    >
      {canView ? (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!bill}
          onRetry={() => void query.refetch()}
        >
          {bill && (
            <div className="max-w-190 my-0 mx-auto w-full grid gap-4">
              <section
                className="text-center [&_p]:[margin:14px_0_4px] [&_strong]:text-ui-total
                [&_strong]:[letter-spacing:-0.035em] [&_small]:block [&_small]:mt-1.5 p-4 border border-solid
                border-line rounded-ui-summary bg-surface text-ink shadow-ui-card"
              >
                {status && (
                  <Tag color={statementStatusColor(status)}>{status}</Tag>
                )}
                <p>{bill.refundAmount > 0 ? '待退金额' : '当前待收金额'}</p>
                <strong
                  className={
                    bill.refundAmount > 0 ? 'text-expense' : 'text-income'
                  }
                >
                  {formatMoney(bill.refundAmount || bill.collectibleAmount)}
                </strong>
                <small>应收截止日 {formatDate(bill.dueDate)}</small>
                {bill.fees.some(
                  (fee) =>
                    fee.confirmation !== 'CONFIRMED' || fee.totalAmount == null,
                ) && (
                  <p className="rounded-lg bg-(--surface-warning) px-3 py-2 text-status-warning text-ui-secondary">
                    有费用金额待确认，请先核对下方费用明细。
                  </p>
                )}
              </section>
              <Card>
                <div className="[&_small]:block [&_small]:mt-1.5 flex items-center gap-2.5 py-4 px-0 [&_small]:text-muted [&_small]:text-[13px]">
                  <span className="grid place-items-center flex-none w-10.5 h-10.5 rounded-[12px] bg-surface-success text-status-success font-bold">
                    {tenant.slice(0, 1)}
                  </span>
                  <div>
                    <strong>{tenant}</strong>
                    <small>
                      {[lease?.room?.roomNo].filter(Boolean).join(' · ')}
                    </small>
                  </div>
                  {hasPermission(user, 'lease:view') && (
                    <Button
                      size="small"
                      className="ms-auto shrink-0"
                      onClick={() => void navigate('/leases/' + bill.leaseId)}
                    >
                      查看租约
                    </Button>
                  )}
                </div>
                <DescriptionList
                  layout="rows"
                  items={[
                    { label: '账单号', value: bill.ref },
                    { label: '出账时间', value: formatDateTime(bill.issuedAt) },
                    { label: '票面合计', value: formatMoney(bill.totalAmount) },
                    {
                      label: '已收金额',
                      valueClassName: 'text-income',
                      value: formatMoney(bill.paidAmount),
                    },
                    ...(bill.offsetAmount
                      ? [
                          {
                            label: '减免 / 抵扣',
                            value: formatMoney(bill.offsetAmount),
                          },
                        ]
                      : []),
                    ...(bill.refundAmount && bill.collectibleAmount
                      ? [
                          {
                            label: '当前待收',
                            value: formatMoney(bill.collectibleAmount),
                          },
                        ]
                      : []),
                  ]}
                />
              </Card>
              <StatementFees statement={bill} onSelect={setFeeId} />
              {fee && (
                <BillFeeDetails
                  key={fee.id}
                  billId={fee.id}
                  onSelectRelated={openRelatedFee}
                />
              )}
            </div>
          )}
        </AsyncContent>
      ) : (
        <p>当前账号没有查看账单的权限。</p>
      )}
    </DetailPageLayout>
  );
}
