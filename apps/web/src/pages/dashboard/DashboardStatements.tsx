import {
  useDashboardControllerSummary,
  type StatementCountDto,
} from '@rental-hub/api-client';
import { Button } from 'antd-mobile';
import { BillOutline, RightOutline } from 'antd-mobile-icons';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import MonthField from '../../components/MonthField';
import usePageState from '../../hooks/usePageState';
import { BusinessLink } from '../../lib/businessRoutes';
import { formatMoney } from '../../lib/format';
import { statementViewLabels } from '../bills/statement-status';
import styles from './Dashboard.module.css';

/** 未收齐含待收款与部分收款。每个入口沿用本卡选择的交租月。 */
export default function DashboardStatements({
  statements,
}: {
  statements: StatementCountDto[];
}) {
  const [month, setMonth] = usePageState('billingMonth', '');
  const query = useDashboardControllerSummary(
    { billingMonth: month },
    { query: { enabled: !!month } },
  );
  const rows = month ? query.data?.data.statements : statements;

  /** 同一状态的数量和金额共用一个列表入口。 */
  function statement(view: StatementCountDto['view'], showAmount = true) {
    const row = rows?.find((item) => item.view === view);
    if (!row) return null;
    return (
      <BusinessLink
        key={view}
        to={'/bills?view=' + view + (month ? '&month=' + month : '')}
      >
        <span>
          {statementViewLabels[view]} <b>{row.count} 张</b>
        </span>
        {showAmount && <strong>{formatMoney(row.amount)}</strong>}
        {view === 'COLLECTIBLE' && <RightOutline aria-hidden="true" />}
      </BusinessLink>
    );
  }
  return (
    <section
      className={'card-frame ' + styles.card}
      aria-labelledby="statements-heading"
    >
      <div className={styles.heading}>
        <h2 id="statements-heading">
          <BillOutline aria-hidden="true" />
          账单状态
        </h2>
        <div className="ms-auto flex flex-wrap items-center justify-end">
          {month && (
            <Button
              className="touch-action-button"
              size="small"
              fill="none"
              onClick={() => setMonth('')}
            >
              全部月份
            </Button>
          )}
          <MonthField
            appearance="borderless"
            label={month ? '交租月' : '全部月份'}
            value={month}
            onChange={setMonth}
          />
        </div>
      </div>
      <AsyncContent
        loading={!!month && query.isLoading}
        error={month ? query.error : null}
        onRetry={() => void query.refetch()}
      >
        <div className={styles.statements}>
          <div className={styles.receivable}>
            {statement('COLLECTIBLE')}
            <div className={styles.pair}>
              {statement('UNPAID')}
              {statement('PARTIAL')}
            </div>
          </div>
          <div className={styles.pair}>
            {statement('PAID')}
            {statement('REFUND')}
          </div>
          <div className={styles.other}>
            {statement('PENDING', false)}
            {statement('VOID', false)}
            {statement('WRITTEN_OFF', false)}
          </div>
        </div>
      </AsyncContent>
    </section>
  );
}
