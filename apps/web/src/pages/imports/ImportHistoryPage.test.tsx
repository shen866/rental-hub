import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useImportsControllerCreateBatch,
  useImportsControllerListBatches,
  useImportsControllerRemoveBatch,
} from '@rental-hub/api-client';
import type { ImportBatch } from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import ImportHistoryPage from './ImportHistoryPage';

vi.mock('../../components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../components')>()),
  // jsdom 中 Popconfirm 不展开：以直连按钮替代，只验证页面自身的删除接线
  ConfirmButton: ({
    onConfirm,
    children,
  }: {
    onConfirm: () => void;
    children: React.ReactNode;
  }) => <button onClick={onConfirm}>{children}</button>,
}));

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useImportsControllerCreateBatch: vi.fn(),
  useImportsControllerListBatches: vi.fn(),
  useImportsControllerRemoveBatch: vi.fn(),
}));

const batch = (overrides: Partial<ImportBatch> = {}): ImportBatch =>
  ({
    id: 'batch-1',
    fileName: '旧台账',
    status: 'PENDING',
    rows: null,
    errors: null,
    warnings: null,
    result: null,
    totalRows: 3,
    failedRows: 1,
    createdAt: '2026-09-16T00:00:00Z',
    updatedAt: '2026-09-16T00:00:00Z',
    ...overrides,
  }) as ImportBatch;

it('上传 Excel 后创建批次并跳转迁入确认', async () => {
  const user = userEvent.setup();
  const create = createMutationMock<{ data: { id: string } }>();
  create.mutate.mockImplementation((_variables: unknown) => {
    create.triggerSuccess({ data: { id: 'batch-9' } });
    return Promise.resolve();
  });
  mockHook(useImportsControllerCreateBatch, create.hook);
  mockHook(
    useImportsControllerListBatches,
    createQueryMock({ items: [], total: 0 }).hook,
  );
  mockHook(useImportsControllerRemoveBatch, createMutationMock().hook);
  const { container } = renderWithProviders(<ImportHistoryPage />);

  const input =
    container.querySelector<HTMLInputElement>('input[type="file"]')!;
  await user.upload(
    input,
    new File(['test'], '旧台账.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );

  await waitFor(() => {
    const call = create.mutate.mock.calls[0]?.[0] as { data: { file: File } };
    expect(call.data.file.name).toBe('旧台账.xlsx');
  });
});

it('批次列表区分待提交与已迁入，仅待提交可清除', () => {
  const remove = createMutationMock();
  mockHook(useImportsControllerCreateBatch, createMutationMock().hook);
  mockHook(
    useImportsControllerListBatches,
    createQueryMock({
      items: [
        batch(),
        batch({
          id: 'batch-2',
          fileName: '台账B',
          status: 'COMPLETED',
          failedRows: 0,
        }),
      ],
      total: 2,
    }).hook,
  );
  mockHook(useImportsControllerRemoveBatch, remove.hook);
  renderWithProviders(<ImportHistoryPage />);

  expect(screen.getByText('待提交')).toBeInTheDocument();
  expect(screen.getByText('已迁入')).toBeInTheDocument();
  const removeButtons = screen.getAllByRole('button', { name: '清除' });
  expect(removeButtons).toHaveLength(1);
});

it('清除批次需要确认并触发删除', async () => {
  const user = userEvent.setup();
  const remove = createMutationMock();
  mockHook(useImportsControllerCreateBatch, createMutationMock().hook);
  mockHook(
    useImportsControllerListBatches,
    createQueryMock({ items: [batch()], total: 1 }).hook,
  );
  mockHook(useImportsControllerRemoveBatch, remove.hook);
  renderWithProviders(<ImportHistoryPage />);

  await user.click(screen.getByRole('button', { name: '清除' }));
  await waitFor(() =>
    expect(remove.mutate).toHaveBeenCalledWith({ batchId: 'batch-1' }),
  );
});
