import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useImportsControllerRefresh,
  useImportsControllerRowValues,
  useImportsControllerUpdateRowValues,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import type { StructuredImportError } from './import-history-columns';
import { ImportErrorWorkbench } from './ImportErrorWorkbench';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useImportsControllerRowValues: vi.fn(),
  useImportsControllerUpdateRowValues: vi.fn(),
  useImportsControllerRefresh: vi.fn(),
}));

const rowError = (
  index: number,
  overrides: Partial<StructuredImportError> = {},
): StructuredImportError => ({
  row: `历史账单 第${index + 2}行`,
  column: '原应收合计',
  message: `第${index}条金额错误`,
  sheet: '历史账单',
  rowNumber: index + 2,
  field: 'totalAmount',
  category: '金额',
  leaseRef: 'L001',
  ...overrides,
});

const rowValues = createQueryMock({
  fileValues: { totalAmount: 1800 },
  values: { totalAmount: 1800 },
  corrections: {},
});
const updateRowValues = createMutationMock();
const refresh = createMutationMock<{ data: unknown }>();

/** 展开面板按用例替换行数据 */
function mockRowValues(dto: unknown) {
  mockHook(useImportsControllerRowValues, (() => ({
    data: { data: dto },
    isLoading: false,
  })) as never);
}

beforeEach(() => {
  mockHook(useImportsControllerRowValues, rowValues.hook);
  mockHook(useImportsControllerUpdateRowValues, updateRowValues.hook);
  mockHook(useImportsControllerRefresh, refresh.hook);
  vi.mocked(useImportsControllerRowValues).mockClear();
  updateRowValues.mutate.mockClear();
  refresh.mutate.mockClear();
});

function renderWorkbench(
  errors: StructuredImportError[],
  onRefreshed?: (preview: unknown) => void,
) {
  return renderWithProviders(
    <ImportErrorWorkbench
      batchId="batch-1"
      errors={errors}
      onRefreshed={onRefreshed}
    />,
  );
}

const summaryOf = (count: number) =>
  `共 ${count} 条错误；展开行可在线修正，保存后自动重新校验`;

const selectOption = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  option: string,
) => {
  await user.click(screen.getByLabelText(label));
  await user.click(await screen.findByTitle(option));
};

it('按工作表筛选后仅显示匹配错误', async () => {
  const user = userEvent.setup();
  renderWorkbench([
    rowError(0),
    rowError(1, {
      sheet: '租约台账',
      row: '租约台账 第3行',
      category: '日期',
    }),
  ]);

  expect(screen.getByText(summaryOf(2))).toBeInTheDocument();
  await selectOption(user, '工作表', '租约台账');

  expect(screen.getByText(summaryOf(1))).toBeInTheDocument();
  expect(screen.getByText('租约台账 第3行')).toBeInTheDocument();
  expect(screen.queryByText('历史账单 第2行')).not.toBeInTheDocument();
});

it('按错误类型筛选后行数正确', async () => {
  const user = userEvent.setup();
  renderWorkbench([
    rowError(0, { category: '金额' }),
    rowError(1, {
      category: '日期',
      field: 'billingDate',
      column: '出账日期',
    }),
    rowError(2, { category: '金额' }),
  ]);

  await selectOption(user, '错误类型', '日期');

  expect(screen.getByText(summaryOf(1))).toBeInTheDocument();
});

it('关键词按租约编号匹配错误', async () => {
  const user = userEvent.setup();
  renderWorkbench([
    rowError(0, { leaseRef: 'L001' }),
    rowError(1, { leaseRef: 'L002' }),
  ]);

  await user.type(screen.getByLabelText('关键词'), 'L002');

  expect(screen.getByText('历史账单 第3行')).toBeInTheDocument();
  expect(screen.queryByText('历史账单 第2行')).not.toBeInTheDocument();
});

it('分页：25 条错误翻到第二页后渲染 5 条', async () => {
  const user = userEvent.setup();
  renderWorkbench(Array.from({ length: 25 }, (_, index) => rowError(index)));

  expect(screen.getByText('第0条金额错误')).toBeInTheDocument();
  expect(screen.queryByText('第20条金额错误')).not.toBeInTheDocument();

  await user.click(screen.getByTitle('2'));

  expect(screen.getByText('第20条金额错误')).toBeInTheDocument();
  expect(screen.queryByText('第0条金额错误')).not.toBeInTheDocument();
  expect(screen.getByText(summaryOf(25))).toBeInTheDocument();
});

