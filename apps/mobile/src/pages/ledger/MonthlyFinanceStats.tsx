import {
  useLedgerControllerOverview,
  usePaymentsControllerSummary,
  useExpensesControllerSummary,
} from '@rental-hub/api-client';
import { currentMonth, formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import styles from './MonthlyFinanceStats.module.css';

/** 账务页头使用与工作台一致的应收和实收口径。 */
export default function MonthlyFinanceStats({
  kind,
  apartmentId,
}: {
  kind: 'bills' | 'expenses';
  apartmentId?: string;
}) {
  const { user } = useAuth();
  const period = currentMonth();
  const bills = kind === 'bills';
  const canViewLedger = bills && hasPermission(user, 'ledger:view');
  const ledger = useLedgerControllerOverview(
    { period },
    { query: { enabled: canViewLedger } },
  );
  const payments = usePaymentsControllerSummary(
    { period },
    { query: { enabled: bills } },
  );
  const expenses = useExpensesControllerSummary(
    { period, apartmentId },
    { query: { enabled: !bills } },
  );
  const metrics: ReadonlyArray<readonly [string, number | undefined]> = bills
    ? [
        ...(canViewLedger
          ? [['本月应收', ledger.data?.data.receivable] as const]
          : []),
        ['本月已收', payments.data?.data.amount] as const,
      ]
    : ([
        ['本月应付', expenses.data?.data.totalPayable],
        ['本月已付', expenses.data?.data.totalPaid],
      ] as const);
  return (
    <small className={styles.stats}>
      {metrics.map(([label, value]) => (
        <span key={label}>
          {label} <strong>{value == null ? '—' : formatMoney(value)}</strong>
        </span>
      ))}
    </small>
  );
}
