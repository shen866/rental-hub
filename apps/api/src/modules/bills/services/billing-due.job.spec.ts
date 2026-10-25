import { ApplicationEventType } from '../../events/domain-event';
import { DomainEventBus } from '../../events/domain-event-bus.service';
import { BillingDueJob } from './billing-due.job';

describe('BillingDueJob', () => {
  const createJob = (publish: jest.Mock) =>
    new BillingDueJob({ publish } as unknown as DomainEventBus);

  it('每日 00:05 发布月度出账触发事件', async () => {
    const publish = jest.fn().mockResolvedValue(undefined);
    const job = createJob(publish);

    await job.generateDaily();

    expect(publish).toHaveBeenCalledWith(
      ApplicationEventType.MonthlyBillingDue,
      { triggeredAt: expect.any(Date) },
    );
  });

  it('应用启动时补跑一次出账', async () => {
    const publish = jest.fn().mockResolvedValue(undefined);
    const job = createJob(publish);

    job.onApplicationBootstrap();
    await job.onApplicationShutdown();

    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('并发触发合并在途任务，关闭时等待其完成', async () => {
    let finishPublishing: (() => void) | undefined;
    const publish = jest.fn().mockReturnValue(
      new Promise<void>((resolve) => {
        finishPublishing = resolve;
      }),
    );
    const job = createJob(publish);

    const daily = job.generateDaily();
    const bootstrap = job.generateDaily();
    const shutdown = job.onApplicationShutdown();

    expect(publish).toHaveBeenCalledTimes(1);
    finishPublishing?.();
    await Promise.all([daily, bootstrap, shutdown]);
  });

  it('发布异常时记录来源和堆栈，不向上抛出', async () => {
    const publish = jest.fn().mockRejectedValue(new Error('bus down'));
    const job = createJob(publish);
    const error = jest.spyOn(job['logger'], 'error').mockImplementation();

    await expect(job.generateDaily()).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith(
      '每日定时出账触发失败：bus down',
      expect.stringContaining('bus down'),
    );
  });

  it('关闭后不再触发出账', async () => {
    const publish = jest.fn().mockResolvedValue(undefined);
    const job = createJob(publish);

    await job.onApplicationShutdown();
    await job.generateDaily();

    expect(publish).not.toHaveBeenCalled();
  });
});