it('筛选结果为空时显示提示', async () => {
  const user = userEvent.setup();
  renderWorkbench([rowError(0)]);

  await user.type(screen.getByLabelText('关键词'), '不存在的编号');

  expect(screen.getByText('当前筛选无错误')).toBeInTheDocument();
});

it('在线修正：修改金额保存后触发重校验，set 带上差异字段', async () => {
  const user = userEvent.setup();
  const onRefreshed = vi.fn();
  renderWorkbench([rowError(0)], onRefreshed);

  await user.click(screen.getByRole('button', { name: '展开修正' }));

  const input = screen.getByLabelText('原应收合计');
  fireEvent.change(input, { target: { value: '2000' } });
  await user.click(screen.getByRole('button', { name: '保存修正' }));

  expect(updateRowValues.mutate).toHaveBeenCalledWith({
    batchId: 'batch-1',
    sheet: '历史账单',
    rowNumber: 2,
    data: { set: { totalAmount: 2000 } },
  });

  updateRowValues.triggerSuccess({
    data: { corrections: { totalAmount: 2000 } },
  });

  expect(refresh.mutate).toHaveBeenCalledWith({ batchId: 'batch-1' });

  refresh.triggerSuccess({ data: { batchId: 'batch-1', errors: [] } });

  expect(onRefreshed).toHaveBeenCalledWith({ batchId: 'batch-1', errors: [] });
});

it('在线修正：日期列渲染 DatePicker，文本列渲染 Input', async () => {
  const user = userEvent.setup();
  mockRowValues({
    fileValues: { startDate: '2026/07/01', tenantName: '张三' },
    values: { startDate: '2026-07-01', tenantName: '张三' },
    corrections: {},
  });
  renderWorkbench([
    rowError(0, {
      sheet: '租约台账',
      row: '租约台账 第3行',
      rowNumber: 3,
      field: 'startDate',
      column: '租约开始日期',
      category: '日期',
    }),
    rowError(1, {
      sheet: '租约台账',
      row: '租约台账 第3行',
      message: '租客姓名必填',
      rowNumber: 3,
      field: 'tenantName',
      column: '租客姓名',
      category: '必填缺失',
    }),
  ]);

  await user.click(screen.getAllByRole('button', { name: '展开修正' })[0]);

  expect(screen.getByLabelText('租约开始日期')).toHaveValue('2026-07-01');
  expect(screen.getByLabelText('租客姓名')).toHaveValue('张三');
});

it('已修正字段带标识，点击还原后以 revert 提交', async () => {
  const user = userEvent.setup();
  mockRowValues({
    fileValues: { totalAmount: 1800 },
    values: { totalAmount: 2000 },
    corrections: { totalAmount: 2000 },
  });
  renderWorkbench([rowError(0)]);

  await user.click(screen.getByRole('button', { name: '展开修正' }));

  expect(screen.getByText('已修正')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: '还原' }));

  expect(updateRowValues.mutate).toHaveBeenCalledWith({
    batchId: 'batch-1',
    sheet: '历史账单',
    rowNumber: 2,
    data: { revert: ['totalAmount'] },
  });
});

it('组级错误（无行号）展开后只显示说明，不渲染表单', async () => {
  const user = userEvent.setup();
  renderWorkbench([
    {
      row: '租约台账',
      column: '租约编号',
      message: '租约编号 L009 不存在',
      sheet: '租约台账',
      category: '关联',
      leaseRef: 'L009',
    },
  ]);

  await user.click(screen.getByRole('button', { name: '展开修正' }));

  expect(
    screen.getByText('该错误属于整组数据，请按提示修正后重新校验'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '保存修正' }),
  ).not.toBeInTheDocument();
  expect(useImportsControllerRowValues).not.toHaveBeenCalled();
});

it('无差异时保存按钮禁用，且展示文件原值', async () => {
  const user = userEvent.setup();
  renderWorkbench([rowError(0)]);

  await user.click(screen.getByRole('button', { name: '展开修正' }));

  expect(screen.getByRole('button', { name: '保存修正' })).toBeDisabled();
  expect(screen.getByText('文件原值：1800')).toBeInTheDocument();
});

it('列名可空时显示占位符', () => {
  renderWorkbench([rowError(0, { column: undefined })]);

  const table = screen.getByRole('table');
  expect(within(table).getByText('—')).toBeInTheDocument();
});
