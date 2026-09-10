import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  usePaymentsControllerList,
  usePaymentsControllerReverse,
} from '@rental-hub/api-client';
import { makeBill, makeLease, makePayment } from '../../test/factories';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import PaymentListPage from './PaymentListPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    usePaymentsControllerList: vi.fn(),
    usePaymentsControllerReverse: vi.fn(),
  };
});

function makeLeaseOf(roomNo: string, tenantName: string) {
  return makeLease({
    id: `lease-${roomNo}`,
    room: {
      id: `room-${roomNo}`,
      roomNo,
      apartmentId: 'apt-1',
      status: 'OCCUPIED',
      apartment: { id: 'apt-1', name: '幸福公寓' },
    } as never,
    tenant: { id: `tenant-${roomNo}`, name: tenantName } as never,
  });
}

const paymentsQuery = createQueryMock({ items: [], total: 0 });
const reverseMock = createMutationMock();

function setupPage(items: unknown[], total = items.length) {
  paymentsQuery.hook.mockImplementation(() => ({
    data: { data: { items, total } },
    isLoading: false,
    isSuccess: true,
    refetch: paymentsQuery.refetch,
  }));
  renderWithProviders(<PaymentListPage />);
}

beforeEach(() => {
  mockHook(usePaymentsControllerList, paymentsQuery.hook);
  mockHook(usePaymentsControllerReverse, reverseMock.hook);
});

describe('PaymentListPage 收款流水', () => {
  it('渲染流水明细：房间租客、金额、方式与操作人', () => {
    setupPage([
      makePayment(),
      makePayment({
        id: 'pay-2',
        amount: 500,
        discountAmount: 50,
        method: 'ALIPAY',
        note: '押金抵扣后补差',
        bill: makeBill({ lease: makeLeaseOf('202', '李四') }),
        recordedBy: { id: 'user-2', username: 'manager' } as never,
      }),
    ]);

    expect(screen.getByText('101 - 张三')).toBeInTheDocument();
    expect(screen.getByText('202 - 李四')).toBeInTheDocument();
    expect(screen.getByText('1,000.00')).toBeInTheDocument();
    expect(screen.getByText('500.00')).toBeInTheDocument();
    expect(screen.getByText('微信')).toBeInTheDocument();
    expect(screen.getByText('支付宝')).toBeInTheDocument();
    expect(screen.getByText('押金抵扣后补差')).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByText('manager')).toBeInTheDocument();
    expect(screen.getByText('共 2 条')).toBeInTheDocument();
  });

  it('账单缺少房间信息时回退展示账单号前 8 位', () => {
    setupPage([makePayment({ billId: 'abcdefgh1234', bill: undefined })]);

    expect(screen.getByText('账单 abcdefgh')).toBeInTheDocument();
  });

  it('合计行汇总实收与减免', () => {
    setupPage([
      makePayment(),
      makePayment({
        id: 'pay-2',
        amount: 500,
        discountAmount: 50,
      }),
    ]);

    const row = screen.getByText('合计（2 笔）').closest('tr') as HTMLElement;
    expect(within(row).getByText('1,500.00')).toBeInTheDocument();
    expect(within(row).getByText('50.00')).toBeInTheDocument();
  });

  it('无减免时合计行减免列显示占位符', () => {
    setupPage([makePayment()]);

    const row = screen.getByText('合计（1 笔）').closest('tr') as HTMLElement;
    expect(within(row).getByText('1,000.00')).toBeInTheDocument();
    expect(within(row).getByText('-')).toBeInTheDocument();
  });

  it('按方式筛选时携带 method 参数重新请求', async () => {
    setupPage([makePayment()]);
    expect(vi.mocked(usePaymentsControllerList)).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
    });

    // 点击 .ant-select 根节点打开下拉（placeholder 节点 pointer-events: none）；
    // role="option" 命中的是虚拟列表隐藏无障碍节点，可见选项用 title 定位
    const selectRoot = document.querySelector('.ant-select');
    await userEvent.click(selectRoot);
    await userEvent.click(await screen.findByTitle('微信'));

    await waitFor(() =>
      expect(vi.mocked(usePaymentsControllerList)).toHaveBeenLastCalledWith({
        method: 'WECHAT',
        page: 1,
        pageSize: 20,
      }),
    );
  });

  it('空态展示收款引导文案', () => {
    setupPage([], 0);

    expect(
      screen.getByText('还没有收款记录，收到租金后会显示在这里'),
    ).toBeInTheDocument();
  });

  it('正向未冲正流水提供冲正入口，提交携带冲正原因', async () => {
    setupPage([makePayment({ id: 'pay-9', amount: 1000 })]);

    await userEvent.click(screen.getByRole('button', { name: '冲正' }));
    expect(await screen.findByText('收款流水冲正')).toBeInTheDocument();
    expect(screen.getByText('冲正对象')).toBeInTheDocument();
    expect(screen.getByText('101 · 张三')).toBeInTheDocument();

    // 未填原因时提交被必填校验拦截
    await userEvent.click(screen.getByRole('button', { name: /确认冲正/ }));
    expect(await screen.findByText('请填写冲正原因')).toBeInTheDocument();
    expect(reverseMock.mutate).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('冲正原因'), '金额记错');
    await userEvent.click(screen.getByRole('button', { name: /确认冲正/ }));

    expect(reverseMock.mutate).toHaveBeenCalledWith({
      id: 'pay-9',
      data: { note: '金额记错' },
    });
  });

  it('负向流水不提供冲正入口', () => {
    setupPage([makePayment({ id: 'pay-3', amount: -300 })]);

    expect(
      screen.queryByRole('button', { name: '冲正' }),
    ).not.toBeInTheDocument();
  });

  it('已冲正与红冲流水标注状态且不可再冲正', () => {
    setupPage([
      makePayment({ id: 'pay-4', amount: 800, reversedAt: '2026-01-02' }),
      makePayment({
        id: 'pay-5',
        amount: -800,
        reversalOfId: 'pay-4',
      }),
    ]);

    expect(screen.getByText('已冲正')).toBeInTheDocument();
    expect(screen.getByText('红冲流水')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '冲正' }),
    ).not.toBeInTheDocument();
  });
});
