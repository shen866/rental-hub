import type { Expense } from '@rental-hub/api-client';
import { Button, Card, Icon, Tag } from '@rental-hub/ui';
import { today } from '../../lib/today';
import { money } from '../../lib/money';
import {
  expenseAmount,
  expenseDeadline,
  status,
  statusTone,
  title,
} from './expenseSummary';

export function ExpenseRow({
  expense: e,
  apartment,
  open,
}: {
  expense: Expense;
  apartment?: string;
  open: () => void;
}) {
  const amount = expenseAmount(e);
  const day = today();
  const payee = e.payee || e.masterLease?.landlord?.name;
  return (
    <Card flush>
      <Button
        appearance="plain"
        className="tw:w-full tw:py-md tw:px-0 tw:gap-sm tw:text-left tw:font-normal tw:text-text tw:tabular-nums tw:hover:text-accent"
        onClick={open}
      >
        <span className="tw:grid tw:flex-1 tw:min-w-0 tw:gap-xs tw:desktop:grid-cols-3 tw:desktop:items-center tw:desktop:gap-md">
          <span className="tw:min-w-0 tw:wrap-anywhere">
            <strong>{title(e)}</strong>
            {e.expenseType && (
              <small className="tw:block">{e.expenseType}</small>
            )}
            {(apartment || payee) && (
              <small className="tw:block tw:wrap-anywhere">
                {apartment}
                {payee && <span className="tw:block">{payee}</span>}
              </small>
            )}
          </span>
          <small
            className={
              e.status === 'UNPAID' && e.dueDate.slice(0, 10) < day
                ? 'tw:text-error-fg'
                : undefined
            }
          >
            {expenseDeadline(e, day)}
          </small>
          <small className="tw:max-desktop:hidden">
            应付 {money(e.totalAmount)} · 已付 {money(e.paidAmount)}
          </small>
        </span>
        <span className="tw:grid tw:justify-items-end tw:gap-xs tw:max-w-1/2 tw:desktop:flex tw:desktop:items-center tw:desktop:gap-lg">
          <Tag tone={statusTone[e.status]}>{status[e.status]}</Tag>
          <span className="tw:text-right tw:wrap-anywhere tw:desktop:w-44">
            <small className="tw:block">{amount.label}</small>
            <strong>{money(amount.amount)}</strong>
          </span>
        </span>
        <Icon name="Right" size={15} />
      </Button>
    </Card>
  );
}
