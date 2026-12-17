import { AppOutline, UnorderedListOutline } from 'antd-mobile-icons';
import type { CardSummaryDto } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';

const metrics = [
  ['rooms', '房间'],
  ['vacant', '空房'],
  ['plannedCheckouts', '待退房'],
  ['readingTasks', '待抄表'],
] as const;

/** 以分累加金额。缺少权限的公寓不参与该项，零值仍计入覆盖范围。 */
function total(
  rows: CardSummaryDto[],
  key: (typeof metrics)[number][0] | 'collectibleAmount' | 'collectibleCount',
) {
  const scale = key === 'collectibleAmount' ? 100 : 1;
  let sum = 0;
  let count = 0;
  for (const row of rows) {
    const value = row[key];
    if (value === undefined) continue;
    sum += Math.round(value * scale);
    count++;
  }
  return { count, value: count ? sum / scale : undefined };
}

/** 等待当前筛选的全部批次完成，汇总范围不随卡片滚动加载而变化。 */
export default function ApartmentOperationsSummary({
  rows,
  count,
  loading,
  compact,
  onToggle,
}: {
  rows: CardSummaryDto[];
  count: number;
  loading: boolean;
  compact: boolean;
  onToggle: () => void;
}) {
  const available = loading ? [] : rows;
  const amount = total(available, 'collectibleAmount');
  const bills = total(available, 'collectibleCount').value;
  const items = metrics.map(([key, label]) => ({
    label,
    ...total(available, key),
  }));
  const partial =
    !loading && [amount, ...items].some((item) => item.count < count);
  const Icon = compact ? AppOutline : UnorderedListOutline;
  return (
    <section
      aria-label="经营汇总"
      className="rounded-ui-summary px-4 pt-1 pb-4 [background:var(--summary-gradient)] [color:var(--summary-ink)] tabular-nums shadow-ui-card"
    >
      <div className="flex items-center justify-between gap-1">
        <strong className="text-ui-body">
          经营汇总 · {count.toLocaleString('zh-CN')} 个公寓
        </strong>
        <button
          type="button"
          onClick={onToggle}
          className="flex gap-1 items-center min-h-11 cursor-pointer border-0 bg-transparent text-inherit text-ui-secondary px-1 -mr-1 rounded-lg hover:bg-white/10 active:bg-white/20 focus-visible:outline-white"
        >
          <Icon aria-hidden="true" className="text-ui-section" />
          {compact ? '卡片视图' : '紧凑视图'}
        </button>
      </div>
      <div
        aria-live="polite"
        aria-busy={loading}
        className="grid gap-3 md:grid-cols-[auto_1fr] md:items-center md:gap-8"
      >
        <div>
          <div className="text-ui-secondary">
            待收款
            {bills !== undefined &&
              ' · ' + bills.toLocaleString('zh-CN') + ' 张'}
            {partial &&
              amount.count > 0 &&
              amount.count < count &&
              '（' + amount.count + ' 个公寓）'}
          </div>
          <strong className="block mt-1 whitespace-nowrap text-ui-metric leading-ui-display">
            {loading ? '汇总中…' : formatMoney(amount.value)}
          </strong>
        </div>
        <dl className="m-0 grid grid-cols-4 text-center">
          {items.map((item) => (
            <div
              key={item.label}
              className="border-solid border-0 border-l first:border-l-0 border-(--summary-divider) px-0.5"
            >
              <dt className="text-ui-meta">{item.label}</dt>
              <dd className="m-0 mt-1 font-semibold text-ui-title [overflow-wrap:anywhere]">
                {item.value?.toLocaleString('zh-CN') ?? '—'}
              </dd>
              {item.count > 0 && item.count < count && (
                <dd className="m-0 text-ui-meta">{item.count} 个公寓</dd>
              )}
            </div>
          ))}
        </dl>
      </div>
      {partial && (
        <div className="mt-2 text-ui-meta">仅汇总有权限且已获取的数据</div>
      )}
    </section>
  );
}
