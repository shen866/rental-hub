import { type Unit } from './roomMatrix';

/**
 * 房态缩略图。按楼层和列位置缩放状态点，用于公寓卡的快速概览。
 * units 与 Matrix 共用，颜色来自 tone 的语义变量；纯装饰内容对辅助技术隐藏。
 *
 * @example
 * ```tsx
 * <MiniMatrix units={units} />
 * ```
 */
export function MiniMatrix({ units }: { units: Unit[] }) {
  const floors = Map.groupBy(units, (u) => u.floor);
  const columns = Math.max(
    1,
    ...Array.from(floors.values(), (row) => row.length),
  );
  const width = columns * 8;
  const height = floors.size * 8;
  if (!height) return null;
  return (
    <span
      aria-hidden
      className="tw:w-full tw:h-15.5 tw:grid tw:place-items-center tw:min-w-0"
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="tw:max-w-full tw:max-h-15.5"
      >
        {Array.from(floors.values(), (row, y) =>
          row.map((unit, x) => (
            <rect
              key={unit.id}
              x={x * 8 + 1}
              y={y * 8 + 1}
              width={6}
              height={6}
              rx={1}
              data-tone={unit.tone}
              fill="var(--solid)"
            />
          )),
        )}
      </svg>
    </span>
  );
}
