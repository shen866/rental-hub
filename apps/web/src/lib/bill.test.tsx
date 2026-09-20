import type { Bill, BillItem } from '@rental-hub/api-client';
import { render } from '@testing-library/react';
import { billName, depositBillName, renderBillContent } from './bill';

function makeItem(
  category: BillItem['category'],
  amount: number,
  name?: string,
): BillItem {
  return { category, amount, name } as unknown as BillItem;
}

function makeBill(
  items: BillItem[],
  source: Bill['source'] = 'PERIODIC',
): Bill {
  return { items, source } as unknown as Bill;
}

describe('depositBillName', () => {
  it('返回押金条目的名称', () => {
    const bill = makeBill([
      makeItem('RENT', 1000),
      makeItem('DEPOSIT', 500, '钥匙押金'),
    ]);
    expect(depositBillName(bill)).toBe('钥匙押金');
  });

  it('无押金条目时返回 undefined', () => {
    const bill = makeBill([makeItem('RENT', 1000)]);
    expect(depositBillName(bill)).toBeUndefined();
  });

  it('items 为 null 时返回 undefined', () => {
    expect(depositBillName({ items: null })).toBeUndefined();
  });
});

describe('billName', () => {
  it('优先取服务端 name 字段（数据模型层按来源语义命名）', () => {
    const bill = makeBill([], 'SETTLEMENT');
    bill.billingDate = '2026-09-20';
    bill.name = '退租结算';
    expect(billName(bill)).toBe('退租结算');
  });

  it('name 为空时按来源兜底：周期账单按账期月份展示', () => {
    const bill = makeBill([], 'PERIODIC');
    bill.billingDate = '2026-09-05';
    expect(billName(bill)).toBe('2026-09 账期');
  });

  it('退租结算账单注明「退租结算」，不与普通账期混淆', () => {
    const bill = makeBill([], 'SETTLEMENT');
    bill.billingDate = '2026-09-20';
    expect(billName(bill)).toBe('退租结算（2026-09）');
  });

  it('押金账单取押金条目名，无条目时回退来源标签', () => {
    const named = makeBill([makeItem('DEPOSIT', 500, '房间押金')], 'DEPOSIT');
    expect(billName(named)).toBe('房间押金');
    const unnamed = makeBill([], 'DEPOSIT');
    expect(billName(unnamed)).toBe('押金');
  });
});

describe('renderBillContent', () => {
  it('无条目时回退到账单来源标签', () => {
    const { container } = render(
      <>{renderBillContent(makeBill([], 'DEPOSIT'))}</>,
    );
    expect(container.textContent).toBe('押金');
  });

  it('按类目聚合同类条目金额', () => {
    const bill = makeBill([makeItem('RENT', 1000), makeItem('RENT', 500)]);
    const { container } = render(<>{renderBillContent(bill)}</>);
    expect(container.textContent).toBe('租金 1,500.00');
  });

  it('按固定顺序展示类目并用 ＋ 连接', () => {
    const bill = makeBill([
      makeItem('UTILITY', 120),
      makeItem('FEE', 80),
      makeItem('RENT', 2000),
    ]);
    const { container } = render(<>{renderBillContent(bill)}</>);
    expect(container.textContent).toBe(
      '租金 2,000.00 ＋ 附加费 80.00 ＋ 水电 120.00',
    );
  });

  it('押金类目聚合展示为「押金」（首期合并押金条目可能多笔）', () => {
    const bill = makeBill([
      makeItem('RENT', 2000),
      makeItem('DEPOSIT', 500, '房间押金'),
      makeItem('DEPOSIT', 300, '钥匙押金'),
    ]);
    const { container } = render(<>{renderBillContent(bill)}</>);
    expect(container.textContent).toBe('租金 2,000.00 ＋ 押金 800.00');
  });
});
