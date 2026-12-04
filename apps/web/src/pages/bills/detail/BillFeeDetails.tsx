import { Tag } from 'antd-mobile';
import {
  billTitle,
  useBillsControllerGetById,
  useBillsControllerHistory,
} from '@rental-hub/api-client';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { mobileStatusColor } from '../../../lib/status-color';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import { billStatusLabels } from '../../../lib/labels';
import { formatDate, formatMoney } from '../../../lib/format';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import BillRelatedBills from './BillRelatedBills';
import { billDetailFields } from './bill-detail-fields';
import BillActions from './BillActions';
import BillDetailRecords from './BillDetailRecords';

/** 展示指定账单的明细、收款记录及当前可办理的操作。 */
export default function BillFeeDetails({ billId }: { billId: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'bill:view');
  const canManage = hasPermission(user, 'bill:manage');
  const canVoid = hasPermission(user, 'bill:void');
  const canWriteOff = hasPermission(user, 'bill:write_off');
  const [action, setAction] = useState<'meter' | 'refund' | null>(null);
  const detail = useBillsControllerGetById(billId, {
    query: { enabled: canView && Boolean(billId) },
  });
  const history = useBillsControllerHistory(billId, {
    query: { enabled: canView && Boolean(billId) },
  });
  const bill = detail.data?.data as
    import('@rental-hub/api-client').BillDetailResponseDto | undefined;
  const refund = bill && bill.totalAmount < 0;
  const showAvailable =
    bill && !['VOID', 'PAID', 'WRITTEN_OFF'].includes(bill.status);
  return (
    <>
      {canView ? (
        <>
          <AsyncContent
            loading={detail.isLoading}
            error={detail.error}
            empty={!bill}
            onRetry={() => void detail.refetch()}
          >
            {bill && (
              <>
                <section
                  className="border border-solid border-line rounded-ui-card bg-surface
                  p-[clamp(var(--space-16),3vw,var(--space-32))] min-w-0 [overflow-wrap:anywhere]
                  [&_h2]:text-ui-title"
                >
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <h2>{billTitle(bill)}</h2>
                    <Tag
                      className="status-tag"
                      color={mobileStatusColor(bill.status)}
                      fill="outline"
                    >
                      {billStatusLabels[bill.status] ?? bill.status}
                    </Tag>
                  </div>
                  <p className="text-muted text-ui-meta mt-1">
                    费用编号 {bill.ref}
                  </p>
                  <div className="my-5 grid gap-0.5 text-ui-meta [&_strong]:text-ui-total [&_strong]:leading-ui-display [&_strong]:font-bold">
                    <span>
                      {showAvailable
                        ? refund
                          ? '可退金额'
                          : '可收金额'
                        : '费用金额'}
                    </span>
                    <strong>
                      {bill.confirmation !== 'CONFIRMED' ||
                      bill.totalAmount === null
                        ? '待确认'
                        : formatMoney(
                            showAvailable
                              ? refund
                                ? bill.refundAvailable
                                : bill.collectibleAmount
                              : bill.totalAmount,
                          )}
                    </strong>
                  </div>
                  <dl
                    className="[&_dt]:text-muted [&_dt]:text-ui-meta flex flex-wrap gap-y-3 gap-x-6
                    [border-top:1px_solid_var(--line)] pt-3 m-0 [&>div]:[flex:1_0_max-content]
                    [&>div]:max-w-full [&_dd]:m-0 [&_dd]:font-semibold [&_dd]:text-ui-body"
                  >
                    {showAvailable && (
                      <div>
                        <dt>费用金额</dt>
                        <dd>
                          {bill.totalAmount === null
                            ? '待确认'
                            : formatMoney(bill.totalAmount)}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt>已结金额</dt>
                      <dd>{formatMoney(Math.abs(bill.paidAmount))}</dd>
                    </div>
                    {bill.status === 'WRITTEN_OFF' && (
                      <div>
                        <dt>剩余可追缴</dt>
                        <dd>{formatMoney(bill.recoverableAmount)}</dd>
                      </div>
                    )}
                    {bill.dueDate && (
                      <div>
                        <dt>{refund ? '应退截止' : '应收截止'}</dt>
                        <dd>{formatDate(bill.dueDate)}</dd>
                      </div>
                    )}
                  </dl>
                </section>
                <div className="grid [align-items:start] gap-(--section-gap) min-w-0 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <section
                    className="border border-solid border-line rounded-ui-card bg-surface
                    p-[clamp(var(--space-16),3vw,var(--space-32))] min-w-0 [overflow-wrap:anywhere]"
                  >
                    <h2>费用明细</h2>
                    <dl
                      className="[&_dt]:text-muted [&_dt]:text-ui-meta [&_dd]:m-0 [margin:var(--space-8)_0_0] [&>div]:grid
                      [&>div]:grid-cols-[minmax(5em,1fr)_minmax(0,2fr)] [&>div]:gap-3 [&>div]:py-2
                      [&>div]:items-baseline [&>div+div]:[border-top:1px_solid_var(--line)] [&_dd]:text-end
                      [&_dd]:text-ui-body"
                    >
                      {billDetailFields(bill).map(({ label, value }) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                  <div className="grid [align-items:start] gap-(--section-gap) min-w-0">
                    <BillRelatedBills
                      bill={bill}
                      onSelect={(statementId, id) => {
                        setAction(null);
                        void navigate(`/bills/${statementId}?fee=${id}`);
                      }}
                    />
                    <BillDetailRecords
                      bill={bill}
                      history={{
                        data: history.data?.data,
                        isLoading: history.isLoading,
                        error: history.error,
                        refetch: () => void history.refetch(),
                      }}
                    />
                  </div>
                </div>
              </>
            )}
          </AsyncContent>
          {bill && (
            <BillActions
              key={bill.id}
              bill={bill}
              canManage={canManage}
              canAdjust={hasPermission(user, 'bill:adjust')}
              canCollect={hasPermission(user, 'payment:collect')}
              canMeter={hasPermission(user, 'meter:record')}
              canRefund={hasPermission(user, 'payment:refund')}
              canVoid={canVoid}
              canWriteOff={canWriteOff}
              action={action}
              onAction={setAction}
            />
          )}
        </>
      ) : (
        <p>当前账号没有查看账单的权限。</p>
      )}
    </>
  );
}
