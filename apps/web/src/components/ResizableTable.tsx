import { useCallback, useMemo, useState } from 'react';
import { Table } from 'antd';
import type { TableProps } from 'antd';
import type { ColumnType } from 'antd/es/table';
import ResizableHeaderCell from './ResizableTableHeaderCell';

/** 列未显式声明 minWidth 时允许拖拽到的最小宽度 */
export const DEFAULT_MIN_COLUMN_WIDTH = 80;

/**
 * 可拖拽调宽的表格列类型：在 antd ColumnType 基础上扩展 minWidth。
 * 列需声明数字 width 才会渲染拖拽手柄（width 即初始宽度，按显示内容设置）。
 */
export type ResizableColumnType<RecordType> = ColumnType<RecordType> & {
  minWidth?: number;
};

export interface ResizableTableProps<RecordType extends object> extends Omit<
  TableProps<RecordType>,
  'columns' | 'components'
> {
  columns: ResizableColumnType<RecordType>[];
}

/** 生成列的稳定 key：优先 key，其次字符串 dataIndex，最后退化为列下标 */
const getColumnKey = <RecordType extends object>(
  column: ResizableColumnType<RecordType>,
  index: number,
) =>
  String(
    column.key ??
      (typeof column.dataIndex === 'string'
        ? column.dataIndex
        : `column-${index}`),
  );

/**
 * 支持表头拖拽调宽的 antd Table 封装。
 * 每列需声明数字 width 作为初始宽度（按显示内容设置），可通过 minWidth 限定最小宽度；
 * 拖拽只更新组件内状态，不影响调用方传入的 columns。
 */
export default function ResizableTable<RecordType extends object>({
  columns,
  ...restProps
}: ResizableTableProps<RecordType>) {
  /** 列 key -> 拖拽后的宽度；未拖拽的列回退到 columns 声明的 width */
  const [resizedWidths, setResizedWidths] = useState<Record<string, number>>(
    {},
  );

  const startColumnResize = useCallback(
    (columnKey: string, startWidth: number, minWidth: number) =>
      (event: React.MouseEvent<HTMLSpanElement>) => {
        event.preventDefault();
        event.stopPropagation();
        const startX = event.clientX;

        const handleMouseMove = (moveEvent: MouseEvent) => {
          const nextWidth = Math.max(
            minWidth,
            Math.round(startWidth + moveEvent.clientX - startX),
          );
          setResizedWidths((prev) =>
            prev[columnKey] === nextWidth
              ? prev
              : { ...prev, [columnKey]: nextWidth },
          );
        };
        const stopResize = () => {
          window.removeEventListener('mousemove', handleMouseMove);
          window.removeEventListener('mouseup', stopResize);
          document.body.style.cursor = '';
        };

        document.body.style.cursor = 'col-resize';
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', stopResize);
      },
    [],
  );

  const mergedColumns = useMemo(
    () =>
      columns.map((column, index) => {
        const columnKey = getColumnKey(column, index);
        const width = resizedWidths[columnKey] ?? column.width;
        const minWidth = column.minWidth ?? DEFAULT_MIN_COLUMN_WIDTH;
        const resizable = typeof width === 'number';
        const originalOnHeaderCell = column.onHeaderCell;
        return {
          ...column,
          width,
          onHeaderCell: () => ({
            ...originalOnHeaderCell?.(
              column as Parameters<
                NonNullable<ColumnType<RecordType>['onHeaderCell']>
              >[0],
              index,
            ),
            resizable,
            onColumnResizeStart: resizable
              ? startColumnResize(columnKey, width, minWidth)
              : undefined,
          }),
        };
      }),
    [columns, resizedWidths, startColumnResize],
  );

  return (
    <Table<RecordType>
      {...restProps}
      columns={mergedColumns}
      components={{ header: { cell: ResizableHeaderCell } }}
    />
  );
}
