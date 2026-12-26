import { Client } from 'pg';
import { databaseUrl } from './test-database';
import { DataSource } from 'typeorm';
import { databaseName } from './env.setup';

export const scales = {
  small: { rooms: 100, occupied: 90, years: 1 },
  medium: { rooms: 500, occupied: 450, years: 3 },
  large: { rooms: 2000, occupied: 1900, years: 5 },
};
export type Scale = (typeof scales)[keyof typeof scales];

/** 仅在本套件新建的空库中批量生成历史快照，保留生产约束与出账触发器。 */
export async function seedScale(db: DataSource, userId: string, scale: Scale) {
  const [current] = await db.query<Array<{ name: string }>>(
    'SELECT current_database() AS name',
  );
  if (current.name !== databaseName) throw new Error('需要独立测试库');
  const { rooms, occupied, years } = scale;
  await db.transaction(async (m) => {
    await m.query(
      `CREATE TEMP TABLE scenario ON COMMIT DROP AS
      SELECT $1::int rooms, $2::int occupied, 2026-$3::int first_year, $4::uuid operator`,
      [rooms, occupied, years, userId],
    );
    await m.query(`
      -- 空库尚无统计数据，逐行触发器的位图扫描会反复读取整栋索引。仅造数事务禁用，提交即恢复。
      SET LOCAL enable_bitmapscan = off;
      UPDATE apartments SET name='基准公寓',address='测试路';
      INSERT INTO landlords(name) VALUES ('测试业主');
      INSERT INTO master_leases("apartmentId","landlordId","startDate","endDate","rentAmount")
        SELECT a.id,l.id, make_date(first_year,1,1),'2030-12-31', rooms*600
        FROM apartments a CROSS JOIN landlords l CROSS JOIN scenario;
      INSERT INTO rooms("apartmentId","roomNo","createdAt")
        SELECT a.id,n::text,make_date(first_year,1,1)
        FROM apartments a CROSS JOIN scenario CROSS JOIN generate_series(1,rooms) n;
      UPDATE rooms SET status='OCCUPIED' FROM scenario WHERE "roomNo"::int<=occupied;
      CREATE TEMP TABLE stays ON COMMIT DROP AS
        SELECT r.id room,gen_random_uuid() tenant, y, n, y||'-'||n ref
        FROM scenario CROSS JOIN generate_series(first_year,2025) y
        CROSS JOIN generate_series(1,occupied) n JOIN rooms r ON r."roomNo"=n::text;
      INSERT INTO tenants(id,name,phone,"profileStatus") SELECT tenant,'租客'||ref,'139'||y||lpad(n::text,4,'0'),'COMPLETE' FROM stays;
      INSERT INTO leases(ref,"roomId","tenantId","masterLeaseId","startDate","endDate","rentAmount","waterUnitPrice","powerUnitPrice","depositAmount",status,"terminatedAt")
        SELECT s.ref,room,tenant,m.id,make_date(y,1,1),make_date(y,12,31),1200,4,0.8,1200,
        (CASE WHEN y=2025 THEN 'ACTIVE' ELSE 'TERMINATED' END)::leases_status_enum, CASE WHEN y<2025 THEN make_date(y,12,31) END
        FROM stays s CROSS JOIN master_leases m;
      INSERT INTO deposits("leaseId",type,amount,"paidAmount","refundedAmount",status)
        SELECT id,'ROOM',1200,1200,CASE WHEN "terminatedAt" IS NULL THEN 0 ELSE 1200 END,
          (CASE WHEN "terminatedAt" IS NULL THEN 'PAID' ELSE 'REFUNDED' END)::deposits_status_enum FROM leases;
      INSERT INTO deposit_transactions("depositId",type,amount,"createdAt")
        SELECT d.id,'CHARGE',1200,l."startDate" FROM deposits d JOIN leases l ON l.id=d."leaseId";
      INSERT INTO deposit_transactions("depositId",type,amount,"createdAt")
        SELECT d.id,'REFUND',1200,l."terminatedAt" FROM deposits d JOIN leases l ON l.id=d."leaseId" WHERE l."terminatedAt" IS NOT NULL;
      CREATE TEMP TABLE cycles ON COMMIT DROP AS
        SELECT l.id lease,s.ref||'-'||mo ref,make_date(y,mo,1) due,
          y=2025 AND mo=12 AND n%10=0 unpaid
        FROM stays s JOIN leases l ON l.ref=s.ref CROSS JOIN generate_series(1,12) mo;
      -- 按月分批触发出账，保留全部生产约束。
      CREATE INDEX ON cycles (due);
      DO $months$
      DECLARE period_start date;
      BEGIN
      FOR period_start IN SELECT DISTINCT due FROM cycles ORDER BY due LOOP
      INSERT INTO bills("leaseId",ref,name,category,"billingCycleStart","billingDate","periodStart","periodEnd","dueDate","totalAmount","confirmedAmount","paidAmount",status)
        SELECT lease,ref,'房租','RENT',due,due,due,due+interval '1 month - 1 day',due,1200,1200,
        CASE WHEN unpaid THEN 0 ELSE 1200 END,(CASE WHEN unpaid THEN 'UNPAID' ELSE 'PAID' END)::bills_status_enum
        FROM cycles WHERE due=period_start;
      END LOOP;
      END $months$;
      INSERT INTO meters("roomId",type,code)
        SELECT id,kind::meters_type_enum,kind||"roomNo" FROM rooms CROSS JOIN (VALUES ('WATER'),('POWER')) t(kind);
      INSERT INTO meter_readings("meterId","leaseId",month,value)
        SELECT m.id,l.id,c.due,(12*(extract(year from c.due)-first_year)+extract(month from c.due))*
          CASE WHEN m.type='WATER' THEN 5 ELSE 25 END
        FROM cycles c JOIN leases l ON l.id=c.lease JOIN meters m ON m."roomId"=l."roomId" CROSS JOIN scenario;
      INSERT INTO bills("leaseId",ref,name,category,"meterType","billingCycleStart","billingDate","periodStart","periodEnd","dueDate","totalAmount","confirmedAmount","paidAmount",status)
        SELECT lease,ref||kind,fee,'UTILITY',kind::meters_type_enum,due,due,due,due+30,due,20,20,20,'PAID'
        FROM cycles CROSS JOIN (VALUES ('WATER','水费'),('POWER','电费')) t(kind,fee)
        WHERE due='2025-12-01';
      INSERT INTO expenses("apartmentId",source,"expenseCategory","occurredDate","billingDate","dueDate","periodStart","totalAmount","paidAmount",status)
        SELECT a.id,'MANUAL','维修费',d,d,d,d,100,100,'PAID' FROM apartments a CROSS JOIN scenario
        CROSS JOIN generate_series(make_date(first_year,1,1)::timestamp,'2025-12-01',interval '1 month') d;
      INSERT INTO expense_items("expenseId",category,name,amount,"periodStart","periodEnd")
        SELECT id,'OTHER','维修费',100,"periodStart","periodStart" FROM expenses;
      INSERT INTO disbursements("expenseId","paidById",amount,"paidAt",method)
        SELECT id,operator,100,"periodStart"+interval '1 day','CASH' FROM expenses CROSS JOIN scenario;
      INSERT INTO payments(id,"leaseId","recordedById",amount,method,"paidAt")
        SELECT b.id,b."leaseId",operator,b."paidAmount",'CASH',b."dueDate"+interval '1 day'
        FROM bills b CROSS JOIN scenario WHERE status='PAID';
      INSERT INTO payment_bills SELECT id,id,true FROM payments;
      INSERT INTO payment_allocations("paymentId","billId",amount) SELECT id,id,amount FROM payments;
    `);
  });
  // 受限运行角色不是表所有者，ANALYZE 会跳过业务表。仅在本次临时库用建库连接刷新统计。
  const owner = new Client({ connectionString: databaseUrl(databaseName) });
  await owner.connect();
  try {
    await owner.query('ANALYZE');
    const { rows } = await owner.query(
      "SELECT reltuples FROM pg_class WHERE oid='bills'::regclass",
    );
    expect(Number(rows[0].reltuples)).toBeGreaterThanOrEqual(
      occupied * 12 * years,
    );
  } finally {
    await owner.end();
  }
}

