import { RateLimitStorage } from './rate-limit-storage';

describe('限流窗口', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });
  it('大量不同来源停止访问后清理空窗口', async () => {
    const store = new RateLimitStorage();
    for (let i = 0; i < 2000; i++)
      await store.increment(String(i), 1000, 5, 1000, 'default');
    jest.advanceTimersByTime(2000);
    expect(store['windows'].size).toBe(0);
  });
  it('一个来源解除封禁不会取消其他来源的命中过期', async () => {
    const store = new RateLimitStorage();
    const hit = (key: string) => store.increment(key, 1000, 1, 1000, 'default');
    await hit('a');
    expect((await hit('a')).isBlocked).toBe(true);
    jest.advanceTimersByTime(500);
    await hit('b');
    jest.advanceTimersByTime(500);
    expect((await hit('a')).isBlocked).toBe(false);
    jest.advanceTimersByTime(500);
    expect((await hit('b')).isBlocked).toBe(false);
  });

  it('滑动窗口逐次过期，持续请求只保留一个清理定时器', async () => {
    const store = new RateLimitStorage();
    const hit = () => store.increment('key', 1000, 2, 2000, 'default');
    await hit();
    jest.advanceTimersByTime(500);
    await hit();
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(500);
    expect(await hit()).toMatchObject({
      totalHits: 2,
      isBlocked: false,
      timeToExpire: 1,
    });
    expect(await hit()).toMatchObject({
      totalHits: 3,
      isBlocked: true,
      timeToBlockExpire: 2,
    });
    jest.advanceTimersByTime(1200);
    expect(await hit()).toMatchObject({
      isBlocked: true,
      timeToBlockExpire: 1,
    });
    jest.advanceTimersByTime(800);
    expect(await hit()).toMatchObject({ totalHits: 1, isBlocked: false });
    store.onApplicationShutdown();
    expect(jest.getTimerCount()).toBe(0);
    expect(store['windows'].size).toBe(0);
  });
});
