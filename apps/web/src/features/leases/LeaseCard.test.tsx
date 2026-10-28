import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { Bill, Lease } from '@rental-hub/api-client';
import LeaseCard from './LeaseCard';

const lease = {
  id: 'lease-1',
  status: 'ACTIVE',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  tenant: { name: '张三', phone: '13800000000' },
  room: { roomNo: '201', apartment: { name: '寓序公寓' } },
} as Lease;
const bill = { id: 'bill-1' } as Bill;

function renderCard() {
  const onPay = vi.fn();
  render(
    <MemoryRouter>
      <LeaseCard lease={lease} pending={1200} bill={bill} onPay={onPay} />
    </MemoryRouter>,
  );
  return onPay;
}

describe('活跃租约卡片', () => {
  it('提供可直接拨号的租客联系方式', () => {
    renderCard();

    expect(screen.getByRole('link', { name: '致电 张三' })).toHaveAttribute(
      'href',
      'tel:13800000000',
    );
  });

  it('收款操作对应当前租约的待收账单', async () => {
    const user = userEvent.setup();
    const onPay = renderCard();

    await user.click(screen.getByRole('button', { name: /收款/ }));

    expect(onPay).toHaveBeenCalledWith(bill);
  });
});
