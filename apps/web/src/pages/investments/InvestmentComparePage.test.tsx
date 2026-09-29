import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import {
  useInvestmentsControllerGetById,
  useInvestmentsControllerList,
} from '@rental-hub/api-client';
import {
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import { makeInvestmentScenario } from '../../test/factories';
import InvestmentComparePage from './InvestmentComparePage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useInvestmentsControllerGetById: vi.fn(),
    useInvestmentsControllerList: vi.fn(),
  };
});

// jsdom 无 canvas，图表组件替换为占位节点
vi.mock('../../components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../components')>();
  return { ...actual, EChart: () => <div data-testid="echart" /> };
});

function mockScenarios() {
  const scenarioA = makeInvestmentScenario({ id: 's1', name: '方案甲' });
  const scenarioB = makeInvestmentScenario({
    id: 's2',
    name: '方案乙',
    occupancy: 95,
  });
  mockHook(
    useInvestmentsControllerList,
    createQueryMock({ items: [scenarioA, scenarioB], total: 2 }).hook,
  );
  mockHook(useInvestmentsControllerGetById, ((id: string) => ({
    data: { status: 200, data: id === 's1' ? scenarioA : scenarioB },
    isLoading: false,
  })) as never);
}

describe('InvestmentComparePage', () => {
  it('按 query 参数加载两方案并渲染对比表', async () => {
    mockScenarios();
    renderWithProviders(
      <Routes>
        <Route
          path="/investments/compare"
          element={<InvestmentComparePage />}
        />
      </Routes>,
      { route: '/investments/compare?a=s1&b=s2' },
    );

    expect(await screen.findByText('指标对比')).toBeInTheDocument();
    // 列头为方案名
    expect(
      screen.getByRole('columnheader', { name: '方案甲' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: '方案乙' }),
    ).toBeInTheDocument();
    // 10 行指标 + IRR 行展示百分数（出租率 95% 的方案乙 IRR ≈ -4.35%）
    expect(screen.getByText('IRR（%）')).toBeInTheDocument();
    expect(screen.getByText('-4.35')).toBeInTheDocument();
    // 累计现金流走势图
    expect(screen.getByTestId('echart')).toBeInTheDocument();
  });
});
