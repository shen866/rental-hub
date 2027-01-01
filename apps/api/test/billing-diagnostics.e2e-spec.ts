import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { BillingAttempt } from '../src/shared/database/billing-attempt.entity';
import { createTestApp, createUser, enterFixture } from './helpers';

it('出账失败仅向系统管理员提供脱敏诊断，经营端保留可操作提示', async () => {
  const app = await createTestApp();
  try {
    const owner = await createUser(app, 'owner');
    const admin = await createUser(app);
    const db = app.get(DataSource);
    await db.query('INSERT INTO system_admin ("userId") VALUES ($1)', [
      admin.userId,
    ]);
    enterFixture(app, owner.headers);
    const repo = db.getRepository(BillingAttempt);
    const http = request(app.getHttpServer());
    const path = '/api/v1/platform/operations/billing-failures';
    await http.get(path).expect(401);
    await http.get(path).auth(owner.token, { type: 'bearer' }).expect(403);
    for (const [side, domain, error, diagnosis, hint] of [
      [
        'RECEIVABLE',
        'bills',
        'DB_CONNECTION_TIMEOUT',
        'DB_CONNECTION_TIMEOUT',
        '服务暂时不可用',
      ],
      [
        'PAYABLE',
        'expenses',
        'Error secret-789 service.ts:123',
        'UNCLASSIFIED',
        '请重试',
      ],
    ]) {
      const attempt = await repo.save({
        side,
        targetId: randomUUID(),
        throughDate: '2026-12-31',
        generatedIds: [],
        error,
      });
      const business = await http
        .get('/api/v1/staff/' + domain + '/failures')
        .set(owner.headers)
        .expect(200);
      expect(business.body.data).toMatchObject([
        { id: attempt.id, error: expect.stringContaining(hint) },
      ]);
      expect(business.text).not.toMatch(
        /secret-789|数据库|DB_CONNECTION_TIMEOUT|service.ts/,
      );
      const diagnostics = await http
        .get(path)
        .set(admin.headers)
        .expect('Cache-Control', 'private, no-store')
        .expect(200);
      expect(diagnostics.body.data).toMatchObject([
        { id: attempt.id, side, diagnosis },
      ]);
      expect(diagnostics.text).not.toMatch(/secret-789|targetId|service.ts/);
      await repo.update(attempt.id, { resolvedAt: new Date() });
    }
    expect(
      (await http.get(path).set(admin.headers).expect(200)).body.data,
    ).toEqual([]);
  } finally {
    await app.close();
  }
});
