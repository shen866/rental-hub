import { ApplicationEventType } from '../../events/domain-event';
import { DomainEventBus } from '../../events/domain-event-bus.service';
import { BillingDueJob } from './billing-due.job';

describe('BillingDueJob', () => {
  it('每日 00:05 发布月度出账触发事件', async () => {
    const publish = jest.fn().mockResolvedValue(undefined);
    const job = new BillingDueJob({
      publish,
    } as unknown as DomainEventBus);

    await job.generateDaily();

    expect(publish).toHaveBeenCalledWith(
      ApplicationEventType.MonthlyBillingDue,
      { triggeredAt: expect.any(Date) },
    );
  });

  it('发布异常时只记录，不向上抛出', async () => {
    const publish = jest.fn().mockRejectedValue(new Error('bus down'));
    const job = new BillingDueJob({
      publish,
    } as unknown as DomainEventBus);

    await expect(job.generateDaily()).resolves.toBeUndefined();
  });
});
