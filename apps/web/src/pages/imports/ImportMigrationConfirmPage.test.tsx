import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import {
  useMigrationImportsControllerAddBatchRow,
  useMigrationImportsControllerConfirmBatch,
  useMigrationImportsControllerDeleteBatchRow,
  useMigrationImportsControllerGetBatch,
  useMigrationImportsControllerRemoveBatch,
  useMigrationImportsControllerUpdateBatchRow,
  useMigrationImportsControllerUploadBatchFile,
} from '@rental-hub/api-client';
import type { ImportBatch } from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import ImportMigrationConfirmPage from './ImportMigrationConfirmPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useMigrationImportsControllerGetBatch: vi.fn(),
  useMigrationImportsControllerUpdateBatchRow: vi.fn(),
  useMigrationImportsControllerAddBatchRow: vi.fn(),
  useMigrationImportsControllerDeleteBatchRow: vi.fn(),
  useMigrationImportsControllerConfirmBatch: vi.fn(),
  useMigrationImportsControllerRemoveBatch: vi.fn(),
  useMigrationImportsControllerUploadBatchFile: vi.fn(),
}));

const batch = (overrides: Partial<ImportBatch> = {}): ImportBatch =>
  ({
    id: 'batch-1',
    fileName: '旧台账',
    status: 'PENDING',
    rows: {
      apartments: [
        {
          rowNumber: 2,
          apartmentCode: 'GY-001',
          apartmentName: '阳光公寓',
          landlordName: '李四',
          startDate: '2026-01-01',
          rentAmount: 5000,
        },
      ],
      leases: [
        {
          rowNumber: 2,
          apartmentCode: 'GY-001',
          roomNo: '0101',
          startDate: '2026-01-01',
          rentAmount: 1800,
          tenantName: '张三',
          waterUnitPrice: 4.5,
          powerUnitPrice: 1.2,
          waterBaseline: 128,
          powerBaseline: 3000,
        },
      ],
    },
    errors: [
      {
        rowNumber: 2,
        sheet: 'leases',
        field: 'rentAmount',
        message: '不能为负数',
      },
    ],
    warnings: [
      {
        rowNumber: 2,
        sheet: 'leases',
        message: '租客姓名或手机号为空，迁入后将建立占位租客',
      },
    ],
    result: null,
    totalRows: 2,
    failedRows: 1,
    createdAt: '2026-09-16T00:00:00Z',
    updatedAt: '2026-09-16T00:00:00Z',
    ...overrides,
  }) as ImportBatch;

/** 确认页依赖路由参数，需要挂到匹配的 Route 下渲染 */
function renderConfirmPage() {
  return renderWithProviders(
    <Routes>
      <Route
        path="/imports/migration/batches/:batchId"
        element={<ImportMigrationConfirmPage />}
      />
    </Routes>,
    { route: '/imports/migration/batches/batch-1' },
  );
}

function setupBatch(overrides: Partial<ImportBatch> = {}) {
  const update = createMutationMock();
  mockHook(
    useMigrationImportsControllerGetBatch,
    createQueryMock(batch(overrides)).hook,
  );
  mockHook(useMigrationImportsControllerUpdateBatchRow, update.hook);
  mockHook(useMigrationImportsControllerAddBatchRow, createMutationMock().hook);
  mockHook(
    useMigrationImportsControllerDeleteBatchRow,
    createMutationMock().hook,
  );
  mockHook(
    useMigrationImportsControllerConfirmBatch,
    createMutationMock().hook,
  );
  mockHook(useMigrationImportsControllerRemoveBatch, createMutationMock().hook);
  mockHook(
    useMigrationImportsControllerUploadBatchFile,
    createMutationMock().hook,
  );
  return { update };
}

/** 切到「租约台账」页签，返回该页签面板（初始只渲染活动页签，激活后两个页签都在 DOM 中） */
async function switchToLeasesTab(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('tab', { name: /租约台账/ }));
  return screen.getByRole('tabpanel', { name: /租约台账/ });
}

/**
 * 表格行内的「编辑」按钮用可见文本查询而非 role 查询：
 * jsdom 30 的 getComputedStyle 对深层嵌套（Table + Tabs）元素在 role 查询的
 * isInaccessible 无障碍计算中存在随 DOM 深度指数增长的性能缺陷，会导致测试进程卡死。
 */
