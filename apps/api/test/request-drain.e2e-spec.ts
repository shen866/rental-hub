import request from 'supertest';
import { DataSource } from 'typeorm';
import { BusinessInterceptor } from '../src/common/interceptors/business.interceptor';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { createTestApp, createUser } from './helpers';

function signal() {
  let notify!: () => void;
  const ready = new Promise<void>((resolve) => {
    notify = resolve;
  });
  return { ready, notify };
}

it('客户端断开后停机等待台账事务提交，期间拒绝新业务请求', async () => {
  const app = await createTestApp();
  const db = app.get(DataSource);
  const started = signal(),
    resume = signal(),
    draining = signal();
  let closing: Promise<void> | undefined;
  const controller = new AbortController();
  try {
    const owner = await createUser(app, 'owner');
    const interceptor = app.get(BusinessInterceptor);
    const shutdown = interceptor.beforeApplicationShutdown.bind(interceptor);
    jest
      .spyOn(interceptor, 'beforeApplicationShutdown')
      .mockImplementation(() => {
        const result = shutdown();
        draining.notify();
        return result;
      });
    const ledger = app.get(LedgerService);
    const overview = ledger.overview.bind(ledger);
    let committed = false;
    jest.spyOn(ledger, 'overview').mockImplementationOnce(async (period) => {
      const result = await overview(period);
      await db.transaction(async (manager) => {
        started.notify();
        await resume.ready;
        await manager.query('SELECT 1');
      });
      committed = true;
      return result;
    });
    const path = '/api/v1/staff/ledger/overview?period=2025-12';
    const pending = fetch((await app.getUrl()) + path, {
      headers: owner.headers,
      signal: controller.signal,
    });
    await Promise.race([
      started.ready,
      pending.then((r) => {
        throw Error('台账提前返回 ' + r.status);
      }),
    ]);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    closing = app.close();
    await Promise.race([
      draining.ready,
      closing.then(() => {
        throw Error('服务提前关闭');
      }),
    ]);
    await request(app.getHttpServer()).get(path).set(owner.headers).expect(503);
    expect(db.isInitialized).toBe(true);
    expect(committed).toBe(false);
    resume.notify();
    await closing;
    expect(committed).toBe(true);
    expect(db.isInitialized).toBe(false);
  } finally {
    resume.notify();
    controller.abort();
    await (closing ?? app.close());
    jest.restoreAllMocks();
  }
});
