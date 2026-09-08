import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useImportsControllerConfirm,
  useImportsControllerPreview,
  useImportsControllerList,
  useImportsControllerRefresh,
  useImportsControllerDetail,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import ImportHistoryPage from './ImportHistoryPage';

vi.mock('./ImportBatchTable', () => ({ ImportBatchTable: () => null }));
vi.mock('./ImportHandoverPage', () => ({
  ImportHandoverPanel: ({ batchId }: { batchId: string }) => (
    <div>任务检查区 {batchId}</div>
  ),
}));
vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useImportsControllerConfirm: vi.fn(),
  useImportsControllerPreview: vi.fn(),
  useImportsControllerList: vi.fn(),
  useImportsControllerRefresh: vi.fn(),
  useImportsControllerDetail: vi.fn(),
}));
const previewResult = {
  batchId: 'saved-task',
  totalRows: 1,
  validRows: 1,
  invalidRows: 0,
  errors: [],
  warnings: [],
  stats: {},
  options: {
    sourceName: '旧台账',
    takeoverDate: '2026-09-01',
    mode: 'INITIAL',
  },
};
const preview = vi.fn().mockResolvedValue({ data: previewResult });
const confirm = vi.fn().mockResolvedValue({
  data: { batchId: 'saved-task', successRows: 1, failedRows: 0 },
});
const batches = createQueryMock([]);
const refresh = createMutationMock();
beforeEach(() => {
  mockHook(useImportsControllerPreview, () => ({
    mutateAsync: preview,
    isPending: false,
  }));
  mockHook(useImportsControllerConfirm, () => ({
    mutateAsync: confirm,
    isPending: false,
  }));
  mockHook(useImportsControllerList, batches.hook);
  mockHook(useImportsControllerRefresh, refresh.hook);
  mockHook(useImportsControllerDetail, () => ({ data: undefined }));
});

it('文件与日期在同一页，上传后自动保存并进入当前任务检查', async () => {
  const user = userEvent.setup();
  const { container } = renderWithProviders(<ImportHistoryPage />);
  expect(screen.queryByText('任务信息')).not.toBeInTheDocument();
  expect(screen.getByText('检查并启用', { exact: true })).toBeInTheDocument();
  const input =
    container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const file = new File(['test'], '旧台账.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  await user.upload(input, file);
  expect(screen.getByLabelText('台账来源')).toHaveValue('旧台账');
  await user.type(
    screen.getByLabelText('从哪天开始用本系统管理'),
    '2026-09-01',
  );
  await user.tab();
  await user.click(screen.getByRole('button', { name: '上传并检查' }));
  await waitFor(() =>
    expect(preview).toHaveBeenCalledWith({
      data: {
        file,
        sourceName: '旧台账',
        takeoverDate: '2026-09-01',
        mode: 'INITIAL',
      },
    }),
  );
  await waitFor(() =>
    expect(confirm).toHaveBeenCalledWith({ data: { batchId: 'saved-task' } }),
  );
  await screen.findByText('任务检查区 saved-task');
});

it('重新打开保存的任务直接恢复检查页面', () => {
  renderWithProviders(<ImportHistoryPage />, {
    route: '/imports/history?batchId=saved-task',
  });
  expect(screen.getByText('任务检查区 saved-task')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '上传并检查' }),
  ).not.toBeInTheDocument();
});
