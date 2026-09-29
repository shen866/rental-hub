import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import {
  useInvestmentsControllerCreate,
  useInvestmentsControllerGetById,
  useInvestmentsControllerUpdate,
} from '@rental-hub/api-client';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import {
  createMutationMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import { makeInvestmentScenario } from '../../test/factories';
import { FORM_DEFAULT_VALUES } from '../../lib/investment/defaults';
import InvestmentFormPage from './InvestmentFormPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useInvestmentsControllerCreate: vi.fn(),
    useInvestmentsControllerGetById: vi.fn(),
    useInvestmentsControllerUpdate: vi.fn(),
  };
});

/** getById 响应 mock：detailQuery.data 为 { status, data } 形态 */
function mockGetById(scenario?: InvestmentScenarioDto) {
  mockHook(
    useInvestmentsControllerGetById,
    () =>
      ({
        data: scenario ? { status: 200, data: scenario } : undefined,
        isLoading: false,
      }) as never,
  );
}

function renderNew() {
  return renderWithProviders(
    <Routes>
      <Route path="/investments/new" element={<InvestmentFormPage />} />
    </Routes>,
    { route: '/investments/new' },
  );
}

describe('InvestmentFormPage（新建）', () => {
  beforeEach(() => {
    mockHook(useInvestmentsControllerCreate, createMutationMock().hook);
    mockHook(useInvestmentsControllerUpdate, createMutationMock().hook);
    mockGetById(undefined);
  });

  it('以默认参数渲染 6 个参数分区', () => {
    renderNew();

    for (const title of [
      '基本信息',
      '前期投入',
      '收入假设',
      '成本假设',
      '融资（可选）',
      '退出与折现',
    ]) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }
    // 项目名称为空时显示占位默认值
    expect(screen.getByPlaceholderText('未命名项目')).toBeInTheDocument();
  });

  it('校验拦截非法参数且不提交', async () => {
    const create = createMutationMock();
    mockHook(useInvestmentsControllerCreate, create.hook);

    renderNew();

    const yearsInput = screen.getByLabelText('承包年限（年）');
    await userEvent.clear(yearsInput);
    await userEvent.type(yearsInput, '0');
    await userEvent.click(screen.getByRole('button', { name: '保存并查看' }));

    expect(await screen.findByText('承包年限须为 1–30')).toBeInTheDocument();
    expect(create.mutate).not.toHaveBeenCalled();
  });

  it('提交时以表单值调用创建接口', async () => {
    const create = createMutationMock<{ data: { id: string } }>();
    mockHook(useInvestmentsControllerCreate, create.hook);

    renderNew();

    await userEvent.type(screen.getByLabelText('项目名称'), ' test');
    await userEvent.click(screen.getByRole('button', { name: '保存并查看' }));

    await waitFor(() => {
      expect(create.mutate).toHaveBeenCalledWith({
        data: { ...FORM_DEFAULT_VALUES, name: '未命名项目 test' },
      });
    });
  });
});

describe('InvestmentFormPage（编辑）', () => {
  it('加载已有方案参数到表单', async () => {
    mockHook(useInvestmentsControllerUpdate, createMutationMock().hook);
    mockHook(useInvestmentsControllerCreate, createMutationMock().hook);
    mockGetById(makeInvestmentScenario({ name: '旧方案', occupancy: 80 }));

    renderWithProviders(
      <Routes>
        <Route path="/investments/:id/edit" element={<InvestmentFormPage />} />
      </Routes>,
      { route: '/investments/s1/edit' },
    );

    expect(await screen.findByDisplayValue('旧方案')).toBeInTheDocument();
    // InputNumber precision=2，显示两位小数
    expect(screen.getByLabelText('平均出租率（%）')).toHaveDisplayValue(
      '80.00',
    );
  });
});
