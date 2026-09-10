import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useDisbursementsControllerList,
  useDisbursementsControllerReverse,
} from '@rental-hub/api-client';
import { makeDisbursement } from '../../test/factories';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import DisbursementListPage from './DisbursementListPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useDisbursementsControllerList: vi.fn(),
    useDisbursementsControllerReverse: vi.fn(),
  };
});

const disbursementsQuery = createQueryMock({ items: [], total: 0 });
const reverseMock = createMutationMock();

function setupPage(items: unknown[], total = items.length) {
  disbursementsQuery.hook.mockImplementation(() => ({
    data: { data: { items, total } },
    isLoading: false,
    isSuccess: true,
    refetch: disbursementsQuery.refetch,
  }));
  renderWithProviders(<DisbursementListPage />);
}

beforeEach(() => {
  mockHook(useDisbursementsControllerList, disbursementsQuery.hook);
  mockHook(useDisbursementsControllerReverse, reverseMock.hook);
});

describe('DisbursementListPage 付款流水', () => {
  it('渲染流水明细：公寓房东、金额、方式与操作人', () => {
    setupPage([
      makeDisbursement(),
      makeDisbursement({
        id: 'disb-2',
        amount: 2000,
        method: 'WECHAT',
        note: '月付房租',
        paidBy: { id: 'user-2', username: 'manager' } as never,
      }),
    ]);

    expect(screen.getAllByText('幸福公寓 - 房东王')).toHaveLength(2);
    expect(screen.getByText('1,000.00')).toBeInTheDocument();
    expect(screen.getByText('2,000.00')).toBeInTheDocument();
    expect(screen.getByText('银行转账')).toBeInTheDocument();
    expect(screen.getByText('微信')).toBeInTheDocument();
    expect(screen.getByText('月付房租')).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByText('manager')).toBeInTheDocument();
  });

  it('正向未冲正流水提供冲正入口，提交携带冲正原因', async () => {
    setupPage([makeDisbursement({ id: 'disb-9', amount: 1500 })]);

    await userEvent.click(screen.getByRole('button', { name: '冲正' }));
    expect(await screen.findByText('付款流水冲正')).toBeInTheDocument();
    expect(screen.getByText('幸福公寓 · 房东王')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('冲正原因'), '付款金额记错');
    await userEvent.click(screen.getByRole('button', { name: /确认冲正/ }));

    expect(reverseMock.mutate).toHaveBeenCalledWith({
      id: 'disb-9',
      data: { note: '付款金额记错' },
    });
  });

  it('冲正成功后刷新列表', async () => {
    setupPage([makeDisbursement()]);
    await userEvent.click(screen.getByRole('button', { name: '冲正' }));
    await userEvent.type(screen.getByLabelText('冲正原因'), '记错');
    disbursementsQuery.refetch.mockClear();

    reverseMock.triggerSuccess(undefined);

    await waitFor(() => expect(disbursementsQuery.refetch).toHaveBeenCalled());
  });

  it('红冲流水不提供冲正入口并标注状态', () => {
    setupPage([
      makeDisbursement({ id: 'disb-3', amount: -1000, reversalOfId: 'disb-1' }),
    ]);

    expect(screen.getByText('红冲流水')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '冲正' }),
    ).not.toBeInTheDocument();
  });

  it('负向流水不提供冲正入口', () => {
    setupPage([makeDisbursement({ id: 'disb-4', amount: -300 })]);

    expect(
      screen.queryByRole('button', { name: '冲正' }),
    ).not.toBeInTheDocument();
  });

  it('空态展示付款引导文案', () => {
    setupPage([], 0);

    expect(
      screen.getByText('还没有付款记录，向房东付款后会显示在这里'),
    ).toBeInTheDocument();
  });
});
