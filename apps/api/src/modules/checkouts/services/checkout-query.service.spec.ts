import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CheckoutStatus } from '../../inspections/entities/checkout.entity';
import { CheckoutQueryService } from './checkout-query.service';
import { CHECKOUT_ALL_ACCESS } from './checkout-access';
import {
  CheckoutTestHarness,
  createCheckoutTestHarness,
  utc,
} from '../testing/checkout-test-harness';

describe('CheckoutQueryService（验收单查询）', () => {
  let harness: CheckoutTestHarness;
  let service: CheckoutQueryService;

  beforeEach(async () => {
    harness = await createCheckoutTestHarness();
    service = harness.services.queries;
  });

  it('list：分页查询并附加每张验收单的最新结算快照与结算账单', async () => {
    const first = { id: 'c1', settlementBillIds: ['b1'] };
    const second = { id: 'c2', settlementBillIds: [] };
    harness.repos.checkout.findAndCount.mockResolvedValue([[first, second], 2]);
    const latestFirst = {
      id: 's1',
      checkoutId: 'c1',
      createdAt: utc('2025-02-01'),
    };
    const latestSecond = {
      id: 's3',
      checkoutId: 'c2',
      createdAt: utc('2025-01-15'),
    };
    harness.settlementQueryBuilder.getMany.mockResolvedValue([
      latestFirst,
      latestSecond,
    ]);
    harness.repos.bill.find.mockResolvedValueOnce([{ id: 'b1' }]);

    const result = await service.list(
      { status: CheckoutStatus.SETTLED, page: 2, pageSize: 10 },
      CHECKOUT_ALL_ACCESS,
    );

    expect(harness.repos.checkout.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: CheckoutStatus.SETTLED },
        skip: 10,
        take: 10,
      }),
    );
    expect(harness.settlementQueryBuilder.distinctOn).toHaveBeenCalledWith([
      'settlement.checkoutId',
    ]);
    expect(result).toEqual({
      items: [
        {
          ...first,
          isTransferOut: false,
          settlement: latestFirst,
          settlementBills: [{ id: 'b1' }],
        },
        {
          ...second,
          isTransferOut: false,
          settlement: latestSecond,
          settlementBills: [],
        },
      ],
      total: 2,
    });
    // 无结算账单的验收单不触发按 id 批量查账单
    expect(harness.repos.bill.find).toHaveBeenCalledTimes(1);
  });

  it('list：未筛选状态时不带 where.status，空页直接返回不再查结算单', async () => {
    harness.repos.checkout.findAndCount.mockResolvedValue([[], 0]);

    const result = await service.list({}, CHECKOUT_ALL_ACCESS);

    expect(harness.repos.checkout.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
    expect(result).toEqual({ items: [], total: 0 });
    expect(harness.settlementQueryBuilder.getMany).not.toHaveBeenCalled();
    expect(harness.repos.bill.find).not.toHaveBeenCalled();
  });

  it.each([
    ['leaseId', 'leaseView'],
    ['masterLeaseId', 'masterLeaseView'],
  ] as const)(
    'list：按 %s 查询合同验收单并保留权限限制',
    async (field, view) => {
      harness.repos.checkout.findAndCount.mockResolvedValue([[], 0]);
      const filters = { [field]: 'contract-id' };

      await service.list(filters, CHECKOUT_ALL_ACCESS);
      expect(harness.repos.checkout.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({ where: filters }),
      );

      await expect(
        service.list(filters, { ...CHECKOUT_ALL_ACCESS, [view]: false }),
      ).rejects.toThrow(ForbiddenException);
      expect(harness.repos.checkout.findAndCount).toHaveBeenCalledTimes(1);
    },
  );

  it('getById：返回验收单与最新结算单', async () => {
    harness.repos.checkout.findOne.mockResolvedValue({ id: 'c1' });
    harness.settlementQueryBuilder.getMany.mockResolvedValue([{ id: 's1' }]);

    await expect(service.getById('c1', CHECKOUT_ALL_ACCESS)).resolves.toEqual({
      id: 'c1',
      isTransferOut: false,
      settlement: { id: 's1' },
      settlementBills: [],
    });
    expect(harness.repos.checkout.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1' } }),
    );
    expect(harness.settlementQueryBuilder.where).toHaveBeenCalledWith(
      'settlement."checkoutId" IN (:...checkoutIds)',
      { checkoutIds: ['c1'] },
    );
  });

  it('getById：验收单不存在时抛出 NotFoundException', async () => {
    harness.repos.checkout.findOne.mockResolvedValue(null);

    await expect(
      service.getById('missing', CHECKOUT_ALL_ACCESS),
    ).rejects.toThrow(NotFoundException);
    expect(harness.settlementQueryBuilder.getMany).not.toHaveBeenCalled();
  });
});
