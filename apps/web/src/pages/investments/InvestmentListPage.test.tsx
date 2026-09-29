import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  useInvestmentsControllerList,
  useInvestmentsControllerRemove,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  renderWithProviders,
  mockHook,
} from '../../test/utils';
import { makeInvestmentScenario } from '../../test/factories';
import InvestmentListPage from './InvestmentListPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useInvestmentsControllerList: vi.fn(),
    useInvestmentsControllerRemove: vi.fn(),
  };
});

function renderPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/investments" element={<InvestmentListPage />} />
    </Routes>,
    { route: '/investments' },
  );
}

describe('InvestmentListPage', () => {
  it('展示方案的 IRR、总投入与静态回收期摘要', () => {
    const updatedAt = '2026-09-20T10:00:00.000Z';
    const list = createQueryMock({
      items: [makeInvestmentScenario({ updatedAt })],
      total: 1,
    });
    mockHook(useInvestmentsControllerList, list.hook);

    renderPage();

    expect(screen.getByText('幸福公寓测算')).toBeInTheDocument();
    // 默认参数模型：IRR ≈ -15.36%，总投入 42 万，期内无法回收
    expect(screen.getByText('-15.36 %')).toBeInTheDocument();
    expect(screen.getByText('42 万')).toBeInTheDocument();
    expect(
      screen.getByText(dayjs(updatedAt).format('YYYY-MM-DD HH:mm')),
    ).toBeInTheDocument();
  });

  it('空列表展示引导新建的空状态', () => {
    const list = createQueryMock({ items: [], total: 0 });
    mockHook(useInvestmentsControllerList, list.hook);

    renderPage();

    expect(
      screen.getByText('还没有测算方案，新建方案并录入参数后会显示在这里'),
    ).toBeInTheDocument();
  });

  it('删除需确认并调用删除接口', async () => {
    const list = createQueryMock({
      items: [makeInvestmentScenario()],
      total: 1,
    });
    mockHook(useInvestmentsControllerList, list.hook);
    const remove = createMutationMock();
    mockHook(useInvestmentsControllerRemove, remove.hook);

    renderPage();

    await userEvent.click(screen.getByRole('button', { name: '删除' }));
    const confirmButtons = screen.getAllByRole('button', { name: '删除' });
    await userEvent.click(confirmButtons[confirmButtons.length - 1]);

    expect(remove.mutate).toHaveBeenCalledWith({ id: 's1' });
  });
});
