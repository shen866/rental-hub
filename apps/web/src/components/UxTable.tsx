import type { ReactNode } from 'react';
import EmptyState from './EmptyState';
import PaginationBar from './PaginationBar';

export interface UxColumn {
  key: string;
  title?: ReactNode;
  width?: number | string;
  /** 数字列：右对齐 + tabular-nums */
  num?: boolean;
  /** 对齐方式（默认左对齐） */
  align?: 'left' | 'center' | 'right';
  /** 附加到 th 的额外 class */
  className?: string;
}

interface UxTableProps<T> {
  columns: UxColumn[];
  /** 过滤后的全量数据（内部负责分页 slice） */
  rows: T[];
  /** 行渲染：返回带 key 的完整 <tr> */
  renderRow: (row: T) => ReactNode;
  loading?: boolean;
  loadingText?: string;
  emptyText?: string;
  /** 提供 page/pageSize/onPageChange 时启用内置分页 */
  page?: number;
  pageSize?: number;
  onPageChange?: (page: number) => void;
}

/** 原型风格表格：ux-table 外壳 + 加载/空态占位 + 内置分页 */
export default function UxTable<T>({
  columns,
  rows,
  renderRow,
  loading = false,
  loadingText = '加载中',
  emptyText = '暂无数据',
  page,
  pageSize,
  onPageChange,
}: UxTableProps<T>) {
  const hasPagination =
    page != null && pageSize != null && onPageChange != null;
  const paged = hasPagination
    ? rows.slice((page - 1) * pageSize, page * pageSize)
    : rows;

  return (
    <div>
      <table className="ux-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                style={{ width: c.width, textAlign: c.align }}
                className={[c.num ? 'num' : '', c.className]
                  .filter(Boolean)
                  .join(' ')}
              >
                {c.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="ux-tbody">
          {loading ? (
            <tr>
              <td colSpan={columns.length}>
                <EmptyState loading text={loadingText} />
              </td>
            </tr>
          ) : paged.length === 0 ? (
            <tr>
              <td colSpan={columns.length}>
                <EmptyState text={emptyText} />
              </td>
            </tr>
          ) : (
            paged.map((row) => renderRow(row))
          )}
        </tbody>
      </table>
      {hasPagination && (
        <PaginationBar
          total={rows.length}
          page={page}
          pageSize={pageSize}
          onChange={onPageChange}
        />
      )}
    </div>
  );
}
