import { CheckoutStatus } from './entities/checkout.entity';
import { CheckoutService } from './checkout.service';
import { User } from '../identity/entities/user.entity';
import { CHECKOUT_ALL_ACCESS } from './services/checkout-access';
import {
  CheckoutTestHarness,
  createCheckoutTestHarness,
} from './testing/checkout-test-harness';

describe('CheckoutService（控制器统一入口）', () => {
  let harness: CheckoutTestHarness;
  let service: CheckoutService;
  const user = { id: 'u1', role: { permissions: ['*'] } } as User;

  beforeEach(async () => {
    harness = await createCheckoutTestHarness();
    service = harness.services.checkout;
  });

  it('list / getById 转发到 CheckoutQueryService', async () => {
    const list = jest
      .spyOn(harness.services.queries, 'list')
      .mockResolvedValue(undefined as never);
    const getById = jest
      .spyOn(harness.services.queries, 'getById')
      .mockResolvedValue(undefined as never);

    const filters = {
      status: CheckoutStatus.SETTLED,
      page: 2,
      pageSize: 10,
      leaseId: 'l1',
    };
    await service.list(user, filters);
    await service.getById('c1', user);

    expect(list).toHaveBeenCalledWith(filters, CHECKOUT_ALL_ACCESS);
    expect(getById).toHaveBeenCalledWith('c1', CHECKOUT_ALL_ACCESS);
  });

  it('initiateTermination / settleCheckout 转发到 LeaseCheckoutService', async () => {
    const initiateTermination = jest
      .spyOn(harness.services.leaseCheckout, 'initiateTermination')
      .mockResolvedValue(undefined as never);
    const settleCheckout = jest
      .spyOn(harness.services.leaseCheckout, 'settleCheckout')
      .mockResolvedValue(undefined as never);

    const terminateDto = { terminateDate: '2025-07-01' };
    const settleDto = { damageDeduction: 100 };
    await service.initiateTermination('l1', terminateDto);
    await service.settleCheckout('c1', 'u1', settleDto);

    expect(initiateTermination).toHaveBeenCalledWith('l1', terminateDto);
    expect(settleCheckout).toHaveBeenCalledWith('c1', 'u1', settleDto);
  });

  it('void 转发到 CheckoutVoidService', async () => {
    const voidCheckout = jest
      .spyOn(harness.services.voids, 'void')
      .mockResolvedValue(undefined as never);

    await service.void('c1', '结算金额算错', user);

    expect(voidCheckout).toHaveBeenCalledWith(
      'c1',
      '结算金额算错',
      'u1',
      CHECKOUT_ALL_ACCESS,
    );
  });
});
