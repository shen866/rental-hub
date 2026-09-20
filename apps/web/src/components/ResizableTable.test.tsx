import { fireEvent } from '@testing-library/react';
import { renderWithProviders } from '../test/utils';
import ResizableTable, { DEFAULT_MIN_COLUMN_WIDTH } from './ResizableTable';
import type { ResizableColumnType } from './ResizableTable';

interface Row {
  id: number;
  name: string;
  note: string;
}

const dataSource: Row[] = [
  { id: 1, name: '张三', note: '备注一' },
  { id: 2, name: '李四', note: '备注二' },
];

function setup(columns: ResizableColumnType<Row>[]) {
  renderWithProviders(
    <ResizableTable<Row>
      rowKey="id"
      columns={columns}
      dataSource={dataSource}
      scroll={{ x: 'max-content' }}
    />,
  );
}

/** 按表头文本找到该列的表头单元格 */
const getHeaderByTitle = (title: string) => {
  const th = Array.from(document.querySelectorAll('th')).find((cell) =>
    cell.textContent?.includes(title),
  );
  expect(th).toBeDefined();
  return th as HTMLElement;
};

/** 按表头文本找到该列的拖拽手柄 */
const getHandleByTitle = (title: string) => {
  const handle = getHeaderByTitle(title).querySelector('.ux-col-resize-handle');
  expect(handle).not.toBeNull();
  return handle as HTMLElement;
};

/** 找到与表头顺序一致的 colgroup 中第 index 个 col 的宽度样式 */
const getColWidth = (index: number) => {
  const col = document.querySelectorAll('colgroup col').item(index);
  return col.getAttribute('style') ?? '';
};

const dragHandle = (handle: HTMLElement, deltaX: number) => {
  fireEvent.mouseDown(handle, { clientX: 200 });
  fireEvent.mouseMove(window, { clientX: 200 + deltaX });
  fireEvent.mouseUp(window);
};

describe('ResizableTable', () => {
  it('渲染列声明的初始宽度到 colgroup', () => {
    setup([
      { title: '姓名', dataIndex: 'name', key: 'name', width: 120 },
      { title: '备注', dataIndex: 'note', key: 'note', width: 200 },
    ]);
    expect(getColWidth(0)).toContain('120px');
    expect(getColWidth(1)).toContain('200px');
  });

  it('向右拖拽表头手柄后列宽增加', () => {
    setup([{ title: '姓名', dataIndex: 'name', key: 'name', width: 120 }]);
    dragHandle(getHandleByTitle('姓名'), 40);
    expect(getColWidth(0)).toContain('160px');
  });

  it('拖拽宽度不会小于列声明的 minWidth', () => {
    setup([
      {
        title: '姓名',
        dataIndex: 'name',
        key: 'name',
        width: 120,
        minWidth: 100,
      },
    ]);
    dragHandle(getHandleByTitle('姓名'), -200);
    expect(getColWidth(0)).toContain('100px');
  });

  it('未声明 minWidth 时使用默认最小宽度', () => {
    setup([{ title: '姓名', dataIndex: 'name', key: 'name', width: 120 }]);
    dragHandle(getHandleByTitle('姓名'), -200);
    expect(getColWidth(0)).toContain(`${DEFAULT_MIN_COLUMN_WIDTH}px`);
  });

  it('未声明数字 width 的列不渲染拖拽手柄', () => {
    setup([{ title: '备注', dataIndex: 'note', key: 'note' }]);
    expect(
      getHeaderByTitle('备注').querySelector('.ux-col-resize-handle'),
    ).toBeNull();
  });

  it('固定列表头保留 sticky 定位（antd 6 只内联 inset-inline-end，sticky 依赖样式表类）', () => {
    renderWithProviders(
      <ResizableTable<Row>
        rowKey="id"
        columns={[
          { title: '姓名', dataIndex: 'name', key: 'name', width: 120 },
          {
            title: '操作',
            key: 'actions',
            width: 140,
            fixed: 'right',
            render: () => '编辑',
          },
        ]}
        dataSource={dataSource}
        scroll={{ x: 'max-content' }}
      />,
    );
    const fixedHeader = getHeaderByTitle('操作');
    expect(fixedHeader.style.position).toBe('sticky');
    expect(fixedHeader.style.insetInlineEnd).toBe('0px');
  });
});
