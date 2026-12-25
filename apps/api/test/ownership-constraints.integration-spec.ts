import { InspectionQueryService } from '../src/modules/inspections';
import { ApartmentManagement1797552000000 } from '../src/database/migrations/1797552000000-ApartmentManagement';
import { randomUUID } from 'node:crypto';
import type { EntityManager, QueryRunner } from 'typeorm';
import { CheckoutQueryService } from '../src/modules/checkouts/services/checkout-query.service';
import { CHECKOUT_ALL_ACCESS } from '../src/modules/checkouts/services/checkout-access';
import { AppDataSource } from '../src/database/data-source';
import { NormalizeRentalRelations1797206400000 } from '../src/database/migrations/1797206400000-NormalizeRentalRelations';

/** 创建一套独立的房源与账务，供同归属和跨归属的写入共用。 */
async function createProperty(
  manager: EntityManager,
  landlord: string,
  tenant: string,
  staff: string,
) {
  const apt = randomUUID(),
    room = randomUUID(),
    master = randomUUID(),
    lease = randomUUID();
  const bill = randomUUID(),
    payment = randomUUID(),
    checkout = randomUUID(),
    work = randomUUID();
  await manager.query(
    'INSERT INTO apartments(id,name,address) VALUES ($1,$2,$2)',
    [apt, apt],
  );
  await manager.query(
    `INSERT INTO rooms(id,"apartmentId","roomNo") VALUES ($1,$2,'101')`,
    [room, apt],
  );
  await manager.query(
    `INSERT INTO master_leases(id,"apartmentId","landlordId","startDate","endDate","rentAmount")
    VALUES ($1,$2,$3,'2025-01-01','2028-01-01',100)`,
    [master, apt, landlord],
  );
  await manager.query(
    `INSERT INTO leases(id,"roomId","masterLeaseId","tenantId","startDate","endDate","rentAmount","waterUnitPrice","powerUnitPrice",ref)
    VALUES ($1,$2,$3,$4,'2026-01-01','2027-01-01',50,1,1,$5)`,
    [lease, room, master, tenant, lease],
  );
  await manager.query(
    `INSERT INTO bills(id,"leaseId","billingDate","totalAmount","confirmedAmount","periodStart","periodEnd","billingCycleStart",name,ref,category)
    VALUES ($1,$2,'2026-01-01',50,50,'2026-01-01','2026-01-31','2026-01-01','租金',$3,'RENT')`,
    [bill, lease, bill],
  );
  await manager.query(
    `INSERT INTO payments(id,"recordedById","leaseId",amount,method,"paidAt") VALUES ($1,$2,$3,50,'CASH',now())`,
    [payment, staff, lease],
  );
  await manager.query(
    `INSERT INTO checkouts(id,"leaseId",status) VALUES ($1,$2,'INSPECTED')`,
    [checkout, lease],
  );
  await manager.query(
    `INSERT INTO maintenance_work_orders(id,"apartmentId",type,description,"createdById")
    VALUES ($1,$2,'REPAIR','检查',$3)`,
    [work, apt, staff],
  );
  return { apt, room, master, lease, bill, payment, checkout, work };
}

type Property = Awaited<ReturnType<typeof createProperty>>;
const counterexamples = [
  {
    name: '甲租约的收款核销乙租约费用',
    constraint: 'ck_payment_bill_lease',
    sql: 'INSERT INTO payment_allocations("paymentId","billId",amount) VALUES ($1,$2,50)',
    params: (a: Property, b: Property) => [a.payment, b.bill],
  },
  {
    name: '甲验收单关联乙租约费用',
    constraint: 'ck_checkout_bill_lease',
    sql: 'INSERT INTO checkout_settlement_bills("checkoutId","billId",position) VALUES ($1,$2,1)',
    legacySql:
      'UPDATE checkouts SET "settlementBillIds"=ARRAY[$2::uuid] WHERE id=$1',
    params: (a: Property, b: Property) => [a.checkout, b.bill],
  },
  {
    name: '同一验收单两份有效结算',
    constraint: 'uq_current_checkout_settlement',
    sql: 'INSERT INTO settlements("checkoutId") VALUES ($1),($1)',
    params: (a: Property) => [a.checkout],
  },
  {
    name: '同一承包合同两份房东押金',
    constraint: 'uq_landlord_deposit_contract',
    sql: 'INSERT INTO landlord_deposits("masterLeaseId",amount) VALUES ($1,100),($1,100)',
    params: (a: Property) => [a.master],
  },
  {
    name: '甲公寓指定乙公寓的当前合同',
    constraint: 'fk_management_current_contract',
    legacySql: 'UPDATE apartments SET "currentMasterLeaseId"=$1 WHERE id=$2',
    sql: 'INSERT INTO apartment_management ("currentMasterLeaseId","apartmentId") VALUES ($1,$2)',
    params: (a: Property, b: Property) => [b.master, a.apt],
  },
  {
    name: '甲房间的租约改挂乙公寓合同',
    constraint: 'ck_lease_apartment',
    sql: 'UPDATE leases SET "masterLeaseId"=$1 WHERE id=$2',
    params: (a: Property, b: Property) => [b.master, a.lease],
  },
  {
    name: '甲工单选择乙公寓房间',
    constraint: 'ck_work_order_room_apartment',
    sql: 'INSERT INTO work_order_rooms("workOrderId","roomId") VALUES ($1,$2)',
    params: (a: Property, b: Property) => [a.work, b.room],
  },
];

