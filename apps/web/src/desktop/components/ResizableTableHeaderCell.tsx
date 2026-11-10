import type { MouseEvent as ReactMouseEvent, ThHTMLAttributes } from 'react';

export type ResizableHeaderCellProps =
  ThHTMLAttributes<HTMLTableCellElement> & {
    /** 是否渲染列宽拖拽手柄（列拥有数字 width 时为 true，由 ResizableTable 注入） */
    resizable?: boolean;
    /** 拖拽开始回调（由 ResizableTable 注入） */
    onColumnResizeStart?: (event: ReactMouseEvent<HTMLSpanElement>) => void;
  };

/**
 * 可拖拽调宽的表头单元格。
 * antd Table 未提供列宽拖拽能力，这里通过 Table 公开的 components.header.cell API
 * 渲染原生 th 并附加拖拽手柄；透传 antd 注入的 props（className/style 等）以保留默认样式。
 * antd 6 对固定列只内联 inset 偏移与 CSS 变量，sticky 定位由样式表类生效，
 * 这里仅在未显式给出 position 时补充：固定列补 sticky，普通列补 relative 以定位手柄。
 */
export default function ResizableHeaderCell({
  resizable,
  onColumnResizeStart,
  children,
  style,
  ...restProps
}: ResizableHeaderCellProps) {
  const isFixedColumn =
    style?.insetInlineStart != null || style?.insetInlineEnd != null;
  return (
    <th
      {...restProps}
      style={{
        ...style,
        position: style?.position ?? (isFixedColumn ? 'sticky' : 'relative'),
      }}
    >
      {children}
      {resizable && (
        <span
          aria-hidden
          className="ux-col-resize-handle"
          onMouseDown={onColumnResizeStart}
          onClick={(event) => event.stopPropagation()}
        />
      )}
    </th>
  );
}
