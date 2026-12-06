import { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import { BillStatementItem } from '../entities/bill-statement-item.entity';
import { BillStatement } from '../entities/bill-statement.entity';
import { Bill } from '../entities/bill.entity';
import { BillCategory } from '../entities/receivable.types';
import { compareReceivables } from './receivable-order';

const bill = (
  id: string,
  period: string,
  category = BillCategory.RENT,
  name = '房租',
  depositType?: DepositType,
) =>
  Object.assign(new Bill(), {
    id,
    billingCycleStart: new Date(period),
    category,
    name,
    depositType,
  });

describe('合并收款费用顺序', () => {
  it('日期按实际时间排序，不依赖星期文案或 UUID', () => {
    const later = bill('a', '2026-11-23');
    const earlier = bill('z', '2026-10-24');
    expect([later, earlier].sort(compareReceivables)).toEqual([earlier, later]);
  });
  it('交租日决定收款先后，不使用计费周期起点', () => {
    const earlierDue = bill('a', '2026-12-01');
    earlierDue.dueDate = new Date('2026-11-01');
    const laterDue = bill('b', '2026-10-01');
    laterDue.dueDate = new Date('2026-12-01');
    expect([laterDue, earlierDue].sort(compareReceivables)).toEqual([
      earlierDue,
      laterDue,
    ]);
  });

  it('整单与费用日期跨月时，以所属整单交租日决定先后', () => {
    const first = bill('a', '2026-12-01');
    first.dueDate = new Date('2027-01-10');
    first.issuance = Object.assign(new BillStatementItem(), {
      statement: Object.assign(new BillStatement(), {
        dueDate: new Date('2026-12-10'),
      }),
    });
    const later = bill('b', '2026-12-20');
    expect([later, first].sort(compareReceivables)).toEqual([first, later]);
  });

  it('同期先租金和费用，再收房间及钥匙押金', () => {
    const period = '2026-11-23';
    const entries = [
      bill('a', period, BillCategory.DEPOSIT, '钥匙押金', DepositType.KEY),
      bill('b', period, BillCategory.DEPOSIT, '房间押金', DepositType.ROOM),
      bill('c', period, BillCategory.FEE, '管理费'),
      bill('d', period),
    ];
    expect(entries.sort(compareReceivables).map((entry) => entry.name)).toEqual(
      ['房租', '管理费', '房间押金', '钥匙押金'],
    );
  });
});
