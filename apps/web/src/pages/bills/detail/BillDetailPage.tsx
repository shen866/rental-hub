import { Button, Card, List, NavBar, Tag } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBillsControllerStatement } from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import usePageBack from '../../../hooks/usePageBack';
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
  const navigate = useNavigate();
  const { user } = useAuth();
  const back = usePageBack();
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
    <div className="flex flex-col gap-(--section-gap)">
      <header className="page-header bg-surface [font-weight:650]">
        <NavBar
          className="[--height:var(--page-header-nav-height)]"
          onBack={() => back('/bills')}
        >
          <h1>账单详情</h1>
        </NavBar>
      </header>
      {canView ? (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!bill}
          onRetry={() => void query.refetch()}
        >
          {bill && (
            <div className="scope-statement-view-detail max-w-190 my-0 mx-auto w-full grid gap-4">
              <section
                className="text-center [&_p]:[margin:14px_0_4px] [&_strong]:text-ui-total
                [&_strong]:[letter-spacing:-0.035em] [&_small]:block [&_small]:mt-1.5 p-4 border border-solid
                border-line rounded-ui-summary bg-surface text-ink shadow-ui-card"
              >
                {status && (
                  <Tag color={statementStatusColor(status)}>{status}</Tag>
                )}
                <p>{bill.refundAmount > 0 ? '待退金额' : '当前待收金额'}</p>
                <strong>
                  {formatMoney(bill.refundAmount || bill.collectibleAmount)}
                </strong>
                <small>应收截止日 {formatDate(bill.dueDate)}</small>
              </section>
              <Card>
                <div className="[&_small]:block [&_small]:mt-1.5 flex items-center gap-2.5 py-4 px-0 [&_small]:text-muted [&_small]:text-[13px]">
                  <span className="grid place-items-center flex-none w-10.5 h-10.5 rounded-[12px] bg-surface-success text-status-success font-bold">
                    {tenant.slice(0, 1)}
                  </span>
                  <div>
                    <strong>{tenant}</strong>
                    <small>
                      {[lease?.room?.apartment?.name, lease?.room?.roomNo]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                </div>
                <List className="card-full-width [:root_&]:[--border-top:none]">
                  {[
                    ['账单号', bill.ref],
                    ['出账时间', formatDateTime(bill.issuedAt)],
                    ['票面合计', formatMoney(bill.totalAmount)],
                    ['已收金额', formatMoney(bill.paidAmount)],
                    ...(bill.offsetAmount
                      ? [['减免 / 抵扣', formatMoney(bill.offsetAmount)]]
                      : []),
                    ...(bill.refundAmount && bill.collectibleAmount
                      ? [['当前待收', formatMoney(bill.collectibleAmount)]]
                      : []),
                  ].map(([label, value]) => (
                    <List.Item key={label} extra={value}>
                      {label}
                    </List.Item>
                  ))}
                </List>
              </Card>
              <StatementFees statement={bill} onSelect={setFeeId} />
              {fee && (
                <BillFeeDetails
                  key={fee.id}
                  billId={fee.id}
                  onSelectRelated={openRelatedFee}
                />
              )}
              {collect && (
                <footer
                  className="flex items-center gap-2.5 [padding:12px_0_max(12px,env(safe-area-inset-bottom))] bg-surface
                  [.scope-statement-view-detail>&]:sticky [.scope-statement-view-detail>&]:bottom-0
                  [.scope-statement-view-detail>&]:z-2
                  [.scope-statement-view-detail>&]:[border-top:1px_solid_var(--line)]
                  [.scope-statement-view-detail>&]:px-3 grid grid-flow-col auto-cols-fr"
                >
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
                </footer>
              )}
            </div>
          )}
        </AsyncContent>
      ) : (
        <p>当前账号没有查看账单的权限。</p>
      )}
    </div>
  );
}
