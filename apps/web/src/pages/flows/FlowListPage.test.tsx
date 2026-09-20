import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useDisbursementsControllerList,
  useDisbursementsControllerReverse,
  usePaymentsControllerList,
  usePaymentsControllerReverse,
} from '@rental-hub/api-client';
import {
  makeBill,
  makeDisbursement,
  makeLease,
  makePayment,
} from '../../test/factories';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import FlowListPage from './FlowListPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    usePaymentsControllerList: vi.fn(),
    usePaymentsControllerReverse: vi.fn(),
    useDisbursementsControllerList: vi.fn(),
    useDisbursementsControllerReverse: vi.fn(),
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
const paymentsReverseMock = createMutationMock();
const disbursementsQuery = createQueryMock({ items: [], total: 0 });
const disbursementsReverseMock = createMutationMock();

function setupPage({
  paymentItems = [],
  paymentTotal = paymentItems.length,
  disbursementItems = [],
  disbursementTotal = disbursementItems.length,
}: {
  paymentItems?: unknown[];
  paymentTotal?: number;
  disbursementItems?: unknown[];
  disbursementTotal?: number;
} = {}) {
  paymentsQuery.hook.mockImplementation(() => ({
    data: { data: { items: paymentItems, total: paymentTotal } },
    isLoading: false,
    isSuccess: true,
    refetch: paymentsQuery.refetch,
  }));
  disbursementsQuery.hook.mockImplementation(() => ({
    data: { data: { items: disbursementItems, total: disbursementTotal } },
    isLoading: false,
    isSuccess: true,
    refetch: disbursementsQuery.refetch,
  }));
  renderWithProviders(<FlowListPage />);
}

async function switchToDisbursementTab() {
  await userEvent.click(screen.getByRole('tab', { name: '付款流水' }));
}

beforeEach(() => {
  mockHook(usePaymentsControllerList, paymentsQuery.hook);
  mockHook(usePaymentsControllerReverse, paymentsReverseMock.hook);
  mockHook(useDisbursementsControllerList, disbursementsQuery.hook);
  mockHook(useDisbursementsControllerReverse, disbursementsReverseMock.hook);
});

