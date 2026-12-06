import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AppDataSource as db } from '../src/database/data-source';
import { AuditService } from '../src/modules/audit';
import { OperationAudit } from '../src/modules/audit/entities/operation-audit.entity';
import { Landlord } from '../src/modules/landlords/entities/landlord.entity';
import { LandlordsService } from '../src/modules/landlords/landlords.service';

describe('房东手机号唯一范围', () => {
  const actor = randomUUID();
  let service: LandlordsService;
  beforeAll(async () => {
    await db.initialize();
    service = new LandlordsService(
      db.getRepository(Landlord),
      db,
      new AuditService(db.getRepository(OperationAudit)),
    );
  });
  afterAll(() => db.destroy());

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
    const phone = '13800000001';
    await expectOneConflict(
      ['甲', '乙'].map((name) => service.create({ name, phone }, actor)),
    );
    expect(await db.getRepository(Landlord).countBy({ phone })).toBe(1);
  });

  it('并发改成同一号码只成功一次', async () => {
    const a = await service.create({ name: '甲', phone: '13800000002' }, actor);
    const b = await service.create({ name: '乙', phone: '13800000003' }, actor);
    await expectOneConflict(
      [a, b].map(({ id }) =>
        service.update(id, { phone: '13800000004' }, actor),
      ),
    );
  });

  it('导入允许多个空号，非空号在软删除后可复用', async () => {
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
