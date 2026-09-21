import { screen } from '@testing-library/react';
import type { Expense } from '@rental-hub/api-client';
import { renderWithProviders } from '../test/utils';
import { makeExpense } from '../test/factories';
import ExpensePaySummary from './ExpensePaySummary';

const items = [
  {
    id: 'i1',
    expenseId: 'exp-1',
    category: 'RENT',
    name: '整租租金',
    amount: 3000,
    periodStart: '2026-01-01',
    periodEnd: '2026-01-31',
    createdAt: '2026-01-01',
  },
] as unknown as Expense['items'];

describe('ExpensePaySummary', () => {
  it('展示应付账单的来源/期间/类别与金额', () => {
    renderWithProviders(
      <ExpensePaySummary
        expense={makeExpense({
          totalAmount: 3000,
          paidAmount: 1000,
          items,
        })}
        masterLeaseLabel="幸福公寓 · 房东 房东王"
      />,
    );

    expect(screen.getByText('幸福公寓 · 房东 房东王')).toBeInTheDocument();
    expect(screen.getByText(/2026-01-01 ~ 2026-01-31/)).toBeInTheDocument();
    expect(screen.getByText(/租金/)).toBeInTheDocument();
    expect(
      screen.getByText(/应付 3,000\.00 · 已付 1,000\.00/),
    ).toBeInTheDocument();
    expect(screen.getByText('¥2,000.00')).toBeInTheDocument();
  });

  it('手工支出展示收款方', () => {
    renderWithProviders(
      <ExpensePaySummary
        expense={makeExpense({
          source: 'MANUAL',
          masterLeaseId: null,
          masterLease: null,
          payee: '维修师傅',
        })}
      />,
    );

    expect(screen.getByText('维修师傅')).toBeInTheDocument();
  });
});
