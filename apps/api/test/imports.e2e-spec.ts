import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import * as XLSX from 'xlsx';
import {
  Apartment,
  ApartmentStatus,
} from '../src/modules/apartments/entities/apartment.entity';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import {
  Lease,
  LeaseStatus,
} from '../src/modules/leases/entities/lease.entity';
import { Deposit } from '../src/modules/leases/entities/deposit.entity';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../src/modules/leases/entities/deposit-transaction.entity';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';
import { ImportBatch } from '../src/modules/imports/entities/import-batch.entity';
import { DepositType } from '../src/modules/leases/entities/deposit.entity';
import { MeterReading } from '../src/modules/bills/entities/meter-reading.entity';
import { BillingEngineService } from '../src/modules/bills/services/billing-engine.service';
import { rentDay, rentMonthStart } from '../src/modules/bills';
import { IMPORT_COLUMNS } from '../src/modules/imports/history-columns';
import { LEASE_SHEET_NAME } from '../src/modules/imports/types/history-row.type';
import { dateKeyOf } from '../src/common/utils/date.util';
import { createTestApp, createUserAndOrg, type TestAccount } from './helpers';

/** 按公开模板列构造单表工作簿，避免测试绕过解析器。 */
function workbook(rows: Record<string, unknown>[]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      IMPORT_COLUMNS.map((column) => column.header),
      ...rows.map((row) =>
        IMPORT_COLUMNS.map((column) => row[column.field] ?? null),
      ),
    ]),
    LEASE_SHEET_NAME,
  );
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

const binaryParser = (
  res: request.Response,
  callback: (err: Error | null, body?: Buffer) => void,
) => {
  const data: Buffer[] = [];
  res.on('data', (chunk) => data.push(chunk as Buffer));
  res.on('end', () => callback(null, Buffer.concat(data)));
};

