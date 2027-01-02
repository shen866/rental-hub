import { useState } from 'react';
import { Segments, SettingNumber } from '@rental-hub/ui';
const modes = [
  { value: 'limit', label: '指定上限' },
  { value: 'unlimited', label: '不限' },
] as const;
export function QuotaField({ value }: { value: number }) {
  const name = 'members';
  const label = '每栋成员上限';
  const [mode, setMode] = useState<(typeof modes)[number]['value']>(
    value === -1 ? 'unlimited' : 'limit',
  );
  const [limit, setLimit] = useState(value >= 0 ? String(value) : '');
  const min = 1;
  return (
    <div className="tw:grid tw:gap-sm tw:min-w-0">
      <strong>{label}</strong>
      <Segments<typeof mode>
        label={label}
        items={modes}
        value={mode}
        onChange={setMode}
      />
      {mode === 'limit' ? (
        <SettingNumber
          name={name}
          label="成员上限"
          unit="人"
          aria-label={label}
          required
          min={min}
          max={2147483647}
          step={1}
          placeholder="至少 1 人"
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
        />
      ) : (
        <input type="hidden" name={name} value={-1} />
      )}
    </div>
  );
}
