import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { HomeFunctionGrid } from './HomeFunctionGrid';

const entryLabels = [
  '租客与房东',
  '拿房合同',
  '抄表',
  '退租',
  '账单',
  '经营账本',
  '押金与费用',
  '投资测算',
  '数据迁入',
  '团队权限',
];

function CurrentPath() {
  return <output data-testid="current-path">{useLocation().pathname}</output>;
}

function renderFunctionGrid() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<HomeFunctionGrid />} />
        <Route path="*" element={<CurrentPath />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('工作台功能入口', () => {
  it('按业务分组展示全部二级功能', () => {
    renderFunctionGrid();

    const region = screen.getByLabelText('全部功能');
    expect(within(region).getAllByRole('button')).toHaveLength(
      entryLabels.length,
    );
    for (const label of entryLabels) {
      expect(within(region).getByRole('button', { name: label })).toBeVisible();
    }
    expect(screen.getByRole('heading', { name: '租赁运营' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '财务与资产' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '组织与数据' })).toBeVisible();
  });

  it('点击经营账本进入对应页面', async () => {
    const user = userEvent.setup();
    renderFunctionGrid();

    await user.click(screen.getByRole('button', { name: '经营账本' }));

    expect(screen.getByTestId('current-path')).toHaveTextContent('/finance');
  });
});
