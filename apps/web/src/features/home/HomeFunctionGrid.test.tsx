import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { HomeFunctionGrid } from './HomeFunctionGrid';

const entryLabels = [
  '房源',
  '租客与房东',
  '租约',
  '账单',
  '拿房合同',
  '投资测算',
  '抄表',
  '收款',
  '退租',
  '对账',
];

function CurrentPath() {
  return <output data-testid="current-path">{useLocation().pathname}</output>;
}

function renderFunctionGrid(firstUnpaidBillId?: string) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="/"
          element={<HomeFunctionGrid firstUnpaidBillId={firstUnpaidBillId} />}
        />
        <Route path="*" element={<CurrentPath />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('工作台功能入口', () => {
  it('展示全部日常经营入口', () => {
    renderFunctionGrid();

    const region = screen.getByRole('region', { name: '日常功能' });
    const buttons = within(region).getAllByRole('button');
    expect(buttons).toHaveLength(entryLabels.length);
    for (const label of entryLabels) {
      expect(within(region).getByRole('button', { name: label })).toBeVisible();
    }
  });

  it('点击房源入口进入房源页面', async () => {
    const user = userEvent.setup();
    renderFunctionGrid();

    await user.click(screen.getByRole('button', { name: '房源' }));

    expect(screen.getByTestId('current-path')).toHaveTextContent('/apartments');
  });

  it('有待收账单时收款进入该账单详情', async () => {
    const user = userEvent.setup();
    renderFunctionGrid('bill-1');

    await user.click(screen.getByRole('button', { name: '收款' }));

    expect(screen.getByTestId('current-path')).toHaveTextContent(
      '/bills/bill-1',
    );
  });

  it('没有待收账单时收款进入账单列表', async () => {
    const user = userEvent.setup();
    renderFunctionGrid();

    await user.click(screen.getByRole('button', { name: '收款' }));

    expect(screen.getByTestId('current-path')).toHaveTextContent('/bills');
  });
});
