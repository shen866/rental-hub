import { Card } from '../../components/ui';
import type { ReadingMonth } from './monthlyReadings';
import { ReadingSummary } from './ReadingSummary';

/** 展示当前房间同一个月的水电记录。 */
export function ReadingMonthCard({
  id,
  record,
}: {
  id: string;
  record: ReadingMonth;
}) {
  const { month, cells } = record;
  return (
    <Card flush className="tw:tabular-nums">
      <div className="tw:grid tw:grid-cols-[1fr_1fr_1fr_2.5rem] tw:items-center tw:gap-xs tw:py-sm tw:text-caption tw:text-secondary tw:text-right">
        <h3 className="tw:text-label tw:font-semibold tw:text-text tw:text-left">
          {month}
        </h3>
        <span>读数</span>
        <span>用量</span>
      </div>
      {cells.map(({ type, readings }) =>
        readings.length ? (
          readings.map((m) => <ReadingSummary key={m.id} id={id} reading={m} />)
        ) : (
          <p
            key={type}
            className="tw:divider-t tw:py-sm tw:text-label tw:text-secondary"
          >
            {type === 'WATER' ? '水表' : '电表'} · 暂无读数
          </p>
        ),
      )}
    </Card>
  );
}
