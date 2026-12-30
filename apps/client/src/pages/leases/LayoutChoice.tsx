import { Choice } from '../../components/ui';
import type { Candidate } from './viewing';

/** 快选与筛选面板共享户型条件，面板多选后回显组合，切换单项时替换组合。 */
export function LayoutChoice({
  rooms,
  selected,
  onChange,
}: {
  rooms: Candidate[];
  selected: string[];
  onChange: (layouts: string[]) => void;
}) {
  const layouts = new Set(
    rooms
      .map((room) => room.layout)
      .filter((layout): layout is string => !!layout),
  );
  const options = Array.from(layouts, (layout) => ({
    value: layout,
    label: layout,
  }));
  const value = selected.join('、');
  if (value && !layouts.has(value)) {
    options.unshift({
      value,
      label: selected.length > 1 ? `已选 ${selected.length} 种户型` : value,
    });
  }
  return (
    <Choice
      label="筛选户型"
      value={value}
      options={[{ value: '', label: '全部户型' }, ...options]}
      onChange={(next) => {
        if (next !== value) onChange(next ? [next] : []);
      }}
    />
  );
}
