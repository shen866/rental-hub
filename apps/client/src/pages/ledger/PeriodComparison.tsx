import { Card, Disclosure, LoadingState } from '@rental-hub/ui';
import { money } from '../../lib/money';
import { JournalDetails } from './JournalDetails';
import { metrics, sum, cents } from './journalMetrics';
import { useJournals } from './useJournals';

export function PeriodComparison({
  period,
  base,
  apt,
}: {
  period: string;
  base: string;
  apt: string;
}) {
  const current = useJournals(period, apt, '');
  const previous = useJournals(base, apt, '');
  if (
    current.missing.length ||
    previous.missing.length ||
    !current.apartments.length
  )
    return <Card>两期数据或授权范围不完整，无法比较。</Card>;
  if (!current.ready || !previous.ready)
    return <LoadingState>核对两期月报…</LoadingState>;
  function difference(key: keyof typeof metrics) {
    const a = sum(current.totals, metrics[key]);
    const b = sum(previous.totals, metrics[key]);
    if (a == null || b == null)
      return <p key={key}>{key} · 历史不完整，无法比较</p>;
    const delta = cents(a) - cents(b);
    return (
      <p key={key}>
        {key} {money(b)} → {money(a)} ·{' '}
        {delta === 0
          ? '持平'
          : (delta > 0 ? '增加 ' : '减少 ') + money(Math.abs(delta) / 100)}
      </p>
    );
  }
  return (
    <Card stack className="tw:tabular-nums tw:wrap-anywhere">
      <h3>
        {base} → {period} · 同范围 {current.apartments.length} 栋
      </h3>
      {difference('经营毛利')}
      {difference('账期应收')}
      {difference('账期应付')}
      {difference('核销损失')}
      <small>
        毛利含预计额，应付和核销损失增加会降低毛利。空置损失仅供分析，不重复扣减。
      </small>
      {difference('空置损失')}
      <h3>经营现金 · 不含押金</h3>
      {difference('实际净流入')}
      {difference('经营实收')}
      {difference('经营实付')}
      {[previous, current].map((report, i) => (
        <Disclosure key={i} summary={(i ? period : base) + ' · 查看账期依据'}>
          {report.accrualCoverage.length ? (
            <>
              <p>
                明细覆盖 {report.accrualCoverage.join('、')}，预计额暂未出单。
              </p>
              <JournalDetails entries={report.accruals} disabled={false} />
            </>
          ) : (
            <p>当前授权未提供账期明细。</p>
          )}
        </Disclosure>
      ))}
    </Card>
  );
}
