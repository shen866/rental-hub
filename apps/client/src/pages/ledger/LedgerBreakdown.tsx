import type { ApartmentPeriodResultDto } from '@rental-hub/api-client';
import { Button, Disclosure, Icon, Info } from '../../components/ui';
import { money } from '../../lib/money';
import { columns, metrics, sum } from './journalMetrics';

const groups = [
  {
    name: '账期收支',
    lines: ['账期应收', '账期应付', '核销损失'],
    note: '毛利按费用归属期计算，等于账期应收减去账期应付和核销损失。',
  },
  {
    name: '经营现金',
    lines: ['经营实收', '经营实付'],
    note: '按上海时间的实际发生月统计。实收减实付为净流入，退款与冲正记负数。',
  },
  {
    name: '押金余额',
    lines: ['租客押金', '房东押金'],
    note: '期初余额加本月变动得到期末余额，押金与经营现金分开核对。',
  },
  {
    name: '经营损益',
    lines: ['水电差价', '空置损失'],
    note: '水电差价与空置损失用于分析经营情况，无需从毛利中再次扣减。',
  },
] as const;

/** 应收应付按费用归期，只有到期单据和实际流水能直接下钻。 */
export function LedgerBreakdown({
  rows,
  show,
  disabled,
}: {
  rows: ApartmentPeriodResultDto[];
  show: (category: keyof typeof columns | '现金流水') => void;
  disabled: boolean;
}) {
  const expectedIncome = sum(rows, (r) => r.expectedReceivable);
  const expectedCost = sum(rows, (r) => r.expectedPayable);
  const days = rows.some((r) => r.vacancyDays == null)
    ? null
    : rows.reduce((n, r) => n + r.vacancyDays, 0);
  function detail(category: keyof typeof columns) {
    return (
      <Button
        key={category}
        appearance="plain"
        disabled={disabled}
        onClick={() => show(category)}
        className="tw:w-full tw:flex tw:items-center tw:justify-between tw:gap-sm tw:py-md tw:rounded-none tw:divider-b"
      >
        <span className="tw:text-caption tw:shrink-0">{category}</span>
        <span className="tw:flex tw:items-center tw:gap-xs tw:text-accent tw:font-semibold">
          {money(sum(rows, columns[category]))}
          <Icon name="Right" size={15} />
        </span>
      </Button>
    );
  }
  return (
    <div className="tw:grid tw:grid-cols-1 tw:desktop:grid-cols-2 tw:gap-card-gap tw:items-start tw:tabular-nums tw:wrap-anywhere">
      {groups.map(({ name, lines, note }) => (
        <Disclosure
          key={name}
          card
          open={name === '账期收支' || name === '经营现金'}
          summary={name}
          summaryVariant="compact"
          className="tw:min-w-0 tw:desktop:first:row-span-3 tw:[&_summary]:cursor-pointer tw:not-open:[&_summary]:mb-0"
        >
          {lines.map((k: (typeof groups)[number]['lines'][number]) => {
            if (
              k === '经营实收' ||
              k === '经营实付' ||
              k === '租客押金' ||
              k === '房东押金'
            )
              return detail(k);
            const value = sum(rows, metrics[k]);
            const estimate =
              k === '账期应收'
                ? expectedIncome
                : k === '账期应付'
                  ? expectedCost
                  : null;
            return (
              <Info key={k} label={k}>
                {value == null ? '暂无数据' : money(value)}
                {!!estimate && (
                  <small className="tw:block tw:font-normal">
                    含预计 {money(estimate)}
                  </small>
                )}
              </Info>
            );
          })}
          {name === '经营损益' && (
            <Info label="空置房天">
              {days == null ? '暂无数据' : days + ' 房天'}
            </Info>
          )}
          <small className="tw:block tw:mt-md">{note}</small>
          {name === '账期收支' && (
            <div className="tw:mt-lg">
              <strong className="tw:text-label">按到期日核对</strong>
              {detail('到期应收')}
              {detail('到期应付')}
              <small className="tw:block tw:mt-sm">
                到期日与费用归属期可能不同。
              </small>
            </div>
          )}
          {name === '经营现金' && (
            <Button
              appearance="link"
              disabled={disabled}
              onClick={() => show('现金流水')}
            >
              查看现金流水
            </Button>
          )}
        </Disclosure>
      ))}
    </div>
  );
}
