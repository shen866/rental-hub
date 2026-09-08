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
  Lease,
  LeaseStatus,
} from '../src/modules/leases/entities/lease.entity';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { MeterReading } from '../src/modules/bills/entities/meter-reading.entity';
import { BillingEngineService } from '../src/modules/bills/services/billing-engine.service';
import { PaymentsService } from '../src/modules/bills/services/payments.service';
import { ImportBatch } from '../src/modules/imports/entities/import-batch.entity';
import {
  LEASE_COLUMNS,
  BILL_COLUMNS,
  READING_COLUMNS,
} from '../src/modules/imports/parsers/history-excel.parser';
import type { HistoryParseResult } from '../src/modules/imports/types/history-row.type';
import { createTestApp, createUserAndOrg, type TestAccount } from './helpers';

/** 按公开模板列构造三表工作簿，避免测试绕过解析器。 */
function workbook(data: Partial<HistoryParseResult>) {
  const book = XLSX.utils.book_new();
  for (const [key, name, columns] of [
    ['leases', '租约台账', LEASE_COLUMNS],
    ['bills', '历史账单', BILL_COLUMNS],
    ['readings', '抄表记录', READING_COLUMNS],
  ] as const) {
    const rows = data[key];
    if (!rows) continue;
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        columns.map((c) => c.header),
        ...rows.map((row) =>
          columns.map(
            (c) => (row as unknown as Record<string, unknown>)[c.field] ?? null,
          ),
        ),
      ]),
      name,
    );
  }
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