/** 在本套件的独立库中追加每笔一元的同月支出与实付。 */
export async function appendPaidExpenses(
  db: DataSource,
  apartmentId: string,
  userId: string,
  count: number,
  day: string,
) {
  const [current] = await db.query('SELECT current_database() AS name');
  if (current.name !== databaseName) throw new Error('需要独立测试库');
  await db.query(
    `
    WITH added AS (
      INSERT INTO expenses("apartmentId",source,"expenseCategory","occurredDate","billingDate","dueDate","periodStart","totalAmount","paidAmount",status,"recordedById")
      SELECT $1,'MANUAL','维修费',$4::date,$4::date,$4::date,$4::date,1,1,'PAID',$2
      FROM generate_series(1,$3::int)
      RETURNING id,"periodStart"
    ), items AS (
      INSERT INTO expense_items("expenseId",category,name,amount,"periodStart","periodEnd")
      SELECT id,'OTHER','维修费',1,"periodStart","periodStart" FROM added
    )
    INSERT INTO disbursements("expenseId","paidById",amount,"paidAt",method)
    SELECT id,$2,1,"periodStart"+interval '12 hours','CASH' FROM added`,
    [apartmentId, userId, count, day],
  );
  const owner = new Client({ connectionString: databaseUrl(databaseName) });
  await owner.connect();
  try {
    await owner.query('ANALYZE expenses, expense_items, disbursements');
  } finally {
    await owner.end();
  }
}
