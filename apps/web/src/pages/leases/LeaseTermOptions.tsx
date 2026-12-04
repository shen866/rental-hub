import { Button } from 'antd-mobile';
import dayjs from 'dayjs';

const leaseTerms = [
  { months: 3, label: '三个月' },
  { months: 6, label: '六个月' },
  { months: 12, label: '一年' },
];

/** 按起租日计算固定租期的最后一天，跨月时采用合同日期规则。 */
export default function LeaseTermOptions({
  startDate: leaseStart,
  endDate: leaseEnd,
  onSelect,
}: {
  startDate?: string;
  endDate?: string;
  onSelect: (endDate: string) => void;
}) {
  const termOptions = leaseTerms.map(({ months, label }) => ({
    label,
    endDate: dayjs(leaseStart)
      .add(months, 'month')
      .subtract(1, 'day')
      .format('YYYY-MM-DD'),
  }));

  return (
    <div
      className="flex flex-wrap items-center gap-2 mt-2 text-muted max-lg:[&>span]:[flex-basis:100%]"
      role="group"
      aria-label="快速选择租期"
    >
      <span>快速选择租期：</span>
      {termOptions.map(({ label, endDate }) => (
        <Button
          key={label}
          type="button"
          size="small"
          fill={leaseEnd === endDate ? 'solid' : 'outline'}
          color={leaseEnd === endDate ? 'primary' : 'default'}
          aria-pressed={leaseEnd === endDate}
          disabled={!leaseStart}
          onClick={() => onSelect(endDate)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}
