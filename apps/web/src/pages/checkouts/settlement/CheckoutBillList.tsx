import { Card, SwipeAction } from 'antd-mobile';
import { useQueries } from '@tanstack/react-query';
import {
  getBillsControllerStatementQueryOptions,
  type Bill,
} from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { formatDate, formatMoney } from '../../../lib/format';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';

const balance = (bill: Bill) => bill.totalAmount - bill.paidAmount;

/** 结算页按当前租约逐笔收款，并沿用账单页的收款表单。 */
export default function CheckoutBillList({
  bills,
  loading,
  error,
  onRetry,
  onCollect,
}: {
  bills?: Bill[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onCollect: (statementId: string) => void;
}) {
  const { user } = useAuth();
  const canCollect =
    hasPermission(user, 'payment:collect') && hasPermission(user, 'bill:view');
  const byStatement = new Map<string, Bill[]>();
  for (const fee of bills ?? []) {
    if (!fee.statementId) continue;
    const items = byStatement.get(fee.statementId) ?? [];
    items.push(fee);
    byStatement.set(fee.statementId, items);
  }
  const groups = [...byStatement];
  const canView = hasPermission(user, 'bill:view');
  const headers = useQueries({
    queries: groups.map(([id]) =>
      getBillsControllerStatementQueryOptions(id, {
        query: { enabled: canView },
      }),
    ),
  });
  return (
    <Card
      extra={
        bills && !error
          ? '待收 ' +
            formatMoney(bills.reduce((sum, bill) => sum + balance(bill), 0))
          : undefined
      }
      className="card-frame"
      headerClassName="section-heading"
      title={<h2>历史未结清账单</h2>}
    >
      <AsyncContent loading={!bills && loading} error={error} onRetry={onRetry}>
        {bills?.length ? (
          <div className="continuous-list card-full-width">
            {groups.map(([id, fees], index) => {
              const label =
                headers[index].data?.data.ref ??
                `${formatDate(fees[0].dueDate)} 到期账单`;
              const remaining =
                fees.reduce(
                  (sum, fee) => sum + Math.round(balance(fee) * 100),
                  0,
                ) / 100;
              return (
                <SwipeAction
                  key={id + String(loading)}
                  className="continuous-list-row"
                  aria-label={`${label} · 待收 ${formatMoney(remaining)} 的操作`}
                  rightActions={
                    canCollect && !loading
                      ? [
                          {
                            key: 'collect',
                            text: '收款',
                            color: 'primary',
                            onClick: () => onCollect(id),
                          },
                        ]
                      : []
                  }
                >
                  <div className="continuous-list-padded select-none">
                    <strong>{label}</strong>
                    <p className="meta-text">
                      待收 {formatMoney(remaining)}
                      {!canCollect && ' · 需收款权限'}
                    </p>
                  </div>
                </SwipeAction>
              );
            })}
            {bills.some((fee) => !fee.statementId) && (
              <p className="continuous-list-padded">
                有待确认的费用，请先核对出账情况。
              </p>
            )}
          </div>
        ) : (
          <p>历史账单已结清</p>
        )}
      </AsyncContent>
    </Card>
  );
}
