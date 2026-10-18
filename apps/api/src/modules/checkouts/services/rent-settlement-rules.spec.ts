import { BadRequestException } from '@nestjs/common';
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

  it('按月结算不能填写日租金或转换日期', () => {
    expect(() =>
      validateRentSettlement(lease, { dailyRent: 100 }, utc('2025-03-15')),
    ).toThrow('按月结算不能填写日租金或转换日期');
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

  it('转日租起始日缺省时推导为最后一个完整租赁月起始日', () => {
    const dto = {
      rentSettlementMode: RentSettlementMode.DAILY,
      dailyRent: 100,
    };

    expect(() =>
      validateRentSettlement(lease, dto, utc('2025-03-15')),
    ).not.toThrow();
    expect(dto).toMatchObject({ dailyRentStartDate: '2025-03-01' });
  });

  it('转日租起始日必须是租赁月边界', () => {
    expect(() =>
      validateRentSettlement(
        lease,
        {
          rentSettlementMode: RentSettlementMode.DAILY,
          dailyRent: 100,
          dailyRentStartDate: '2025-03-10',
        },
        utc('2025-03-15'),
      ),
    ).toThrow(BadRequestException);
  });

  it('转日租起始日不能晚于退租日', () => {
    expect(() =>
      validateRentSettlement(
        lease,
        {
          rentSettlementMode: RentSettlementMode.DAILY,
          dailyRent: 100,
          dailyRentStartDate: '2025-04-01',
        },
        utc('2025-03-01'),
      ),
    ).toThrow('转日租起始日须为起租日或后续租赁月起始日，且不能晚于退租日');
  });
});
