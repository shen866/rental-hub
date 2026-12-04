import { Card, Button, List } from 'antd-mobile';
import { useQueries } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  getBillsControllerStatementQueryOptions,
  type Bill,
} from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { formatDate, formatMoney } from '../../../lib/format';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import layoutStyles from '../../../styles/layout.module.css';
import cardStyles from '../../../styles/card.module.css';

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
  const canCollect = hasPermission(user, 'payment:collect');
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
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={<h2>历史未结清账单</h2>}
    >
      <AsyncContent loading={!bills && loading} error={error} onRetry={onRetry}>
        {bills?.length ? (
          <List className={layoutStyles.rowList}>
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
                <List.Item
                  key={id}
                  description={`待收 ${formatMoney(remaining)}`}
                  extra={
                    canCollect ? (
                      <Button
                        size="small"
                        color="primary"
                        fill="outline"
                        disabled={loading}
                        onClick={() => onCollect(id)}
                      >
                        收款
                      </Button>
                    ) : (
                      '需收款权限'
                    )
                  }
                >
                  {canView ? <Link to={`/bills/${id}`}>{label}</Link> : label}
                </List.Item>
              );
            })}
            {bills.some((fee) => !fee.statementId) && (
              <List.Item>有待确认的费用，请先核对出账情况。</List.Item>
            )}
          </List>
        ) : (
          <p>历史账单已结清</p>
        )}
      </AsyncContent>
    </Card>
  );
}
