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
import { APARTMENT_IMPORT_COLUMNS } from '../src/modules/imports/apartment-import-columns';
import { IMPORT_COLUMNS } from '../src/modules/imports/history-columns';
import { APARTMENT_IMPORT_SHEET_NAME } from '../src/modules/imports/types/apartment-row.type';
import { LEASE_SHEET_NAME } from '../src/modules/imports/types/history-row.type';
import { createTestApp, createUserAndOrg, type TestAccount } from './helpers';

const BASE = '/api/v1/staff/imports/migration';
const VALID_METERED_INPUT = {
  waterUnitPrice: 5,
  waterBaseline: 100,
  powerUnitPrice: 1,
  powerBaseline: 200,
};

/** Excel 输入行：按列字段取值，行号由解析器赋予（与真实文件一致） */
type WorkbookInput = {
  apartments: Array<Record<string, unknown>>;
  leases: Array<Record<string, unknown>>;
};

/** 按公开模板列构造双工作表工作簿，避免测试绕过解析器 */
function workbook(rows: WorkbookInput) {
  const book = XLSX.utils.book_new();
  const append = (
    name: string,
    columns: Array<{ field: string; header: string }>,
    list: Array<Record<string, unknown>>,
  ) =>
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        columns.map((column) => column.header),
        ...list.map((row) =>
          columns.map((column) => row[column.field] ?? null),
        ),
      ]),
      name,
    );
  append(
    APARTMENT_IMPORT_SHEET_NAME,
    APARTMENT_IMPORT_COLUMNS,
    rows.apartments,
  );
  append(LEASE_SHEET_NAME, IMPORT_COLUMNS, rows.leases);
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

