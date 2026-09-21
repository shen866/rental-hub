import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';
import { renderWithProviders } from '../test/utils';
import PaymentModal from './PaymentModal';

const METHODS = [
  { value: 'WECHAT', label: '微信', emoji: '💚' },
  { value: 'ALIPAY', label: '支付宝', emoji: '💙' },
  { value: 'CASH', label: '现金', emoji: '💵' },
  { value: 'BANK_TRANSFER', label: '转账', emoji: '🏦' },
];

function setupModal(props: Partial<Parameters<typeof PaymentModal>[0]> = {}) {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  // 显式 mock 放在展开之后，避免与 Partial 里的可选函数类型组成联合类型
  renderModal({ ...props, onSubmit, onCancel });
  return { onSubmit, onCancel };
}

function renderModal(props: Partial<Parameters<typeof PaymentModal>[0]> = {}) {
  return renderWithProviders(
    <PaymentModal
      open
      direction="collect"
      title="收款登记"
      methods={METHODS}
      initialAmount={1500}
      initialMethod="WECHAT"
      onCancel={() => undefined}
      onSubmit={() => undefined}
      {...props}
    />,
  );
}

function amountInput() {
  // 金额输入框是第一个 spinbutton（减免字段是第二个）
  return screen.getAllByRole('spinbutton')[0];
}

function datePickerInput() {
  // Modal 渲染在 body portal，日期输入框需从 document 查询
  return document.querySelector('.ant-picker input') as HTMLInputElement;
}

async function changeAmount(value: string) {
  const input = amountInput();
  await userEvent.clear(input);
  if (value) await userEvent.type(input, value);
}

async function confirm() {
  await userEvent.click(screen.getByRole('button', { name: /确认收款/ }));
}

describe('PaymentModal', () => {
  it('打开时回填默认金额、默认收款方式与今天日期', async () => {
    setupModal();
    expect(amountInput()).toHaveDisplayValue('1500.00');
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /微信/ })).toBeChecked(),
    );
    expect(datePickerInput()).toHaveValue(dayjs().format('YYYY-MM-DD'));
  });

  it('从关闭到打开同样回填默认值（动态打开场景）', async () => {
    const onSubmit = vi.fn();
    const { rerender } = renderWithProviders(
      <PaymentModal
        open={false}
        direction="collect"
        title="收款登记"
        initialAmount={1500}
        initialMethod="WECHAT"
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    rerender(
      <PaymentModal
        open
        direction="collect"
        title="收款登记"
        initialAmount={1500}
        initialMethod="WECHAT"
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() => expect(amountInput()).toHaveDisplayValue('1500.00'));
    expect(datePickerInput()).toHaveValue(dayjs().format('YYYY-MM-DD'));
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /微信/ })).toBeChecked(),
    );
  });

  it('再次打开按最新 initialAmount 回填，不复用上次输入', async () => {
    const onSubmit = vi.fn();
    const { rerender } = renderWithProviders(
      <PaymentModal
        open={false}
        direction="pay"
        title="应付付款"
        initialAmount={1500}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    rerender(
      <PaymentModal
        open
        direction="pay"
        title="应付付款"
        initialAmount={1500}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() => expect(amountInput()).toHaveDisplayValue('1500.00'));
    await changeAmount('800');
    expect(amountInput()).toHaveDisplayValue('800');

    // 关闭后换一张账单重新打开：金额必须按新 initialAmount 回填
    rerender(
      <PaymentModal
        open={false}
        direction="pay"
        title="应付付款"
        initialAmount={1500}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    rerender(
      <PaymentModal
        open
        direction="pay"
        title="应付付款"
        initialAmount={2000}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() => expect(amountInput()).toHaveDisplayValue('2000.00'));
  });

  it('按钮组点击切换收款方式', async () => {
    const { onSubmit } = setupModal();
    const alipay = screen.getByRole('radio', { name: /支付宝/ });
    await userEvent.click(alipay.closest('label') as HTMLElement);
    expect(screen.getByRole('radio', { name: /支付宝/ })).toBeChecked();
    await confirm();
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'ALIPAY' }),
      ),
    );
  });

  it('金额清空后确认不提交（noStyle 校验静默拦截）', async () => {
    const { onSubmit } = setupModal();
    await changeAmount('');
    await confirm();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('修改金额后确认，onSubmit 收到表单值', async () => {
    const { onSubmit } = setupModal();
    await changeAmount('800');
    await confirm();
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 800, method: 'WECHAT' }),
      ),
    );
  });

  it('收款方向显示减免字段与金额文案', () => {
    setupModal();
    expect(screen.getByText('收款金额（元）')).toBeInTheDocument();
    expect(screen.getByText(/减免/)).toBeInTheDocument();
    expect(screen.getByText(/最多 10 元/)).toBeInTheDocument();
  });

  it('付款方向不显示减免，金额文案切换', () => {
    setupModal({ direction: 'pay', title: '付款登记' });
    expect(screen.getByText('付款金额（元）')).toBeInTheDocument();
    expect(screen.getByText('付款日期')).toBeInTheDocument();
    expect(screen.queryByText(/减免/)).not.toBeInTheDocument();
  });

  it('方式无 emoji 时渲染下拉而非按钮组', () => {
    renderModal({
      methods: [
        { value: 'BANK_TRANSFER', label: '银行转账' },
        { value: 'CASH', label: '现金' },
      ],
    });
    // Modal 渲染在 body portal，需查 document 而非 render container
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(document.querySelector('.ant-select')).toBeInTheDocument();
  });

  it('底部提示与顶部摘要透传渲染', () => {
    renderModal({
      summary: <div>待收金额 1,500.00</div>,
      hint: <span>支持部分收款</span>,
    });
    expect(screen.getByText('待收金额 1,500.00')).toBeInTheDocument();
    expect(screen.getByText('支持部分收款')).toBeInTheDocument();
  });
});