describe('历史租约迁入（批次制）(e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;
  let db: DataSource;
  const apartmentName = `迁入-${randomUUID()}`;
  const today = dateKeyOf(new Date());

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '迁入批次');
    db = app.get(DataSource);
    await db.getRepository(Apartment).save({
      name: apartmentName,
      address: '测试地址',
      status: ApartmentStatus.DELIVERED,
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  const http = () => request(app.getHttpServer());
  const upload = (rows: Record<string, unknown>[], file = 'history.xlsx') =>
    http()
      .post('/api/v1/staff/imports/history/batches')
      .set(account.headers)
      .attach('file', workbook(rows), file);
  const editRow = (batchId: string, rowNumber: number, set: object) =>
    http()
      .put(`/api/v1/staff/imports/history/batches/${batchId}/rows/${rowNumber}`)
      .set(account.headers)
      .send({ set });
  const confirm = (batchId: string) =>
    http()
      .post(`/api/v1/staff/imports/history/batches/${batchId}/confirm`)
      .set(account.headers);

  const leaseOf = (roomNo: string) =>
    db.getRepository(Lease).findOneOrFail({
      where: { room: { apartment: { name: apartmentName }, roomNo } },
      relations: { room: { apartment: true }, tenant: true },
    });

  it('模板为单工作表且不含示例数据', async () => {
    const result = await http()
      .get('/api/v1/staff/imports/history/template')
      .set(account.headers)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    const book = XLSX.read(result.body, { type: 'buffer' });
    expect(book.SheetNames).toEqual([LEASE_SHEET_NAME]);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(
      book.Sheets[LEASE_SHEET_NAME],
      { header: 1 },
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual(IMPORT_COLUMNS.map((column) => column.header));
  });

  it('上传即建批次：校验错误保留在批次中，提交被拒绝；草稿可清除', async () => {
    const created = await upload([
      {
        apartmentName: '不存在的公寓',
        roomNo: '901',
        startDate: '2026-01-01',
        rentAmount: 1800,
      },
    ]).expect(201);
    const batchId = created.body.data.id as string;
    expect(created.body.data.status).toBe('PENDING');
    expect(created.body.data.errors[0]).toMatchObject({
      field: 'apartmentName',
      message: expect.stringContaining('不存在'),
    });
    await confirm(batchId).expect(400);
    const detail = await http()
      .get(`/api/v1/staff/imports/history/batches/${batchId}`)
      .set(account.headers)
      .expect(200);
    expect(detail.body.data.failedRows).toBe(1);
    await http()
      .delete(`/api/v1/staff/imports/history/batches/${batchId}`)
      .set(account.headers)
      .expect(200);
    await http()
      .get(`/api/v1/staff/imports/history/batches/${batchId}`)
      .set(account.headers)
      .expect(404);
  });

  it('在线修正后提交迁入：租约直接启用、押金视为收齐、基准读数记录', async () => {
    const created = await upload([
      {
        apartmentName: '不存在的公寓',
        roomNo: '001',
        startDate: '2026-01-01',
        endDate: '2099-12-31',
        rentAmount: 1800,
        depositAmount: 3600,
        waterUnitPrice: 5,
        waterBaseline: 120,
        tenantPhone: '13800000001',
      },
    ]).expect(201);
    const batchId = created.body.data.id as string;
    const fixed = await editRow(batchId, 2, { apartmentName }).expect(200);
    expect(fixed.body.data.errors).toEqual([]);
    expect(fixed.body.data.warnings[0].message).toContain('占位租客');

    const confirmed = await confirm(batchId).expect(201);
    expect(confirmed.body.data).toMatchObject({ created: 1, updated: 0 });
    const batch = await db
      .getRepository(ImportBatch)
      .findOneByOrFail({ id: batchId });
    expect(batch.status).toBe('COMPLETED');
    const leaseRef = confirmed.body.data.outcomes[0].leaseRef as string;
    expect(leaseRef).toMatch(/^ZL\d+$/);

    const lease = await leaseOf('001');
    expect(lease.status).toBe(LeaseStatus.ACTIVE);
    expect(lease.importHandover).toMatchObject({
      managementStatus: 'MANAGED',
      leaseRef,
      occupancy: '在住',
    });
    // 出账锚点：起租日序列上第一个不早于今天的月付账期日
    let months = Math.max(
      0,
      rentDay(today).diff(rentDay('2026-01-01'), 'month'),
    );
    while (rentMonthStart('2026-01-01', months).isBefore(rentDay(today), 'day'))
      months += 1;
    expect(lease.importHandover?.rentFrom).toBe(
      rentMonthStart('2026-01-01', months).format('YYYY-MM-DD'),
    );
    // 押金视为全部收齐并入账
    const deposit = await db
      .getRepository(Deposit)
      .findOneByOrFail({ leaseId: lease.id, type: DepositType.ROOM });
    expect(deposit).toMatchObject({
      amount: 3600,
      paidAmount: 3600,
      status: 'PAID',
    });
    expect(
      await db.getRepository(DepositTransaction).findOneByOrFail({
        depositId: deposit.id,
        type: DepositTransactionType.CHARGE,
      }),
    ).toMatchObject({ amount: 3600 });
    // 姓名缺失 → 占位租客；基准读数挂在租约上
    expect(lease.tenant.isPlaceholder).toBe(true);
    const reading = await db
      .getRepository(MeterReading)
      .findOneByOrFail({ id: lease.importHandover!.waterReadingId! });
    expect(reading).toMatchObject({ value: 120 });
    const room = await db.getRepository(Room).findOneByOrFail({
      id: lease.roomId,
    });
    expect(room.status).toBe(RoomStatus.OCCUPIED);
    // 出账引擎从锚点起出账
    const bills = await app.get(BillingEngineService).billUpTo(lease.id, {
      horizon: rentMonthStart('2026-01-01', months + 1).toDate(),
    });
    expect(bills.billIds).toHaveLength(1);
    // 已迁入批次不可再编辑或清除
    await editRow(batchId, 2, { rentAmount: 1 }).expect(400);
    await http()
      .delete(`/api/v1/staff/imports/history/batches/${batchId}`)
      .set(account.headers)
      .expect(400);
  });

  it('按系统编号更新：补齐占位租客信息；已出账的计费字段拒绝修改', async () => {
    const lease = await leaseOf('001');
    const leaseRef = lease.importHandover!.leaseRef;
    const tenantBatch = await upload([
      {
        leaseRef,
        apartmentName,
        roomNo: '001',
        tenantName: '张三',
        tenantPhone: '13800000001',
        startDate: '2026-01-01',
        endDate: '2099-12-31',
        rentAmount: 1800,
      },
    ]).expect(201);
    const tenantConfirmed = await confirm(tenantBatch.body.data.id).expect(201);
    expect(tenantConfirmed.body.data).toMatchObject({ updated: 1 });
    const tenant = await db
      .getRepository(Tenant)
      .findOneByOrFail({ id: lease.tenantId });
    expect(tenant).toMatchObject({ name: '张三', isPlaceholder: false });

    const rentBatch = await upload([
      {
        leaseRef,
        apartmentName,
        roomNo: '001',
        startDate: '2026-01-01',
        endDate: '2099-12-31',
        rentAmount: 2500,
      },
    ]).expect(201);
    const rejected = await confirm(rentBatch.body.data.id).expect(400);
    void rejected;
    const detail = await http()
      .get(`/api/v1/staff/imports/history/batches/${rentBatch.body.data.id}`)
      .set(account.headers)
      .expect(200);
    expect(detail.body.data.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'rentAmount',
          message: expect.stringContaining('已产生账单'),
        }),
      ]),
    );
  });

  it('结束日期早于今天的行迁入为已结束归档', async () => {
    const created = await upload([
      {
        apartmentName,
        roomNo: '002',
        startDate: '2025-01-01',
        endDate: '2025-12-31',
        rentAmount: 1500,
      },
    ]).expect(201);
    const batchId = created.body.data.id as string;
    expect(
      (created.body.data.warnings as { message: string }[]).map(
        (warning) => warning.message,
      ),
    ).toEqual(expect.arrayContaining([expect.stringContaining('归档')]));
    await confirm(batchId).expect(201);
    const lease = await leaseOf('002');
    expect(lease.status).toBe(LeaseStatus.TERMINATED);
    expect(lease.importHandover).toMatchObject({
      occupancy: '已退租',
      rentFrom: null,
      managementStatus: 'MANAGED',
    });
  });

  it('导出已迁入租约并带系统编号', async () => {
    const result = await http()
      .get('/api/v1/staff/imports/history/export')
      .set(account.headers)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    const book = XLSX.read(result.body, { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(
      book.Sheets[LEASE_SHEET_NAME],
      { defval: '' },
    );
    const exported = rows.find((row) => row['房间号'] === '001');
    expect(exported).toMatchObject({
      公寓名称: apartmentName,
      租约编号: expect.stringMatching(/^ZL\d+$/),
      租金: 1800,
      租客姓名: '张三',
    });
  });

  it('已迁入批次重复提交被拒绝，缺失批次返回 404', async () => {
    const created = await upload([
      {
        apartmentName,
        roomNo: '003',
        startDate: '2026-01-01',
        rentAmount: 1000,
      },
    ]).expect(201);
    const batchId = created.body.data.id as string;
    await confirm(batchId).expect(201);
    await confirm(batchId).expect(400);
    await http()
      .get(
        '/api/v1/staff/imports/history/batches/00000000-0000-4000-8000-000000000000',
      )
      .set(account.headers)
      .expect(404);
  });
});