describe('数据迁入（合并迁入，批次制）(e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;
  let db: DataSource;
  // 预建「已迁入公寓」：租约行仅凭 DB 编号关联（同文件无对应公寓行）
  const existingApartmentCode = `DB-${randomUUID().slice(0, 8)}`;
  const existingApartmentName = `存量-${randomUUID()}`;
  const inFileApartmentCode = `XL-${randomUUID().slice(0, 8)}`;
  const inFileApartmentName = `新迁入-${randomUUID()}`;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '迁入批次');
    db = app.get(DataSource);
    await db.getRepository(Apartment).save({
      name: existingApartmentName,
      address: '测试地址',
      code: existingApartmentCode,
      status: ApartmentStatus.DELIVERED,
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  const http = () => request(app.getHttpServer());
  const upload = (rows: WorkbookInput, file = 'migration.xlsx') =>
    http()
      .post(`${BASE}/batches`)
      .set(account.headers)
      .attach('file', workbook(rows), file);
  const editRow = (
    batchId: string,
    sheet: 'apartments' | 'leases',
    rowNumber: number,
    set: object,
  ) =>
    http()
      .put(`${BASE}/batches/${batchId}/rows/${sheet}/${rowNumber}`)
      .set(account.headers)
      .send({ set });
  const confirm = (batchId: string) =>
    http().post(`${BASE}/batches/${batchId}/confirm`).set(account.headers);

  it('模板为双工作表（公寓台账 + 租约台账）且不含示例数据', async () => {
    const result = await http()
      .get(`${BASE}/template`)
      .set(account.headers)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    const book = XLSX.read(result.body, { type: 'buffer' });
    expect(book.SheetNames).toEqual([
      APARTMENT_IMPORT_SHEET_NAME,
      LEASE_SHEET_NAME,
    ]);
    for (const name of book.SheetNames) {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name], {
        header: 1,
      });
      expect(rows).toHaveLength(1);
    }
  });

  it('上传即建批次：校验错误带工作表定位保留在批次中，提交被拒绝；草稿可清除', async () => {
    const created = await upload({
      apartments: [
        {
          apartmentCode: inFileApartmentCode,
          apartmentName: inFileApartmentName,
          address: '台账新址 1 号',
          landlordName: '李四',
          startDate: '2024-03-01',
          endDate: '2027-02-28',
          rentAmount: 5000,
        },
      ],
      leases: [
        {
          apartmentCode: 'NOT-EXISTS',
          ...VALID_METERED_INPUT,
          roomNo: '901',
          startDate: '2026-01-01',
          rentAmount: 1800,
        },
      ],
    }).expect(201);
    const batchId = created.body.data.id as string;
    expect(created.body.data.kind).toBe('MIGRATION');
    expect(created.body.data.status).toBe('PENDING');
    expect(created.body.data.errors[0]).toMatchObject({
      sheet: 'leases',
      field: 'apartmentCode',
      message: expect.stringContaining('不存在'),
    });
    await confirm(batchId).expect(400);
    const detail = await http()
      .get(`${BASE}/batches/${batchId}`)
      .set(account.headers)
      .expect(200);
    expect(detail.body.data.failedRows).toBe(1);
    await http()
      .delete(`${BASE}/batches/${batchId}`)
      .set(account.headers)
      .expect(200);
    await http()
      .get(`${BASE}/batches/${batchId}`)
      .set(account.headers)
      .expect(404);
  });

  it('提交迁入：同文件公寓行先落成（编号建档、接管交付），租约按编号关联迁入', async () => {
    const created = await upload({
      apartments: [
        {
          apartmentCode: inFileApartmentCode,
          apartmentName: inFileApartmentName,
          address: '新址 1 号',
          landlordName: '李四',
          landlordPhone: '13800000000',
          startDate: '2024-03-01',
          endDate: '2027-02-28',
          rentAmount: 5000,
          depositAmount: 10000,
        },
      ],
      leases: [
        {
          apartmentCode: inFileApartmentCode,
          ...VALID_METERED_INPUT,
          roomNo: '001',
          tenantName: '张三',
          tenantPhone: '13800000001',
          startDate: '2026-01-01',
          endDate: '2099-12-31',
          rentAmount: 1800,
          depositAmount: 3600,
        },
      ],
    }).expect(201);
    const batchId = created.body.data.id as string;
    expect(created.body.data.errors).toEqual([]);

    const confirmed = await confirm(batchId).expect(201);
    expect(confirmed.body.data).toMatchObject({
      apartments: { imported: 1 },
      leases: { created: 1, updated: 0, unchanged: 0 },
    });
    const batch = await db
      .getRepository(ImportBatch)
      .findOneByOrFail({ id: batchId });
    expect(batch.status).toBe('COMPLETED');

    // 公寓：编号建档、接管后已交付
    const apartment = await db.getRepository(Apartment).findOneByOrFail({
      code: inFileApartmentCode,
    });
    expect(apartment.status).toBe(ApartmentStatus.DELIVERED);
    expect(apartment.name).toBe(inFileApartmentName);

    // 租约：落到同文件公寓的房间，直接启用、押金视为收齐
    const lease = await db.getRepository(Lease).findOneOrFail({
      where: { room: { apartment: { id: apartment.id }, roomNo: '001' } },
      relations: { room: { apartment: true }, tenant: true },
    });
    expect(lease.status).toBe(LeaseStatus.ACTIVE);
    expect(lease.importHandover).toMatchObject({
      managementStatus: 'MANAGED',
      occupancy: '在住',
    });
    const leaseRef = confirmed.body.data.leases.outcomes[0].leaseRef as string;
    expect(leaseRef).toMatch(/^ZL\d+$/);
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
    const room = await db
      .getRepository(Room)
      .findOneByOrFail({ id: lease.roomId });
    expect(room.status).toBe(RoomStatus.OCCUPIED);

    // 已迁入批次不可再编辑或清除
    await editRow(batchId, 'leases', 2, { rentAmount: 1 }).expect(400);
    await http()
      .delete(`${BASE}/batches/${batchId}`)
      .set(account.headers)
      .expect(400);
  });

  it('租约行仅凭 DB 编号关联已迁入公寓（同文件公寓台账为空）', async () => {
    const created = await upload({
      apartments: [],
      leases: [
        {
          apartmentCode: existingApartmentCode,
          ...VALID_METERED_INPUT,
          roomNo: '101',
          tenantName: '王五',
          tenantPhone: '13800000002',
          startDate: '2026-01-01',
          endDate: '2099-12-31',
          rentAmount: 1500,
        },
      ],
    }).expect(201);
    const confirmed = await confirm(created.body.data.id).expect(201);
    expect(confirmed.body.data).toMatchObject({
      apartments: { imported: 0 },
      leases: { created: 1 },
    });
    const apartment = await db.getRepository(Apartment).findOneByOrFail({
      code: existingApartmentCode,
    });
    const lease = await db.getRepository(Lease).findOneOrFail({
      where: { room: { apartment: { id: apartment.id }, roomNo: '101' } },
      relations: { tenant: true },
    });
    expect(lease.status).toBe(LeaseStatus.ACTIVE);
    expect(lease.tenant.name).toBe('王五');
  });

  it('按系统编号更新：补齐占位租客信息；行端点按工作表路由', async () => {
    const apartment = await db.getRepository(Apartment).findOneByOrFail({
      code: existingApartmentCode,
    });
    const previous = await db.getRepository(Lease).findOneOrFail({
      where: { room: { apartment: { id: apartment.id }, roomNo: '101' } },
    });
    const leaseRef = previous.importHandover!.leaseRef;

    const created = await upload({
      apartments: [],
      leases: [
        {
          leaseRef,
          apartmentCode: existingApartmentCode,
          ...VALID_METERED_INPUT,
          roomNo: '101',
          tenantName: '王五',
          tenantPhone: '13800000002',
          startDate: '2026-01-01',
          endDate: '2099-12-31',
          rentAmount: 1500,
        },
      ],
    }).expect(201);
    const batchId = created.body.data.id as string;
    // 行编辑路由：正确工作表命中，错误工作表 404
    const edited = await editRow(batchId, 'leases', 2, {
      tenantPhone: '13800000003',
    }).expect(200);
    expect(edited.body.data.errors).toEqual([]);
    await editRow(batchId, 'apartments', 2, { note: 'x' }).expect(404);

    const confirmed = await confirm(batchId).expect(201);
    expect(confirmed.body.data).toMatchObject({
      leases: { updated: 1 },
    });
    const tenant = await db
      .getRepository(Tenant)
      .findOneByOrFail({ id: previous.tenantId });
    expect(tenant.phone).toBe('13800000003');
  });

  it('下载批次为双工作表工作簿，可修正后重新上传', async () => {
    // 独立编号：避免与前面用例已建档的公寓产生「已有生效拿房合同」错误
    const downloadApartmentCode = `DL-${randomUUID().slice(0, 8)}`;
    const downloadApartmentName = `下载-${randomUUID()}`;
    const created = await upload({
      apartments: [
        {
          apartmentCode: downloadApartmentCode,
          apartmentName: downloadApartmentName,
          address: '台账新址 1 号',
          landlordName: '李四',
          startDate: '2024-03-01',
          endDate: '2027-02-28',
          rentAmount: 5000,
        },
      ],
      leases: [],
    }).expect(201);
    const batchId = created.body.data.id as string;
    expect(created.body.data.errors).toEqual([]);
    const result = await http()
      .get(`${BASE}/batches/${batchId}/download`)
      .set(account.headers)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    const book = XLSX.read(result.body, { type: 'buffer' });
    expect(book.SheetNames).toEqual([
      APARTMENT_IMPORT_SHEET_NAME,
      LEASE_SHEET_NAME,
    ]);
    const apartments = XLSX.utils.sheet_to_json<Record<string, string>>(
      book.Sheets[APARTMENT_IMPORT_SHEET_NAME],
      { defval: '' },
    );
    expect(apartments[0]).toMatchObject({ 公寓编号: downloadApartmentCode });
  });

  it('系统数据导出挂在迁入入口下', async () => {
    const result = await http()
      .get(`${BASE}/export`)
      .set(account.headers)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    const book = XLSX.read(result.body, { type: 'buffer' });
    expect(book.SheetNames).toEqual(['公寓', '租约', '账单']);
  });

  it('已迁入批次重复提交被拒绝，缺失批次返回 404', async () => {
    const created = await upload({
      apartments: [
        {
          apartmentCode: `R-${randomUUID().slice(0, 8)}`,
          apartmentName: `重复-${randomUUID()}`,
          address: '台账新址 2 号',
          landlordName: '李四',
          startDate: '2024-03-01',
          endDate: '2027-02-28',
          rentAmount: 5000,
        },
      ],
      leases: [],
    }).expect(201);
    const batchId = created.body.data.id as string;
    await confirm(batchId).expect(201);
    await confirm(batchId).expect(400);
    await http()
      .get(`${BASE}/batches/00000000-0000-4000-8000-000000000000`)
      .set(account.headers)
      .expect(404);
  });
});
