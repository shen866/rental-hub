import { SettleCheckoutDto } from './dto/settle-checkout.dto';
import { MeterTransitionDto } from '../apartments';
import { CheckoutStatus } from '../inspections/entities/checkout.entity';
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

  it.each(['quoteCheckoutPayment', 'settleCheckoutPlan'] as const)(
    '%s 对换表权限和必填终读数执行一致校验',
    (method) => {
      const dto = new SettleCheckoutDto();
      dto.waterTransition = new MeterTransitionDto();
      const denied = Object.assign(new User(), { id: 'u2' });
      expect(() => service[method]('l1', dto, denied)).toThrow(
        '换表或回零须有抄表和衔接确认权限',
      );
      expect(() => service[method]('l1', dto, user)).toThrow(
        '请填写换表或回零后的终读数',
      );
    },
  );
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
