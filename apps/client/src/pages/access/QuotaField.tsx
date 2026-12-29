import { useState } from 'react';
import { Segments, TextInput } from '../../components/ui';
const modes = [
  { value: 'limit', label: '指定上限' },
  { value: 'unlimited', label: '不限' },
  { value: 'inherit', label: '继承默认' },
] as const;
const labels = { apartments: '公寓数', members: '每寓成员', rooms: '每寓房间' };
export function QuotaField({
  name,
  value,
  inheritable,
}: {
  name: keyof typeof labels;
  value: number;
  inheritable: boolean;
}) {
  const [mode, setMode] = useState<(typeof modes)[number]['value']>(
    value === -2 ? 'inherit' : value === -1 ? 'unlimited' : 'limit',
  );
  const [limit, setLimit] = useState(value >= 0 ? String(value) : '');
  const label = labels[name];
  const min = name === 'members' ? 1 : 0;
  return (
    <div className="tw:grid tw:gap-sm tw:min-w-0">
      <strong>{label}</strong>
      <Segments<typeof mode>
        label={label}
        items={inheritable ? modes : modes.slice(0, 2)}
        value={mode}
        onChange={setMode}
      />
      {mode === 'limit' ? (
        <TextInput
          type="number"
          name={name}
          aria-label={label + '上限'}
          required
          min={min}
          max={2147483647}
          step={1}
          placeholder={'请输入不小于 ' + min + ' 的整数'}
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
        />
      ) : (
        <input type="hidden" name={name} value={mode === 'inherit' ? -2 : -1} />
      )}
    </div>
  );
}