describe('历史事实导入与经营接管 (e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;
  let db: DataSource;
  const sourceName = `来源-${randomUUID()}`;
  const apartmentName = `导入-${randomUUID()}`;
  const leaseRef = 'L001';
  const takeoverDate = '2026-09-07';
  let batchId: string;
  let lease: Lease;
  let historical: Bill;
  const leaseRow = {
    rowNumber: 2,
    apartmentName,
    roomNo: '001',
    leaseRef,
    tenantName: '导入租客',
    tenantPhone: '13800000001',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    termType: '固定期限',
    occupancy: '在住',
    rentCycle: '月付',
    rentAmount: 1800,
    depositAmount: 1000,
    depositPaid: 1000,
    keyDepositAmount: 0,
    keyDepositPaid: 0,
    waterUnitPrice: 5,
    powerUnitPrice: 1,
  };
  const billRow = {
    rowNumber: 2,
    apartmentName,
    leaseRef,
    billRef: 'B001',
    billingDate: '2026-08-01',
    dueDate: '2026-08-05',
    periodStart: '2026-08-01',
    periodEnd: '2026-08-31',
    rentAmount: 1800,
    totalAmount: 1800,
    paidAmount: 1500,
  };
  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '导入改造');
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
  const preview = (data: Partial<HistoryParseResult>) =>
    http()
      .post('/api/v1/staff/imports/history/preview')
      .set(account.headers)
      .field('sourceName', sourceName)
      .field('takeoverDate', takeoverDate)
      .field('mode', 'INITIAL')
      .attach('file', workbook(data), 'history.xlsx');
  const confirm = (id: string) =>
    http()
      .post('/api/v1/staff/imports/history/confirm')
      .set(account.headers)
      .send({ batchId: id });

  it('预览不写业务记录，展示原应收、已收、欠款及待接管', async () => {
    const result = await preview({
      leases: [leaseRow],
      bills: [billRow],
      readings: [
        {
          rowNumber: 2,
          apartmentName,
          roomNo: '001',
          readingDate: '2026-08-31',
          waterValue: 120,
          powerValue: 500,
        },
      ],
    }).expect(200);
    expect(result.body.data.errors).toEqual([]);
    expect(result.body.data.stats).toMatchObject({
      bills: 1,
      totalAmount: 1800,
      openingPaid: 1500,
      outstanding: 300,
      awaitingHandover: 1,
    });
    batchId = result.body.data.batchId;
    expect(
      await db
        .getRepository(Lease)
        .count({ where: { room: { apartment: { name: apartmentName } } } }),
    ).toBe(0);
  });
  it('确认与重复确认原子且幂等，不生成收款或历史自动出账', async () => {
    await confirm(batchId).expect(201);
    await confirm(batchId).expect(201);
    lease = await db.getRepository(Lease).findOneOrFail({
      where: { room: { apartment: { name: apartmentName } } },
    });
    historical = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: lease.id });
    expect(lease.status).toBe(LeaseStatus.DRAFT);
    expect(lease.importHandover).toMatchObject({ managementStatus: 'STAGED' });
    expect(lease.autoRenew).toBe(false);
    expect(historical.paidAmount).toBe(1500);
    expect(
      await db.getRepository(Payment).countBy({ billId: historical.id }),
    ).toBe(0);
    expect(
      await app
        .get(BillingEngineService)
        .generateLeaseBills(lease, { today: new Date('2026-09-07') }),
    ).toEqual([]);
    expect(
      await db.getRepository(ImportBatch).findOneByOrFail({ id: batchId }),
    ).toMatchObject({ status: 'COMPLETED' });
    const leaseList = await http()
      .get('/api/v1/staff/leases?pageSize=100')
      .set(account.headers)
      .expect(200);
    expect(leaseList.body.data.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: lease.id })]),
    );
    const billList = await http()
      .get('/api/v1/staff/bills?pageSize=100')
      .set(account.headers)
      .expect(200);
    expect(billList.body.data.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: historical.id })]),
    );
  });
  it('接管发布前不能在正常收款入口追收历史欠款', async () => {
    await expect(
      app
        .get(PaymentsService)
        .recordBillPayment(historical.id, account.userId, {
          amount: 300,
          method: 'CASH' as never,
        }),
    ).rejects.toThrow('接管检查');
  });
  it('重复文件跳过相同事实；相同来源编号不同金额拒绝', async () => {
    const duplicate = await preview({
      leases: [leaseRow],
      bills: [billRow],
    }).expect(200);
    expect(duplicate.body.data.errors).toEqual([]);
    expect(duplicate.body.data.stats.bills).toBe(0);
    expect(duplicate.body.data.stats.skipped).toBeGreaterThan(0);
    const conflict = await preview({
      bills: [{ ...billRow, totalAmount: 2000, rentAmount: 2000 }],
    }).expect(200);
    expect(conflict.body.data.errors[0].message).toContain('不同内容');
  });
  it('完成全部接管后一次性发布，使用已结算终值并开放经营入口', async () => {
    const result = await preview({
      readings: [
        {
          rowNumber: 2,
          apartmentName,
          roomNo: '001',
          readingDate: '2026-09-05',
          waterValue: 123,
        },
      ],
    }).expect(200);
    expect(result.body.data.errors).toEqual([]);
    await confirm(result.body.data.batchId).expect(201);
    const baseline = await db.getRepository(MeterReading).findOneOrFail({
      where: {
        meter: { roomId: lease.roomId, type: 'WATER' as never },
        readingDate: new Date('2026-08-31'),
      },
    });
    const powerBaseline = await db.getRepository(MeterReading).findOneOrFail({
      where: {
        meter: { roomId: lease.roomId, type: 'POWER' as never },
        readingDate: new Date('2026-08-31'),
      },
    });
    await http()
      .post(`/api/v1/staff/imports/history/handover/${lease.id}`)
      .set(account.headers)
      .send({
        rentFrom: '2026-10-01',
        waterBillingMode: 'METERED',
        waterReadingId: baseline.id,
        powerBillingMode: 'METERED',
        powerReadingId: powerBaseline.id,
        confirmed: true,
      })
      .expect(201);
    await http()
      .post(`/api/v1/staff/imports/history/handover/${lease.id}/publish`)
      .set(account.headers)
      .expect(201);
    lease = await db.getRepository(Lease).findOneByOrFail({ id: lease.id });
    expect(lease).toMatchObject({
      status: LeaseStatus.ACTIVE,
      importHandover: expect.objectContaining({ managementStatus: 'MANAGED' }),
    });
    await app
      .get(PaymentsService)
      .recordBillPayment(historical.id, account.userId, {
        amount: 300,
        method: 'CASH' as never,
      });
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: historical.id }),
    ).toMatchObject({
      paidAmount: 1800,
      openingPaidAmount: 1500,
      status: BillStatus.PAID,
    });
    const bills = await app
      .get(BillingEngineService)
      .generateLeaseBills(lease, { today: new Date('2026-09-07') });
    expect(bills).toHaveLength(1);
    expect(
      (await db.getRepository(Bill).findOneByOrFail({ id: bills[0].id }))
        .totalAmount,
    ).toBe(15);
    expect(
      await app
        .get(BillingEngineService)
        .generateLeaseBills(lease, { today: new Date('2026-09-07') }),
    ).toEqual([]);
  });
  it('缺读数不妨碍导入历史账单，未知已收不允许直接收款', async () => {
    const result = await preview({
      bills: [
        {
          ...billRow,
          billRef: 'B002',
          billingDate: '2026-07-01',
          periodStart: '2026-07-01',
          periodEnd: '2026-07-31',
          paidAmount: undefined,
        },
      ],
    }).expect(200);
    expect(result.body.data.errors).toEqual([]);
    await confirm(result.body.data.batchId).expect(201);
    const bill = await db
      .getRepository(Bill)
      .findOneByOrFail({ historicalRef: 'B002', leaseId: lease.id });
    expect(bill.status).toBe(BillStatus.UNVERIFIED);
    const normalBills = await http()
      .get('/api/v1/staff/bills?pageSize=100')
      .set(account.headers)
      .expect(200);
    expect(normalBills.body.data.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: bill.id })]),
    );
    await expect(
      app.get(PaymentsService).recordBillPayment(bill.id, account.userId, {
        amount: 1,
        method: 'CASH' as never,
      }),
    ).rejects.toThrow('尚未核实');
    await http()
      .post(`/api/v1/staff/imports/history/bills/${bill.id}/verify`)
      .set(account.headers)
      .send({ paidAmount: 1600 })
      .expect(201);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: bill.id }),
    ).toMatchObject({ status: BillStatus.UNPAID, openingPaidAmount: 1600 });
  });
  it('预览后业务变化会阻止旧预览提交，重新校验可继续', async () => {
    const result = await preview({
      readings: [
        {
          rowNumber: 2,
          apartmentName,
          roomNo: '001',
          readingDate: '2026-07-31',
          waterValue: 110,
        },
      ],
    }).expect(200);
    await db.getRepository(Lease).update(lease.id, { note: '期间发生变更' });
    await confirm(result.body.data.batchId).expect(409);
    await http()
      .post(`/api/v1/staff/imports/history/${result.body.data.batchId}/refresh`)
      .set(account.headers)
      .expect(201);
    await confirm(result.body.data.batchId).expect(201);
  });
  it('上下文失败的预览不留下半份租约；退租历史不自动续租', async () => {
    const invalid = await preview({
      leases: [
        {
          ...leaseRow,
          leaseRef: 'L-BAD',
          roomNo: '002',
          occupancy: '已退租',
          terminatedDate: '2026-02-01',
        },
      ],
      bills: [{ ...billRow, billRef: 'B-BAD', leaseRef: '不存在' }],
    }).expect(200);
    expect(invalid.body.data.errors.length).toBeGreaterThan(0);
    expect(
      await db.getRepository(Lease).count({
        where: {
          room: { roomNo: '002', apartment: { name: apartmentName } },
        },
      }),
    ).toBe(0);
    const valid = await preview({
      leases: [
        {
          ...leaseRow,
          leaseRef: 'L-OLD',
          roomNo: '003',
          endDate: '2026-02-01',
          occupancy: '已退租',
          terminatedDate: '2026-02-01',
        },
      ],
    }).expect(200);
    expect(valid.body.data.errors).toEqual([]);
    await confirm(valid.body.data.batchId).expect(201);
    const old = await db.getRepository(Lease).findOneOrFail({
      where: { room: { roomNo: '003', apartment: { name: apartmentName } } },
    });
    expect(old.status).toBe(LeaseStatus.TERMINATED);
    expect(old.endDate).not.toBeNull();
    expect(await app.get(BillingEngineService).generateLeaseBills(old)).toEqual(
      [],
    );
  });
});
