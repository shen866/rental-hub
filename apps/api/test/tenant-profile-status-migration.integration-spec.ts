import { AppDataSource } from '../src/database/data-source';
import { TenantProfileStatus1795478400008 } from '../src/database/migrations/1795478400008-TenantProfileStatus';

describe('迁入租客资料状态升级', () => {
  beforeAll(() => AppDataSource.initialize());
  afterAll(() => AppDataSource.destroy());

  it('迁移原标记，只清理与该租约编号一致的默认姓名', async () => {
    const query = AppDataSource.createQueryRunner();
    await query.startTransaction();
    try {
      await query.query(`
        CREATE TEMP TABLE tenants (id int, name varchar, phone varchar, "isPlaceholder" boolean);
        CREATE TEMP TABLE leases ("tenantId" int, "importHandover" jsonb);
        INSERT INTO tenants VALUES
          (1, '待补录-ZL1', '19900000001', true),
          (2, '待补录-张三', '', true),
          (3, '李四', '19900000000', false);
        INSERT INTO leases VALUES (1, '{"leaseRef":"ZL1"}'), (2, '{"leaseRef":"ZL2"}');
      `);
      await new TenantProfileStatus1795478400008().up(query);
      expect(
        await query.query(
          'SELECT name, phone, "profileStatus" FROM tenants ORDER BY id',
        ),
      ).toEqual([
        { name: '', phone: '19900000001', profileStatus: 'PENDING' },
        { name: '待补录-张三', phone: '', profileStatus: 'PENDING' },
        { name: '李四', phone: '19900000000', profileStatus: 'COMPLETE' },
      ]);
    } finally {
      await query.rollbackTransaction();
      await query.release();
    }
  });
});
