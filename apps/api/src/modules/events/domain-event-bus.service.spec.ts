import { Logger } from '@nestjs/common';
import { DomainEventBus, DomainEventMeta } from './domain-event-bus.service';

const eventMeta: DomainEventMeta = {
  eventId: 'evt1',
  eventType: 'lease.signed',
  occurredAt: new Date('2026-01-01T00:00:00Z'),
};

describe('DomainEventBus', () => {
  let bus: DomainEventBus;

  beforeEach(() => {
    bus = new DomainEventBus();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('deliver 等待异步订阅者完成后再返回', async () => {
    let completed = false;
    bus.subscribe('lease.signed', async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      completed = true;
    });

    await bus.deliver('lease.signed', { leaseId: 'l1' }, eventMeta);

    expect(completed).toBe(true);
  });

  it('deliver 向上传递异步订阅者异常并停止后续投递', async () => {
    const subsequent = jest.fn();
    bus.subscribe('lease.signed', async () => {
      await Promise.resolve();
      throw new Error('异步处理失败');
    });
    bus.subscribe('lease.signed', subsequent);

    await expect(
      bus.deliver('lease.signed', { leaseId: 'l1' }, eventMeta),
    ).rejects.toThrow('异步处理失败');
    expect(subsequent).not.toHaveBeenCalled();
  });

  it('publish 中异步订阅者异常不影响后续订阅者', async () => {
    const subsequent = jest.fn();
    bus.subscribe('billing.monthly.due', async () => {
      await Promise.resolve();
      throw new Error('异步处理失败');
    });
    bus.subscribe('billing.monthly.due', subsequent);

    await bus.publish('billing.monthly.due', {});

    expect(subsequent).toHaveBeenCalledTimes(1);
  });
});