describe('停机迁移的七项数据库约束', () => {
  let a: Property, b: Property, runner: QueryRunner;
  beforeAll(async () => {
    await AppDataSource.initialize();
    await AppDataSource.transaction(async (m) => {
      const landlord = randomUUID(),
        tenant = randomUUID(),
        staff = randomUUID();
      await m.query("INSERT INTO landlords(id,name) VALUES ($1,'示例房东')", [
        landlord,
      ]);
      await m.query(
        "INSERT INTO tenants(id,name,phone) VALUES ($1,'示例租客','13900000000')",
        [tenant],
      );
      await m.query(
        'INSERT INTO users(id,account,username,"passwordHash") VALUES ($1,$2,$2,$3)',
        [staff, '测试经办人', 'unused'],
      );
      a = await createProperty(m, landlord, tenant, staff);
      b = await createProperty(m, landlord, tenant, staff);
    });
  });
  afterAll(() => AppDataSource.destroy());
  beforeEach(async () => {
    runner = AppDataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
  });
  afterEach(async () => {
    try {
      await runner.rollbackTransaction();
    } finally {
      await runner.release();
    }
  });

  it.each(counterexamples)(
    '数据库拒绝$name',
    async ({ sql, params, constraint }) => {
      await expect(runner.query(sql, params(a, b))).rejects.toMatchObject({
        driverError: { constraint },
      });
    },
  );

  it('同归属的七项写入可同时成立，已作废结算可以留档并重开', async () => {
    for (const { sql, params, constraint } of counterexamples) {
      if (constraint === 'uq_current_checkout_settlement') {
        await runner.query(
          `INSERT INTO settlements("checkoutId",status) VALUES ($1,'VOID'),($1,'SETTLED')`,
          [a.checkout],
        );
      } else if (constraint === 'uq_landlord_deposit_contract') {
        await runner.query(
          'INSERT INTO landlord_deposits("masterLeaseId",amount) VALUES ($1,100)',
          [a.master],
        );
      } else await runner.query(sql, params(a, a));
    }
    await runner.query('SET CONSTRAINTS ALL IMMEDIATE');
    expect(
      await runner.query(
        'SELECT "billId" FROM payment_bills WHERE "paymentId"=$1',
        [a.payment],
      ),
    ).toEqual([{ billId: a.bill }]);
  });

  it.each([
    {
      name: '已有核销后移动收款',
      link: 'INSERT INTO payment_bills ("paymentId","billId") VALUES ($1,$2)',
      linkIds: (p: Property) => [p.payment, p.bill],
      move: 'UPDATE payments SET "leaseId"=$1 WHERE id=$2',
      ids: (p: Property, q: Property) => [q.lease, p.payment],
      constraint: 'ck_payment_bill_lease',
    },
    {
      name: '已关联费用后把租客验收改成房东验收',
      link: 'INSERT INTO checkout_settlement_bills ("checkoutId","billId",position) VALUES ($1,$2,1)',
      linkIds: (p: Property) => [p.checkout, p.bill],
      move: 'UPDATE checkouts SET "leaseId"=NULL,"masterLeaseId"=$1 WHERE id=$2',
      ids: (p: Property) => [p.master, p.checkout],
      constraint: 'ck_checkout_bill_lease',
    },
  ])('$name仍需满足归属', async ({ link, linkIds, move, ids, constraint }) => {
    await runner.query(link, linkIds(a));
    await expect(runner.query(move, ids(a, b))).rejects.toMatchObject({
      driverError: { constraint },
    });
  });

  it('工单关联后从房间一侧改公寓也会被拒绝', async () => {
    const room = randomUUID();
    await runner.query(
      `INSERT INTO rooms (id,"apartmentId","roomNo") VALUES ($1,$2,'102')`,
      [room, a.apt],
    );
    await runner.query(
      'INSERT INTO work_order_rooms ("workOrderId","roomId") VALUES ($1,$2)',
      [a.work, room],
    );
    await expect(
      runner.query('UPDATE rooms SET "apartmentId"=$1 WHERE id=$2', [
        b.apt,
        room,
      ]),
    ).rejects.toMatchObject({
      driverError: { constraint: 'ck_work_order_room_apartment' },
    });
  });

  it('并发建关联后，旧的可重复读快照无法把工单移到另一座公寓', async () => {
    await runner.rollbackTransaction();
    await runner.startTransaction('REPEATABLE READ');
    await runner.query('SELECT id FROM maintenance_work_orders WHERE id=$1', [
      a.work,
    ]);
    await AppDataSource.query(
      'INSERT INTO work_order_rooms ("workOrderId","roomId") VALUES ($1,$2)',
      [a.work, a.room],
    );
    try {
      await expect(
        runner.query(
          'UPDATE maintenance_work_orders SET "apartmentId"=$1 WHERE id=$2',
          [b.apt, a.work],
        ),
      ).rejects.toMatchObject({ driverError: { code: '40001' } });
    } finally {
      await AppDataSource.query(
        'DELETE FROM work_order_rooms WHERE "workOrderId"=$1 AND "roomId"=$2',
        [a.work, a.room],
      );
    }
  });

  it('列表和详情优先选有效结算，全部作废时仍可查看最后一张凭据', async () => {
    const checkout = randomUUID(),
      active = randomUUID(),
      historical = randomUUID();
    await AppDataSource.transaction(async (manager) => {
      await manager.query(
        `INSERT INTO checkouts (id,"leaseId",status) VALUES ($1,$2,'SETTLED')`,
        [checkout, a.lease],
      );
      await manager.query(
        `INSERT INTO settlements (id,"checkoutId",status,"createdAt")
        VALUES ($1,$3,'SETTLED','2026-01-01'),($2,$3,'VOID','2026-01-02')`,
        [active, historical, checkout],
      );
    });
    const service = new CheckoutQueryService(
      AppDataSource,
      new InspectionQueryService(AppDataSource),
    );
    const list = await service.list({ leaseId: a.lease }, CHECKOUT_ALL_ACCESS);
    expect(list.items.find((row) => row.id === checkout)?.settlement?.id).toBe(
      active,
    );
    expect(
      (await service.getById(checkout, CHECKOUT_ALL_ACCESS)).settlement?.id,
    ).toBe(active);
    await AppDataSource.query(
      "UPDATE settlements SET status='VOID' WHERE id=$1",
      [active],
    );
    expect(
      (await service.getById(checkout, CHECKOUT_ALL_ACCESS)).settlement?.id,
    ).toBe(historical);
  });

  it.each(counterexamples)(
    '旧库存在「$name」时整次迁移回滚',
    async ({ legacySql, sql, params, constraint }) => {
      const migration = new NormalizeRentalRelations1797206400000();
      await new ApartmentManagement1797552000000().down(runner);
      await migration.down(runner);
      await runner.query(legacySql ?? sql, params(a, b));
      await runner.query('SAVEPOINT old_schema');
      await expect(migration.up(runner)).rejects.toMatchObject({
        driverError: {
          constraint:
            constraint === 'fk_management_current_contract'
              ? 'fk_apartment_current_contract'
              : constraint,
        },
      });
      await runner.query('ROLLBACK TO SAVEPOINT old_schema');
      expect(
        await runner.query("SELECT to_regclass('payment_bills') AS relation"),
      ).toEqual([{ relation: null }]);
      // 回滚保留了原始业务记录，原样重试仍应报告同一条约束。
      await expect(migration.up(runner)).rejects.toMatchObject({
        driverError: {
          constraint:
            constraint === 'fk_management_current_contract'
              ? 'fk_apartment_current_contract'
              : constraint,
        },
      });
    },
  );
});
