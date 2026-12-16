import { createApartmentPair } from './apartment-pair.fixture';
import { Landlord } from '../src/modules/landlords/entities/landlord.entity';
import { LandlordsService } from '../src/modules/landlords/landlords.service';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';
import { TenantsService } from '../src/modules/tenants/tenants.service';
describe('公寓内档案稳定分页', () => {
  let pair: Awaited<ReturnType<typeof createApartmentPair>>;
  beforeAll(async () => {
    pair = await createApartmentPair();
  });
  afterAll(() => pair?.app.close());
  it.each([Tenant, Landlord])(
    '%p 创建时间相同时按主键降序跨页',
    async (entity) =>
      pair.a.run(async () => {
        const { app, db, b } = pair;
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

        await b.run(async () => {
          await db.getRepository<Landlord | Tenant>(entity).insert({
            ...records[0],
            id: '00000000-0000-4000-8000-000000000009',
            createdAt: new Date('2026-11-03'),
          });
        });
        const service =
          entity === Tenant
            ? app.get(TenantsService)
            : app.get(LandlordsService);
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
        await b.run(async () => {
          const page = await service.list('测试', 1, 2);
          expect(page.total).toBe(1);
          expect(page.items[0].id).toBe('00000000-0000-4000-8000-000000000009');
        });
      }),
  );
});
