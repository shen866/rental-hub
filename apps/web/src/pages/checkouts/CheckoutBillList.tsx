import { useState } from 'react';
import { Card, Button, List } from 'antd-mobile';
import { billName, type Bill } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { formatDate, formatMoney } from '../../lib/format';
import AsyncContent from '../../components/AsyncContent';
import PaymentActionPopup from '../bills/PaymentActionPopup';
import cardStyles from '../../styles/card.module.css';

const balance = (bill: Bill) => bill.totalAmount - bill.paidAmount;

/** 结算页按当前租约逐笔收款，并沿用账单页的收款表单。 */
export default function CheckoutBillList({
  bills,
  loading,
  error,
  onRetry,
}: {
  bills?: Bill[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const { user } = useAuth();
  const canCollect = hasPermission(user, 'payment:collect');
  const [selected, setSelected] = useState<Bill | null>(null);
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
          <List>
            {bills.map((bill) => (
              <List.Item
                key={bill.id}
                description={
                  <>
                    {formatDate(bill.dueDate)} 到期 · 应收
                    {formatMoney(bill.totalAmount)} · 已收
                    {formatMoney(bill.paidAmount)}
                  </>
                }
                extra={
                  canCollect ? (
                    <Button
                      size="small"
                      color="primary"
                      fill="outline"
                      disabled={loading}
                      onClick={() => setSelected(bill)}
                    >
                      收款
                    </Button>
                  ) : (
                    '需收款权限'
                  )
                }
              >
                {billName(bill)} · 待收 {formatMoney(balance(bill))}
              </List.Item>
            ))}
          </List>
        ) : (
          <p>历史账单已结清</p>
        )}
      </AsyncContent>
      {selected && (
        <PaymentActionPopup
          visible
          mode="payment"
          bill={{ ...selected, collectibleAmount: balance(selected) }}
          onClose={() => setSelected(null)}
        />
      )}
    </Card>
  );
}
