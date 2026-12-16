import { Input } from 'antd-mobile';
import Selector from '../../components/Selector';
import { leaseEndDate } from './lease-term';

const options = [3, 6, 12, 24].map((months) => ({
  label: months + '个月',
  value: String(months),
}));

/** 选择常用月数或输入自定月数，同时展示包含在租期内的最后一天。 */
export default function LeaseTermOptions({
  startDate,
  value,
  onChange,
  existingEnd,
}: {
  startDate?: string;
  value?: string;
  onChange?: (months: string) => void;
  existingEnd?: string;
}) {
  const end = value ? leaseEndDate(startDate, value) : existingEnd;
  return (
    <div className="grid gap-2">
      <Input
        aria-label="租期（月）"
        className="field-input"
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        placeholder="输入月数"
        value={value ?? ''}
        onKeyDown={(event) => {
          if (!event.ctrlKey && !event.metaKey && /^[eE+.,-]$/.test(event.key))
            event.preventDefault();
        }}
        onPaste={(event) => {
          if (!/^[1-9]\d*$/.test(event.clipboardData.getData('text')))
            event.preventDefault();
        }}
        onChange={(months) => {
          if (!months || /^[1-9]\d*$/.test(months)) onChange?.(months);
        }}
      />
      <div className="min-w-0 overflow-x-auto">
        <Selector
          className="field-selector min-w-max whitespace-nowrap [--selector-padding-inline:var(--space-4)]"
          columns={options.length}
          options={options}
          value={value ? [value] : []}
          onChange={([months]) => onChange?.(months ?? '')}
        />
      </div>
      <output aria-live="polite">
        到期日：{end || '待选择开始日期和租期'}
      </output>
    </div>
  );
}
