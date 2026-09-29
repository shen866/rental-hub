import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import {
  useInvestmentsControllerGetById,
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
import InvestmentDetailPage from './InvestmentDetailPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useInvestmentsControllerGetById: vi.fn(),
    useInvestmentsControllerList: vi.fn(),
    useInvestmentsControllerRemove: vi.fn(),
  };
});

// jsdom 无 canvas，图表组件替换为占位节点
vi.mock('../../components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../components')>();
  return { ...actual, EChart: () => <div data-testid="echart" /> };
});

function renderDetail() {
  return renderWithProviders(
    <Routes>
      <Route path="/investments/:id" element={<InvestmentDetailPage />} />
    </Routes>,
    { route: '/investments/s1' },
  );
}

function mockDetail() {
  mockHook(
    useInvestmentsControllerGetById,
    () =>
      ({
        data: { status: 200, data: makeInvestmentScenario() },
        isLoading: false,
      }) as never,
  );
  mockHook(
    useInvestmentsControllerList,
    createQueryMock({ items: [], total: 0 }).hook,
  );
}

describe('InvestmentDetailPage', () => {
  it('渲染投资概览、指标卡与现金流明细', async () => {
    mockDetail();
    renderDetail();

    // 指标卡：默认参数 IRR ≈ -15.36%
    expect(await screen.findByText('-15.36 %')).toBeInTheDocument();
    expect(screen.getByText('投资概览')).toBeInTheDocument();
    // 总投入与自有资金均为 42 万
    expect(screen.getAllByText('42 万')).toHaveLength(2);
    // 首年收入 540000
    expect(screen.getByText('54 万')).toBeInTheDocument();
    // 年度现金流明细
    expect(screen.getByText('第 1 年')).toBeInTheDocument();
    expect(screen.getByText('540,000.00')).toBeInTheDocument();
    // 图表占位
    expect(screen.getByTestId('echart')).toBeInTheDocument();
  });

  it('点击指标卡打开计算过程 Drawer', async () => {
    mockDetail();
    renderDetail();

    await userEvent.click(await screen.findByText('-15.36 %'));

    expect(
      await screen.findByText('内部收益率 IRR · 计算过程'),
    ).toBeInTheDocument();
    expect(screen.getByText('求解目标与参数')).toBeInTheDocument();
    expect(screen.getByText('现金流序列')).toBeInTheDocument();
  });

  it('无贷款时 CoC 卡片不可点击、不打开计算过程', async () => {
    mockDetail();
    renderDetail();

    expect(await screen.findByText('现金回报率 CoC')).toBeInTheDocument();
    await userEvent.click(screen.getByText('现金回报率 CoC'));

    // 值为「—」的指标不打开计算过程 Drawer
    expect(
      screen.queryByText('现金回报率 CoC · 计算过程'),
    ).not.toBeInTheDocument();
  });

  it('删除后返回列表', async () => {
    mockDetail();
    const remove = createMutationMock();
    mockHook(useInvestmentsControllerRemove, remove.hook);

    renderDetail();

    await userEvent.click(await screen.findByRole('button', { name: '删除' }));
    const confirmButtons = screen.getAllByRole('button', { name: '删除' });
    await userEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => {
      expect(remove.mutate).toHaveBeenCalledWith({ id: 's1' });
    });
  });
});