const clickRowEdit = async (
  user: ReturnType<typeof userEvent.setup>,
  scope: { getAllByText: (text: string) => HTMLElement[] } = screen,
) => {
  await user.click(scope.getAllByText('编辑')[0]);
};

it('校验失败时禁止提交，错误与提示只出现在对应工作表', async () => {
  const user = userEvent.setup();
  setupBatch();
  renderConfirmPage();

  // 错误属于「租约台账」，「公寓台账」页签不应展示
  expect(screen.getByText('GY-001')).toBeInTheDocument();
  expect(screen.queryByText(/不能为负数/)).not.toBeInTheDocument();
  expect(
    screen.getByText(/1 行未通过校验，修正后才能提交迁入/),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /提交迁入/ })).toBeDisabled();

  await user.click(screen.getByRole('tab', { name: /租约台账/ }));
  expect(screen.getByText(/租金：不能为负数/)).toBeInTheDocument();
  expect(screen.getByText(/迁入后将建立占位租客/)).toBeInTheDocument();
});

it('仅带提示的行在校验问题列展示提示且可提交', async () => {
  const user = userEvent.setup();
  setupBatch({
    errors: [],
    failedRows: 0,
    warnings: [
      {
        rowNumber: 2,
        sheet: 'leases',
        message: '结束日期早于今天，迁入后转为不定期租约，持续占用出账',
      },
    ],
  });
  renderConfirmPage();

  const panel = await switchToLeasesTab(user);
  expect(screen.getByText(/全部通过校验，可以提交迁入/)).toBeInTheDocument();
  expect(
    screen.getByText(/结束日期早于今天，迁入后转为不定期租约/),
  ).toBeInTheDocument();
  expect(within(panel).queryByText('通过')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /提交迁入/ })).toBeEnabled();
});

it('已迁入批次展示两个工作表的逐行结果与经营入口', () => {
  setupBatch({
    status: 'COMPLETED',
    failedRows: 0,
    errors: [],
    warnings: [],
    result: {
      apartments: [
        {
          rowNumber: 2,
          apartmentId: 'apt-1',
          masterLeaseId: 'ml-1',
          landlordId: 'll-1',
          apartmentCreated: true,
          landlordCreated: false,
        },
      ],
      leases: [
        {
          rowNumber: 2,
          leaseRef: 'ZL0001',
          leaseId: 'lease-1',
          action: 'CREATED',
        },
      ],
    } as unknown as ImportBatch['result'],
  });
  renderConfirmPage();

  expect(
    screen.getByText(/迁入完成：接管公寓 1 套，新建租约 1 份，更新 0 份/),
  ).toBeInTheDocument();
  expect(screen.getByText('ZL0001')).toBeInTheDocument();
  expect(screen.getByText('GY-001')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: '前往公寓房间' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: '前往租约管理' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /提交迁入/ }),
  ).not.toBeInTheDocument();
});

it('编辑行保存后按工作表与行号提交字段集合', async () => {
  const user = userEvent.setup();
  const { update } = setupBatch();
  renderConfirmPage();

  const panel = await switchToLeasesTab(user);
  await clickRowEdit(user, within(panel));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: '保存' }));

  await waitFor(() =>
    expect(update.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        batchId: 'batch-1',
        sheet: 'leases',
        rowNumber: 2,
        data: {
          set: expect.objectContaining({
            apartmentCode: 'GY-001',
            startDate: '2026-01-01',
            rentAmount: 1800,
            depositAmount: null,
          }),
        },
      }),
    ),
  );
});

it('编辑弹窗回显当前行的文本、数字与日期字段', async () => {
  const user = userEvent.setup();
  setupBatch();
  renderConfirmPage();

  await clickRowEdit(user);
  const dialog = await screen.findByRole('dialog');

  expect(
    (dialog.querySelector('#apartmentCode') as HTMLInputElement).value,
  ).toBe('GY-001');
  expect(
    (dialog.querySelector('#apartmentName') as HTMLInputElement).value,
  ).toBe('阳光公寓');
  // InputNumber 按 precision=2 展示两位小数
  expect((dialog.querySelector('#rentAmount') as HTMLInputElement).value).toBe(
    '5000.00',
  );
  expect((dialog.querySelector('#startDate') as HTMLInputElement).value).toBe(
    '2026-01-01',
  );
});
