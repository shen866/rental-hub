import { Card, Flex, Typography } from 'antd';
import {
  expenseClassification,
  expenseName,
  expenseSourceLabels,
  type Expense,
} from '@rental-hub/api-client';
import { EXPENSE_SOURCE } from '../../constants/enums';
import { expensePeriodText } from './expense';
import { formatAmount } from '../../lib/format';
import { EnumStatusTag } from '../../components/StatusTag';

const { Text } = Typography;

/** 应付付款弹窗的账单摘要：展示当前正在支付的应付账单（来源/期间/类别/金额） */
export default function ExpensePaySummary({
  expense,
  masterLeaseLabel,
}: {
  expense: Expense;
  /** 拿房合同展示文案（调用方已有映射时传入，避免重复查询合同名称） */
  masterLeaseLabel?: string;
}) {
  const remaining = expense.totalAmount - expense.paidAmount;
  const subject =
    expense.source === 'MANUAL'
      ? (expense.payee ?? expenseSourceLabels.MANUAL)
      : (masterLeaseLabel ?? expense.apartment?.name ?? '拿房合同');

  return (
    <Card size="small" style={{ marginBottom: 16 }}>
      <Flex justify="space-between" align="center" gap={8}>
        <div>
          <b>{expenseName(expense)}</b>
          <div className="ux-note" style={{ marginTop: 2 }}>
            {subject} · {expensePeriodText(expense)} ·{' '}
            {expenseClassification(expense)}
          </div>
        </div>
        <EnumStatusTag map={EXPENSE_SOURCE} value={expense.source} />
      </Flex>

      <Flex
        justify="space-between"
        align="baseline"
        style={{
          marginTop: 12,
          paddingTop: 10,
          borderTop: '1px dashed var(--border)',
        }}
      >
        <Text type="secondary">
          应付 {formatAmount(expense.totalAmount)} · 已付{' '}
          {formatAmount(expense.paidAmount)}
        </Text>
        <span>
          <Text type="secondary" style={{ marginRight: 6 }}>
            待付
          </Text>
          <span
            style={{
              fontSize: 22,
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            ¥{formatAmount(remaining)}
          </span>
        </span>
      </Flex>
    </Card>
  );
}
