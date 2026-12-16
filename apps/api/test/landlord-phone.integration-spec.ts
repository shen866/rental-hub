import { createApartmentPair } from './apartment-pair.fixture';
import { enterFixture } from './helpers';
import { ConflictException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { Landlord } from '../src/modules/landlords/entities/landlord.entity';
import { LandlordsService } from '../src/modules/landlords/landlords.service';

describe('房东手机号唯一范围', () => {
  let pair: Awaited<ReturnType<typeof createApartmentPair>>;
  let actor: string, db: DataSource, service: LandlordsService;
  beforeAll(async () => {
    pair = await createApartmentPair();
    db = pair.db;
    actor = pair.owner.userId;
    service = pair.app.get(LandlordsService);
  });

  afterAll(() => pair?.app.close());

  it('跨寓同时创建同一号码，各自只能读到自己的档案', async () => {
    const phone = '13800000006';
    const [a, b] = await Promise.all(
      [pair.a, pair.b].map((apt) =>
        apt.run(() => service.create({ name: apt.id, phone }, actor)),
      ),
    );
    expect(a.id).not.toBe(b.id);
    for (const [apt, record] of [
      [pair.a, a],
      [pair.b, b],
    ] as const) {
      expect(
        await apt.run(() => db.getRepository(Landlord).findBy({ phone })),
      ).toMatchObject([{ id: record.id, name: apt.id }]);
    }
  });
  async function expectOneConflict(writes: Promise<unknown>[]) {
    const outcomes = await Promise.allSettled(writes);
    expect(
      outcomes.filter(({ status }) => status === 'fulfilled'),
    ).toHaveLength(1);
    expect(outcomes).toContainEqual({
      status: 'rejected',
      reason: expect.any(ConflictException),
    });
  }

  it('并发建档只成功一次', async () => {
    enterFixture(pair.app, pair.a.headers);
    const phone = '13800000001';
    await expectOneConflict(
      ['甲', '乙'].map((name) => service.create({ name, phone }, actor)),
    );
    expect(await db.getRepository(Landlord).countBy({ phone })).toBe(1);
  });

  it('并发改成同一号码只成功一次', async () => {
    enterFixture(pair.app, pair.a.headers);
    const a = await service.create({ name: '甲', phone: '13800000002' }, actor);
    const b = await service.create({ name: '乙', phone: '13800000003' }, actor);
    await expectOneConflict(
      [a, b].map(({ id }) =>
        service.update(id, { phone: '13800000004' }, actor),
      ),
    );
  });

  it('导入允许多个空号，非空号在软删除后可复用', async () => {
    enterFixture(pair.app, pair.a.headers);
    const insert = (phone: string) =>
      db.transaction((m) =>
        service.createImportedLandlord(m, { name: '迁入', phone }),
      );
    await expect(insert('')).resolves.toMatchObject({ phone: null });
    await expect(insert('')).resolves.toMatchObject({ phone: null });
    const phone = '13800000005';
    const original = await insert(phone);
    await expect(insert(phone)).rejects.toThrow(ConflictException);
    await db.getRepository(Landlord).softDelete(original.id);
    await expect(insert(phone)).resolves.toMatchObject({ phone });
  });
});
