/** 以 25 行为窗口显示原始坐标，跨页合并格按可见部分裁切。 */
import { Button } from 'antd-mobile';
import { useRef, useState } from 'react';
import type { SmartSheetDto, SourceCellDto } from '@rental-hub/api-client';
import styles from './SmartReview.module.css';

const pageSize = 25;
const column = (i: number): string =>
  i > 26
    ? column(Math.floor((i - 1) / 26)) +
      String.fromCharCode(65 + ((i - 1) % 26))
    : String.fromCharCode(64 + i);
function point(ref: string) {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? '';
  return {
    row: Number(ref.slice(letters.length)),
    col: [...letters].reduce((n, c) => 26 * n + c.charCodeAt(0) - 64, 0),
  };
}

/** 原表格保留零、补零格式与合并锚点。定位时滚动到值格，同时标出标签。 */
export default function SmartGrid({
  sheet,
  range,
  focus,
  onSelect,
}: {
  sheet: SmartSheetDto;
  range?: string;
  focus: string[];
  onSelect: (cell: SourceCellDto) => void;
}) {
  const anchor = sheet.cells.find((c) => c.ref === focus.at(-1));
  const [page, setPage] = useState(
    Math.floor(((anchor?.row ?? 1) - 1) / pageSize),
  );
  const grid = useRef<HTMLDivElement>(null);
  const top = page * pageSize + 1;
  const height = sheet.cells.reduce((n, c) => Math.max(n, c.bottom), 1);
  const width = sheet.cells.reduce((n, c) => Math.max(n, c.right), 1);
  const end = Math.min(height, top + pageSize - 1);
  const cells = new Map<number, SourceCellDto>();
  for (const c of sheet.cells) {
    for (let i = Math.max(c.row, top); i <= Math.min(c.bottom, end); i++)
      for (let j = c.col; j <= c.right; j++) cells.set(i * 101 + j, c);
  }
  const boxes = sheet.regions.map((r) => {
    const [a, b = a] = r.range.split(':');
    return { a: point(a), b: point(b), range: r.range };
  });
  const cols = Array.from({ length: width }, (_, i) => i + 1);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="small" disabled={!page} onClick={() => setPage(page - 1)}>
          上一页
        </Button>
        <span>
          {top}–{end} / {height} 行
        </span>
        <Button
          size="small"
          disabled={end === height}
          onClick={() => setPage(page + 1)}
        >
          下一页
        </Button>
      </div>
      <div className={styles.grid} ref={grid}>
        <table aria-label={sheet.name + '原表'}>
          <thead>
            <tr>
              <th>#</th>
              {cols.map((c) => (
                <th key={c}>{column(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: end - top + 1 }, (_, i) => top + i).map(
              (row) => (
                <tr key={row}>
                  <th>{row}</th>
                  {cols.map((col) => {
                    const cell = cells.get(row * 101 + col);
                    if (
                      cell &&
                      (col !== cell.col || row !== Math.max(cell.row, top))
                    )
                      return null;
                    const box = boxes.find(
                      ({ a, b }) =>
                        row >= a.row &&
                        row <= b.row &&
                        col >= a.col &&
                        col <= b.col,
                    );
                    const selected = cell && focus.includes(cell.ref);
                    return (
                      <td
                        key={col}
                        data-region={
                          box
                            ? box.range === range
                              ? 'active'
                              : 'other'
                            : undefined
                        }
                        data-focus={selected}
                        data-risk={
                          cell?.status === 'unresolved' ||
                          cell?.status === 'blocked'
                        }
                        rowSpan={
                          cell ? Math.min(end, cell.bottom) - row + 1 : 1
                        }
                        colSpan={cell ? cell.right - col + 1 : 1}
                      >
                        {cell && (
                          <button
                            type="button"
                            title={cell.ref + ' ' + cell.display}
                            ref={(el) => {
                              if (el && cell === anchor && grid.current)
                                grid.current.scrollLeft = Math.max(
                                  0,
                                  el.offsetLeft - 75,
                                );
                            }}
                            onClick={() => onSelect(cell)}
                          >
                            {cell.hidden ? '隐藏 · ' : ''}
                            {cell.formula ? '公式 · ' : ''}
                            {cell.display || cell.formula || ' '}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
