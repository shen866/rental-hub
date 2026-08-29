import { fireEvent, render, screen } from '@testing-library/react';
import PaginationBar from './PaginationBar';

describe('PaginationBar', () => {
  it('展示总条数', () => {
    render(
      <PaginationBar total={42} page={1} pageSize={10} onChange={vi.fn()} />,
    );
    expect(screen.getByText('共 42 条')).toBeInTheDocument();
  });

  it('首页时上一页禁用、下一页可用', () => {
    render(
      <PaginationBar total={42} page={1} pageSize={10} onChange={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: '‹' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '›' })).toBeEnabled();
  });

  it('末页时下一页禁用', () => {
    render(
      <PaginationBar total={42} page={5} pageSize={10} onChange={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: '›' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '‹' })).toBeEnabled();
  });

  it('总页数不超过 7 时直接展示全部页码', () => {
    render(
      <PaginationBar total={25} page={1} pageSize={10} onChange={vi.fn()} />,
    );
    for (const n of [1, 2, 3]) {
      expect(
        screen.getByRole('button', { name: String(n) }),
      ).toBeInTheDocument();
    }
    expect(screen.queryByText('…')).not.toBeInTheDocument();
  });

  it('总页数超过 7 时用省略号折叠', () => {
    render(
      <PaginationBar total={100} page={5} pageSize={10} onChange={vi.fn()} />,
    );
    // 期望窗口：1 2 … 4 5 6 … 9 10
    const ellipsis = screen.getAllByText('…');
    expect(ellipsis).toHaveLength(2);
    for (const n of [1, 2, 4, 5, 6, 9, 10]) {
      expect(
        screen.getByRole('button', { name: String(n) }),
      ).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: '3' })).not.toBeInTheDocument();
  });

  it('点击页码触发 onChange', () => {
    const onChange = vi.fn();
    render(
      <PaginationBar total={42} page={1} pageSize={10} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('点击上一页/下一页不会越界', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PaginationBar total={42} page={2} pageSize={10} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '‹' }));
    expect(onChange).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: '›' }));
    expect(onChange).toHaveBeenCalledWith(3);

    // 首页点上一页按钮（disabled）不触发
    onChange.mockClear();
    rerender(
      <PaginationBar total={42} page={1} pageSize={10} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '‹' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
