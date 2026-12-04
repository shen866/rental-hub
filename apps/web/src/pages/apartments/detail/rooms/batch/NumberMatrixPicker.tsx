import { useState } from 'react';
import { Button, Checkbox, Toast } from 'antd-mobile';
import {
  MAX_BATCH_ROOMS,
  MAX_ROOM_NUMBER,
  ROOM_NUMBER_WIDTH,
} from './room-drafts';

const NUMBER_GROUP_SIZE = 20;

/** 以数字网格多选，支持分组浏览及已有项禁选。 */
export default function NumberMatrixPicker({
  label,
  value,
  onChange,
  disabledValues = [],
  numbers,
  min = 0,
  max = MAX_ROOM_NUMBER,
  padded = false,
  disabled = false,
  allowAll = false,
}: {
  label: string;
  value: number[];
  onChange: (value: number[]) => void;
  disabledValues?: number[];
  numbers?: number[];
  min?: number;
  max?: number;
  padded?: boolean;
  disabled?: boolean;
  allowAll?: boolean;
}) {
  const [group, setGroup] = useState(0);
  const groupStart = 1 + group * NUMBER_GROUP_SIZE;
  const start = Math.max(min, groupStart);
  const end = Math.min(max, groupStart + NUMBER_GROUP_SIZE - 1);
  const visible =
    numbers ?? Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const unavailable = new Set(disabledValues);
  const available = visible.filter((number) => !unavailable.has(number));
  const allSelected =
    available.length > 0 && available.every((number) => value.includes(number));
  /** 更新当前组的选择，保留其他组并限制单项选择数量。 */
  const changeVisible = (selected: number[]) => {
    const next = [
      ...value.filter((number) => !visible.includes(number)),
      ...selected,
    ];
    if (next.length > MAX_BATCH_ROOMS) {
      Toast.show({ content: `每项最多选择 ${MAX_BATCH_ROOMS} 个数字` });
      return;
    }
    onChange(next);
  };
  return (
    <section className="[&+&]:mt-5" aria-label={label}>
      <div className="flex justify-between items-center mb-3 gap-2 text-ui-secondary [&_span]:text-muted [&_span]:text-ui-caption">
        <strong>{label}</strong>
        <span>已选 {value.length} 项</span>
      </div>
      {allowAll && (
        <Checkbox
          className="mb-3"
          disabled={disabled || !available.length}
          checked={allSelected}
          onChange={(checked) => changeVisible(checked ? available : [])}
        >
          全部楼层
        </Checkbox>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(60px,1fr))] gap-2">
        {visible.map((number) => (
          <Checkbox
            key={number}
            disabled={disabled || unavailable.has(number)}
            checked={value.includes(number)}
            onChange={(checked) =>
              changeVisible(
                checked
                  ? [...value.filter((item) => visible.includes(item)), number]
                  : value.filter(
                      (item) => item !== number && visible.includes(item),
                    ),
              )
            }
          >
            {padded ? String(number).padStart(ROOM_NUMBER_WIDTH, '0') : number}
          </Checkbox>
        ))}
      </div>
      {!numbers && (
        <div className="flex justify-between items-center gap-2 mt-3 text-ui-meta text-muted">
          <Button
            size="small"
            disabled={disabled || start <= min}
            onClick={() => setGroup((current) => current - 1)}
          >
            上一组
          </Button>
          <span>
            {start}–{end}
          </span>
          <Button
            size="small"
            disabled={disabled || end >= max}
            onClick={() => setGroup((current) => current + 1)}
          >
            下一组
          </Button>
        </div>
      )}
      {disabledValues.length > 0 && (
        <p className="text-muted text-ui-meta leading-ui-body [margin:var(--space-8)_0_var(--space-12)] [overflow-wrap:anywhere]">
          灰色项已添加，不可重复选择。
        </p>
      )}
    </section>
  );
}
