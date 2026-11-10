import { EntityManager } from 'typeorm';
import { Checkout, CheckoutStatus } from '../entities/checkout.entity';
import { SettlementStatus } from '../entities/settlement.entity';
import { LandlordCheckoutService } from './landlord-checkout.service';

describe('LandlordCheckoutService', () => {
  const checkoutRepo = {
    create: jest.fn((data) => data),
    save: jest.fn((data) => Promise.resolve({ id: 'c1', ...data })),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const settlementRepo = {
    create: jest.fn((data) => data),
    save: jest.fn((data) => Promise.resolve({ id: 's1', ...data })),
  };
  const manager = {
    getRepository: jest.fn((entity: unknown) =>
      entity === Checkout ? checkoutRepo : settlementRepo,
    ),
  } as unknown as EntityManager;
  const service = new LandlordCheckoutService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('创建房东侧验收单（创建即 INSPECTED）', async () => {
    const checkout = await service.createInspectedCheckout(
      { masterLeaseId: 'ml1', inspectionNote: '墙面', damageDeduction: 100 },
      manager,
    );
    expect(checkoutRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        masterLeaseId: 'ml1',
        status: CheckoutStatus.INSPECTED,
        inspectionNote: '墙面',
        damageDeduction: 100,
      }),
    );
    expect(checkout.id).toBe('c1');
  });

  it('创建房东侧结算快照并置 SETTLED', async () => {
    const settlement = await service.createSettlementSnapshot(
      {
        checkoutId: 'c1',
        masterLeaseId: 'ml1',
        damageDeduction: 100,
        outstanding: { outstanding: 400, utilityOutstanding: 200 },
        depositSettlement: { applied: 100, returned: 900 },
      },
      manager,
    );
    expect(settlementRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        checkoutId: 'c1',
        masterLeaseId: 'ml1',
        unpaidAmount: 400,
        utilityAmount: 200,
        damageAmount: 100,
        depositAppliedAmount: 100,
        depositReturnedAmount: 900,
        outstandingAmount: 400,
        status: SettlementStatus.SETTLED,
      }),
    );
    expect(settlement.id).toBe('s1');
  });

  it('验收单仅允许从 INSPECTED 置 SETTLED', async () => {
    await service.settleCheckout('c1', manager);
    expect(checkoutRepo.update).toHaveBeenCalledWith(
      { id: 'c1', status: CheckoutStatus.INSPECTED },
      { status: CheckoutStatus.SETTLED },
    );
  });
});