describe('FlowListPage 收支流水', () => {
  it('默认展示收款流水 Tab，页头为收支流水', () => {
    setupPage({ paymentItems: [makePayment()] });

    expect(screen.getByText('收支流水')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '收款流水' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '付款流水' })).toBeInTheDocument();
    expect(screen.getByText('幸福公寓 · 101 · 张三')).toBeInTheDocument();
  });

  it('收款流水：渲染房间租客、金额、方式与操作人', () => {
    setupPage({
      paymentItems: [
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
      ],
    });

    expect(screen.getByText('幸福公寓 · 101 · 张三')).toBeInTheDocument();
    expect(screen.getByText('幸福公寓 · 202 · 李四')).toBeInTheDocument();
    expect(screen.getByText('1,000.00')).toBeInTheDocument();
    expect(screen.getByText('500.00')).toBeInTheDocument();
    expect(screen.getByText('微信')).toBeInTheDocument();
    expect(screen.getByText('支付宝')).toBeInTheDocument();
    expect(screen.getByText('押金抵扣后补差')).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByText('manager')).toBeInTheDocument();
    expect(screen.getByText('共 2 条')).toBeInTheDocument();
  });

  it('收款流水：账单缺少房间信息时回退展示账单号前 8 位', () => {
    setupPage({
      paymentItems: [makePayment({ billId: 'abcdefgh1234', bill: undefined })],
    });

    expect(screen.getByText('账单 abcdefgh')).toBeInTheDocument();
  });

  it('收款流水：合计行汇总实收与减免', () => {
    setupPage({
      paymentItems: [
        makePayment(),
        makePayment({ id: 'pay-2', amount: 500, discountAmount: 50 }),
      ],
    });

    const row = screen.getByText('合计（2 笔）').closest('tr') as HTMLElement;
    expect(within(row).getByText('1,500.00')).toBeInTheDocument();
    expect(within(row).getByText('50.00')).toBeInTheDocument();
  });

  it('收款流水：无减免时合计行减免列显示占位符', () => {
    setupPage({ paymentItems: [makePayment()] });

    const row = screen.getByText('合计（1 笔）').closest('tr') as HTMLElement;
    expect(within(row).getByText('1,000.00')).toBeInTheDocument();
    expect(within(row).getByText('-')).toBeInTheDocument();
  });

  it('收款流水：按方式筛选时携带 method 参数重新请求', async () => {
    setupPage({ paymentItems: [makePayment()] });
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

  it('收款流水：空态展示收款引导文案', () => {
    setupPage();

    expect(
      screen.getByText('还没有收款记录，收到租金后会显示在这里'),
    ).toBeInTheDocument();
  });

  it('收款流水：正向未冲正流水提供冲正入口，提交携带冲正原因', async () => {
    setupPage({ paymentItems: [makePayment({ id: 'pay-9', amount: 1000 })] });

    // rc-tabs 容器下 getByRole 在 jsdom 中极慢（dom-accessibility-api 全文档计算），
    // 列表行内操作按钮改用文本查询
    await userEvent.click(screen.getByText('撤销'));
    expect(await screen.findByText('撤销收款流水')).toBeInTheDocument();
    expect(screen.getByText('撤销对象')).toBeInTheDocument();
    // 表格「收款对象」列与撤销弹窗「撤销对象」均展示 公寓·房间·租客
    expect(screen.getAllByText('幸福公寓 · 101 · 张三')).toHaveLength(2);

    // 未填原因时提交被必填校验拦截
    await userEvent.click(screen.getByRole('button', { name: /确认撤销/ }));
    expect(await screen.findByText('请填写撤销原因')).toBeInTheDocument();
    expect(paymentsReverseMock.mutate).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('撤销原因'), '金额记错');
    await userEvent.click(screen.getByRole('button', { name: /确认撤销/ }));

    expect(paymentsReverseMock.mutate).toHaveBeenCalledWith({
      id: 'pay-9',
      data: { note: '金额记错' },
    });
  });

  it('收款流水：负向流水不提供冲正入口', () => {
    setupPage({ paymentItems: [makePayment({ id: 'pay-3', amount: -300 })] });

    expect(
      screen.queryByRole('button', { name: '撤销' }),
    ).not.toBeInTheDocument();
  });

  it('收款流水：已冲正与红冲流水标注状态且不可再冲正', () => {
    setupPage({
      paymentItems: [
        makePayment({ id: 'pay-4', amount: 800, reversedAt: '2026-01-02' }),
        makePayment({ id: 'pay-5', amount: -800, reversalOfId: 'pay-4' }),
      ],
    });

    expect(screen.getByText('已撤销')).toBeInTheDocument();
    expect(screen.getByText('撤销流水')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '撤销' }),
    ).not.toBeInTheDocument();
  });

  it('付款流水：切换 Tab 后渲染公寓房东、金额、方式与操作人', async () => {
    setupPage({
      disbursementItems: [
        makeDisbursement(),
        makeDisbursement({
          id: 'disb-2',
          amount: 2000,
          method: 'WECHAT',
          note: '月付房租',
          paidBy: { id: 'user-2', username: 'manager' } as never,
        }),
      ],
    });
    await switchToDisbursementTab();

    expect(screen.getAllByText('幸福公寓 - 房东王')).toHaveLength(2);
    expect(screen.getByText('2,000.00')).toBeInTheDocument();
    expect(screen.getByText('银行转账')).toBeInTheDocument();
    expect(screen.getByText('月付房租')).toBeInTheDocument();
    expect(screen.getByText('manager')).toBeInTheDocument();
  });

  it('付款流水：正向未冲正流水提供冲正入口，提交携带冲正原因', async () => {
    setupPage({
      disbursementItems: [makeDisbursement({ id: 'disb-9', amount: 1500 })],
    });
    await switchToDisbursementTab();

    await userEvent.click(screen.getByText('撤销'));
    expect(await screen.findByText('撤销付款流水')).toBeInTheDocument();
    expect(screen.getByText('幸福公寓 · 房东王')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('撤销原因'), '付款金额记错');
    await userEvent.click(screen.getByRole('button', { name: /确认撤销/ }));

    expect(disbursementsReverseMock.mutate).toHaveBeenCalledWith({
      id: 'disb-9',
      data: { note: '付款金额记错' },
    });
  });

  it('付款流水：冲正成功后刷新列表', async () => {
    setupPage({ disbursementItems: [makeDisbursement()] });
    await switchToDisbursementTab();
    await userEvent.click(screen.getByText('撤销'));
    await userEvent.type(screen.getByLabelText('撤销原因'), '记错');
    disbursementsQuery.refetch.mockClear();

    disbursementsReverseMock.triggerSuccess(undefined);

    await waitFor(() => expect(disbursementsQuery.refetch).toHaveBeenCalled());
  });

  it('付款流水：红冲流水不提供冲正入口并标注状态', async () => {
    setupPage({
      disbursementItems: [
        makeDisbursement({
          id: 'disb-3',
          amount: -1000,
          reversalOfId: 'disb-1',
        }),
      ],
    });
    await switchToDisbursementTab();

    expect(screen.getByText('撤销流水')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '撤销' }),
    ).not.toBeInTheDocument();
  });

  it('付款流水：空态展示付款引导文案', async () => {
    setupPage();
    await switchToDisbursementTab();

    expect(
      screen.getByText('还没有付款记录，向房东付款后会显示在这里'),
    ).toBeInTheDocument();
  });
});
