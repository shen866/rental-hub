import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usePaymentsControllerList } from '@rental-hub/api-client';
import { makeBill, makeLease, makePayment } from '../../test/factories';
import {
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import PaymentListPage from './PaymentListPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return { ...actual, usePaymentsControllerList: vi.fn() };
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

  it('空态展示暂无数据', () => {
    setupPage([], 0);

    // antd Empty 的 svg title 与描述文案各出现一次
    expect(screen.getAllByText('暂无数据').length).toBeGreaterThan(0);
  });
});
