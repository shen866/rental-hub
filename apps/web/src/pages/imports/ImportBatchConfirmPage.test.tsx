import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import {
  useImportsControllerAddBatchRow,
  useImportsControllerConfirmBatch,
  useImportsControllerDeleteBatchRow,
  useImportsControllerGetBatch,
  useImportsControllerRemoveBatch,
  useImportsControllerUpdateBatchRow,
  useImportsControllerUploadBatchFile,
} from '@rental-hub/api-client';
import type { ImportBatch } from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import ImportBatchConfirmPage from './ImportBatchConfirmPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useImportsControllerGetBatch: vi.fn(),
  useImportsControllerUpdateBatchRow: vi.fn(),
  useImportsControllerAddBatchRow: vi.fn(),
  useImportsControllerDeleteBatchRow: vi.fn(),
  useImportsControllerConfirmBatch: vi.fn(),
  useImportsControllerRemoveBatch: vi.fn(),
  useImportsControllerUploadBatchFile: vi.fn(),
}));

const batch = (overrides: Partial<ImportBatch> = {}): ImportBatch =>
  ({
    id: 'batch-1',
    fileName: '旧台账',
    status: 'PENDING',
    rows: [
      {
        rowNumber: 2,
        apartmentName: '阳光公寓',
        roomNo: '0101',
        startDate: '2026-01-01',
        rentAmount: 1800,
        tenantName: '张三',
      },
    ],
    errors: [
      {
        rowNumber: 2,
        field: 'rentAmount',
        message: '不能为负数',
      },
    ],
    warnings: [
      { rowNumber: 2, message: '租客姓名或手机号为空，迁入后将建立占位租客' },
    ],
    result: null,
    totalRows: 1,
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
        path="/imports/history/batches/:batchId"
        element={<ImportBatchConfirmPage />}
      />
    </Routes>,
    { route: '/imports/history/batches/batch-1' },
  );
}

function setupBatch(overrides: Partial<ImportBatch> = {}) {
  const update = createMutationMock();
  mockHook(
    useImportsControllerGetBatch,
    createQueryMock(batch(overrides)).hook,
  );
  mockHook(useImportsControllerUpdateBatchRow, update.hook);
  mockHook(useImportsControllerAddBatchRow, createMutationMock().hook);
  mockHook(useImportsControllerDeleteBatchRow, createMutationMock().hook);
  mockHook(useImportsControllerConfirmBatch, createMutationMock().hook);
  mockHook(useImportsControllerRemoveBatch, createMutationMock().hook);
  mockHook(useImportsControllerUploadBatchFile, createMutationMock().hook);
  return { update };
}

it('校验失败时禁止提交，并列出该行的错误与提示', () => {
  setupBatch();
  renderConfirmPage();
  expect(
    screen.getByText(/1 行未通过校验，修正后才能提交迁入/),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /提交迁入/ })).toBeDisabled();
  expect(screen.getByText(/租金：不能为负数/)).toBeInTheDocument();
  expect(screen.getByText(/迁入后将建立占位租客/)).toBeInTheDocument();
});

it('仅带提示的行在校验问题列展示提示且可提交', () => {
  setupBatch({
    errors: [],
    failedRows: 0,
    warnings: [
      {
        rowNumber: 2,
        message: '结束日期早于今天，迁入后转为不定期租约，持续占用出账',
      },
    ],
  });
  renderConfirmPage();
  expect(screen.getByText(/全部通过校验，可以提交迁入/)).toBeInTheDocument();
  expect(
    screen.getByText(/结束日期早于今天，迁入后转为不定期租约/),
  ).toBeInTheDocument();
  expect(screen.queryByText('通过')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /提交迁入/ })).toBeEnabled();
});

it('已迁入批次展示逐行结果与前往租约入口', () => {
  setupBatch({
    status: 'COMPLETED',
    failedRows: 0,
    errors: [],
    warnings: [],
    result: [
      {
        rowNumber: 2,
        leaseRef: 'ZL0001',
        leaseId: 'lease-1',
        action: 'CREATED',
      },
    ],
  });
  renderConfirmPage();
  expect(
    screen.getByText(/迁入完成：新建 1 份，更新 0 份/),
  ).toBeInTheDocument();
  expect(screen.getByText('ZL0001')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /提交迁入/ }),
  ).not.toBeInTheDocument();
});

it('编辑行保存后按行号提交字段集合', async () => {
  const user = userEvent.setup();
  const { update } = setupBatch();
  renderConfirmPage();

  await user.click(screen.getAllByRole('button', { name: '编辑' })[0]);
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: '保存' }));

  await waitFor(() =>
    expect(update.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        batchId: 'batch-1',
        rowNumber: 2,
        data: {
          set: expect.objectContaining({
            apartmentName: '阳光公寓',
            startDate: '2026-01-01',
            rentAmount: 1800,
            depositAmount: null,
          }),
        },
      }),
    ),
  );
});
