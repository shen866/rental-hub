import { AppDataSource as db } from '../src/database/data-source';
import { AuditService } from '../src/modules/audit';
import { OperationAudit } from '../src/modules/audit/entities/operation-audit.entity';
import { Landlord } from '../src/modules/landlords/entities/landlord.entity';
import { LandlordsService } from '../src/modules/landlords/landlords.service';
import { LeaseQueryService } from '../src/modules/leases';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';
import { TenantsService } from '../src/modules/tenants/tenants.service';

describe('档案列表稳定分页', () => {
  beforeAll(() => db.initialize());
  afterAll(() => db.destroy());

  it.each([Tenant, Landlord])(
    '%p 创建时间相同时按主键降序跨页',
    async (entity) => {
      const ids = [1, 2, 3, 4].map(
        (n) => `00000000-0000-4000-8000-00000000000${n}`,
      );
      const records = ids.map((id, i) => ({
        id,
        name: '测试',
        phone: `1380000000${i}`,
        createdAt: new Date(i === 0 ? '2026-11-02' : '2026-11-01'),
      }));
      // 最新档案使用最小主键，其余档案插入顺序与预期排序相反。
      await db.getRepository<Landlord | Tenant>(entity).insert(records);
      const service =
        entity === Tenant
          ? new TenantsService(
              db.getRepository(Tenant),
              new LeaseQueryService(db.getRepository(Lease)),
            )
          : new LandlordsService(
              db.getRepository(Landlord),
              db,
              new AuditService(db.getRepository(OperationAudit)),
            );
      const first = await service.list('测试', 1, 2);
      const second = await service.list('测试', 2, 2);
      expect([first.total, second.total]).toEqual([4, 4]);
      expect([...first.items, ...second.items].map((row) => row.id)).toEqual([
        ids[0],
        ids[3],
        ids[2],
        ids[1],
      ]);
      expect(await service.list('测试', 1, 2)).toEqual(first);
    },
  );
});
