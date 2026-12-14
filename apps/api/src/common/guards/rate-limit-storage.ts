import { OnApplicationShutdown } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';

type WindowState = {
  expirations: number[];
  blockedUntil: number;
  timer: NodeJS.Timeout;
};

/** 每个来源、路由和限流规则独立计时，空闲后回收键，不为每次请求创建定时器。 */
export class RateLimitStorage
  implements ThrottlerStorage, OnApplicationShutdown
{
  private readonly windows = new Map<string, WindowState>();

  /** 按滑动窗口统计，封禁期间的重试不延长封禁。 */
  increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    name: string,
  ) {
    const id = name + ':' + key;
    const now = Date.now();
    let state = this.windows.get(id);
    if (!state) {
      state = {
        expirations: [],
        blockedUntil: 0,
        timer: this.scheduleCleanup(id, ttl),
      };
      this.windows.set(id, state);
    }
    const hits = state.expirations;
    if (state.blockedUntil <= now) {
      if (state.blockedUntil) hits.length = 0;
      while (hits.length && hits[0] <= now) hits.shift();
      hits.push(now + ttl);
      state.blockedUntil = hits.length > limit ? now + blockDuration : 0;
    }
    return Promise.resolve({
      totalHits: hits.length,
      timeToExpire: Math.max(0, Math.ceil((hits[0] - now) / 1000)),
      isBlocked: state.blockedUntil > now,
      timeToBlockExpire: Math.max(
        0,
        Math.ceil((state.blockedUntil - now) / 1000),
      ),
    });
  }

  onApplicationShutdown() {
    for (const state of this.windows.values()) clearTimeout(state.timer);
    this.windows.clear();
  }

  /** 只在最初的清理时间到达后检查是否需要延至最后一次命中或封禁结束。 */
  private scheduleCleanup(id: string, delayMs: number): NodeJS.Timeout {
    return setTimeout(() => {
      const state = this.windows.get(id);
      if (!state) return;
      const expiresAt =
        state.blockedUntil || state.expirations[state.expirations.length - 1];
      const remaining = expiresAt - Date.now();
      if (remaining > 0) state.timer = this.scheduleCleanup(id, remaining);
      else this.windows.delete(id);
    }, delayMs).unref();
  }
}
