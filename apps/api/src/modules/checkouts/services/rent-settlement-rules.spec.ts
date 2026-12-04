import { checkoutRentPeriod } from '../../leases/entities/rental-month';
import { RentCycle } from '../../leases/entities/lease.entity';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { validateRentSettlement } from './rent-settlement-rules';
import { buildLease, utc } from '../testing/checkout-test-harness';

describe('validateRentSettlement（退租日期与日租转换参数校验）', () => {
  const lease = buildLease();

  it('按月结算且未填写日租参数时通过', () => {
    expect(() =>
      validateRentSettlement(lease, {}, utc('2025-03-15')),
    ).not.toThrow();
  });

  it('退租日早于起租日时拒绝', () => {
    expect(() => validateRentSettlement(lease, {}, utc('2024-12-31'))).toThrow(
      '退租日不能早于起租日',
    );
  });

  it('按月结算不能填写日租金', () => {
    expect(() =>
      validateRentSettlement(lease, { dailyRent: 100 }, utc('2025-03-15')),
    ).toThrow('按月结算不能填写日租金');
  });

  it('转日租必须填写独立日租金', () => {
    expect(() =>
      validateRentSettlement(
        lease,
        { rentSettlementMode: RentSettlementMode.DAILY },
        utc('2025-03-15'),
      ),
    ).toThrow('转日租必须填写独立日租金');
  });

  it.each([
    ['2024-02-29', RentCycle.MONTHLY, '2024-02-29', 1, 30],
    ['2024-03-01', RentCycle.QUARTERLY, '2024-01-31', 31, 59],
    ['2024-04-29', RentCycle.QUARTERLY, '2024-01-31', 90, 0],
    ['2025-01-30', RentCycle.YEARLY, '2024-01-31', 366, 0],
  ] as const)(
    '按付款周期计算 %s %s 已住和剩余天数',
    (date, rentCycle, startDate, occupiedDays, remainingDays) => {
      expect(
        checkoutRentPeriod(
          buildLease({
            startDate: utc('2024-01-31'),
            endDate: null,
            rentCycle,
          }),
          date,
        ),
      ).toEqual({ startDate, occupiedDays, remainingDays });
    },
  );
});
