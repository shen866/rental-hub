import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import * as XLSX from 'xlsx';
import {
  Apartment,
  ApartmentStatus,
} from '../src/modules/apartments/entities/apartment.entity';
import { Room } from '../src/modules/apartments/entities/room.entity';
import {
  Lease,
  LeaseStatus,
} from '../src/modules/leases/entities/lease.entity';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { LeaseFee } from '../src/modules/leases/entities/lease-fee.entity';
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
import { dateKeyOf } from '../src/common/utils/date.util';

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

describe('历史事实导入与经营接续 (e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;
  let db: DataSource;
  const sourceName = `来源-${randomUUID()}`;
  const apartmentName = `导入-${randomUUID()}`;
  const leaseRef = 'L001';
  const cutoffDate = '2026-09-07';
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
      .field('cutoffDate', cutoffDate)
      .field('mode', 'INITIAL')
      .attach('file', workbook(data), 'history.xlsx');
  const confirm = (id: string) =>
    http()
      .post('/api/v1/staff/imports/history/confirm')
      .set(account.headers)
      .send({ batchId: id });

  it('预览不写业务记录，展示原应收、已收、欠款及待迁入', async () => {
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
    expect(lease.autoRenew).toBe(true);
    expect(historical.paidAmount).toBe(1500);
    expect(
      await db.getRepository(Payment).countBy({ billId: historical.id }),
    ).toBe(0);
    expect(
      await app
        .get(BillingEngineService)
        .billUpTo(lease.id, { horizon: new Date('2026-09-07') }),
    ).toEqual({ billIds: [] });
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
  it('启用经营前不能在正常收款入口追收历史欠款', async () => {
    await expect(
      app
        .get(PaymentsService)
        .recordBillPayment(historical.id, account.userId, {
          amount: 300,
          method: 'CASH' as never,
        }),
    ).rejects.toThrow('迁入确认');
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
  it('完成全部接续确认后一次性启用，使用已结算终值并开放经营入口', async () => {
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
    const { billIds } = await app
      .get(BillingEngineService)
      .billUpTo(lease.id, { horizon: new Date('2026-09-07') });
    expect(billIds).toHaveLength(1);
    expect(
      (await db.getRepository(Bill).findOneByOrFail({ id: billIds[0] }))
        .totalAmount,
    ).toBe(15);
    expect(
      await app
        .get(BillingEngineService)
        .billUpTo(lease.id, { horizon: new Date('2026-09-07') }),
    ).toEqual({ billIds: [] });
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
  it('无关经营数据变化不使预览失效，可直接确认', async () => {
    // 上下文快照只覆盖本批次的依赖范围：其它公寓的资料变化与本批次无关
    const unrelated = await db.getRepository(Apartment).save({
      name: `无关公寓-${randomUUID()}`,
      address: '无关地址',
    });
    const result = await preview({
      readings: [
        {
          rowNumber: 2,
          apartmentName,
          roomNo: '001',
          readingDate: '2026-06-30',
          waterValue: 100,
        },
      ],
    }).expect(200);
    await db
      .getRepository(Apartment)
      .update(unrelated.id, { address: '预览后变化的地址' });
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
    expect(await app.get(BillingEngineService).billUpTo(old.id)).toEqual({
      billIds: [],
    });
  });
  it('独立有效租约先保存，错误租约及关联账单整组保留且重试幂等', async () => {
    const data = await preview({
      leases: [
        {
          ...leaseRow,
          roomNo: 'partial-good',
          leaseRef: 'PARTIAL-GOOD',
          tenantPhone: '13800000201',
        },
        {
          ...leaseRow,
          roomNo: 'partial-bad',
          leaseRef: 'PARTIAL-BAD',
          tenantPhone: '13800000202',
          rentAmount: -1,
        },
      ],
      bills: [{ ...billRow, leaseRef: 'PARTIAL-BAD', billRef: 'PARTIAL-BILL' }],
    }).expect(200);
    expect(data.body.data).toMatchObject({ validRows: 1, invalidRows: 2 });
    const saved = await confirm(data.body.data.batchId).expect(201);
    expect(saved.body.data).toMatchObject({ successRows: 1, failedRows: 2 });
    const repeated = await confirm(data.body.data.batchId).expect(201);
    expect(repeated.body.data).toEqual(saved.body.data);
    const items = await http()
      .get(
        `/api/v1/staff/imports/history/handover?batchId=${data.body.data.batchId}`,
      )
      .set(account.headers)
      .expect(200);
    expect(items.body.data).toHaveLength(1);
    expect(items.body.data[0].lease.importHandover.leaseRef).toBe(
      'PARTIAL-GOOD',
    );
    expect(
      await db.getRepository(Bill).countBy({ historicalRef: 'PARTIAL-BILL' }),
    ).toBe(0);
    const detail = await http()
      .get(`/api/v1/staff/imports/history/tasks/${data.body.data.batchId}`)
      .set(account.headers)
      .expect(200);
    expect(detail.body.data.errors).toHaveLength(2);
  });

  it('占位租客的完整接续规则直接就绪，批量启用保留成功并报告失败', async () => {
    const result = await preview({
      leases: [
        {
          ...leaseRow,
          leaseRef: 'READY',
          roomNo: 'ready',
          tenantName: undefined,
          tenantPhone: undefined,
          rentFrom: '2026-10-01',
          waterBillingMode: '包含在租金内',
          powerBillingMode: '固定费用',
          powerFixedAmount: 80,
        },
      ],
    }).expect(200);
    expect(result.body.data.errors).toEqual([]);
    await confirm(result.body.data.batchId).expect(201);
    const list = await http()
      .get(
        `/api/v1/staff/imports/history/handover?batchId=${result.body.data.batchId}`,
      )
      .set(account.headers)
      .expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ canPublish: true, blockers: [] });
    expect(list.body.data[0].lease.tenant.isPlaceholder).toBe(true);
    const leaseId = list.body.data[0].lease.id;
    const missingId = randomUUID();
    const published = await http()
      .post('/api/v1/staff/imports/history/bulk/publish')
      .set(account.headers)
      .send({ leaseIds: [leaseId, missingId] })
      .expect(201);
    expect(published.body.data).toMatchObject([
      { leaseId, success: true },
      { leaseId: missingId, success: false, error: '导入租约不存在' },
    ]);
    const outcomes = await http()
      .get('/api/v1/staff/imports/history/bulk/results')
      .set(account.headers)
      .expect(200);
    expect(outcomes.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          leaseId,
          status: 'SUCCESS',
          runId: published.body.data[0].runId,
        }),
        expect.objectContaining({
          leaseId: missingId,
          status: 'FAILED',
          error: '导入租约不存在',
        }),
      ]),
    );

    await http()
      .post('/api/v1/staff/imports/history/bulk/publish')
      .set(account.headers)
      .send({ leaseIds: [leaseId] })
      .expect(201);
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id: leaseId }))
        .importHandover?.managementStatus,
    ).toBe('MANAGED');
  });

  it('当前租约内补录读数，合并保存收费与账单；错误金额回滚整个操作', async () => {
    const result = await preview({
      leases: [
        {
          ...leaseRow,
          leaseRef: 'EDIT',
          roomNo: 'edit',
          tenantPhone: '13800000204',
        },
      ],
      bills: [
        {
          ...billRow,
          leaseRef: 'EDIT',
          billRef: 'EDIT-BILL',
          paidAmount: undefined,
        },
      ],
    }).expect(200);
    await confirm(result.body.data.batchId).expect(201);
    const list = await http()
      .get(
        `/api/v1/staff/imports/history/handover?batchId=${result.body.data.batchId}`,
      )
      .set(account.headers)
      .expect(200);
    const leaseId = list.body.data[0].lease.id;
    const endpoint = `/api/v1/staff/imports/history/handover/${leaseId}`;
    const readings = await http()
      .post(`${endpoint}/readings`)
      .set(account.headers)
      .send({ readingDate: '2026-08-31', waterValue: 150 })
      .expect(201);
    expect(readings.body.data).toHaveLength(1);
    await http()
      .post(`${endpoint}/readings`)
      .set(account.headers)
      .send({ readingDate: '2026-08-31', waterValue: 150 })
      .expect(201);
    await http()
      .post(`${endpoint}/readings`)
      .set(account.headers)
      .send({ readingDate: '2026-09-08', waterValue: 160 })
      .expect(201);
    await http()
      .post(`${endpoint}/readings`)
      .set(account.headers)
      .send({ readingDate: '2099-12-31', waterValue: 170 })
      .expect(400);
    const bill = await db.getRepository(Bill).findOneByOrFail({ leaseId });
    const values = {
      confirmed: true,
      rentFrom: '2026-10-01',
      waterBillingMode: 'METERED',
      waterReadingId: readings.body.data[0].id,
      powerBillingMode: 'INCLUDED',
    };
    await http()
      .post(endpoint)
      .set(account.headers)
      .send({
        ...values,
        openingBills: [{ billId: bill.id, paidAmount: 9999 }],
      })
      .expect(400);
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id: leaseId }))
        .importHandover?.rentFrom,
    ).toBeNull();
    await http()
      .post(endpoint)
      .set(account.headers)
      .send({
        ...values,
        openingBills: [{ billId: bill.id, paidAmount: 1000 }],
      })
      .expect(201);
    expect(
      (await db.getRepository(Bill).findOneByOrFail({ id: bill.id }))
        .openingPaidAmount,
    ).toBe(1000);
    expect(await db.getRepository(Payment).countBy({ billId: bill.id })).toBe(
      0,
    );
    const ready = await http()
      .get(
        `/api/v1/staff/imports/history/handover?batchId=${result.body.data.batchId}`,
      )
      .set(account.headers)
      .expect(200);
    expect(ready.body.data[0]).toMatchObject({
      canPublish: true,
      blockers: [],
    });
  });
  it('批量水电规则只补缺项，重试不重复收费也不覆盖已确认项目', async () => {
    const target = await db.getRepository(Lease).findOneOrFail({
      where: {
        room: { roomNo: 'partial-good', apartment: { name: apartmentName } },
      },
    });
    const body = {
      leaseIds: [target.id],
      values: {
        confirmed: true,
        waterBillingMode: 'FIXED',
        waterFixedAmount: 25,
        powerBillingMode: 'INCLUDED',
      },
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await http()
        .post('/api/v1/staff/imports/history/bulk/handover')
        .set(account.headers)
        .send(body)
        .expect(201);
      expect(result.body.data).toMatchObject([
        { leaseId: target.id, success: true },
      ]);
    }
    await http()
      .post('/api/v1/staff/imports/history/bulk/handover')
      .set(account.headers)
      .send({
        ...body,
        values: { confirmed: true, waterBillingMode: 'INCLUDED' },
      })
      .expect(201);
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id: target.id }))
        .importHandover?.waterBillingMode,
    ).toBe('FIXED');
    expect(
      await db
        .getRepository(LeaseFee)
        .countBy({ leaseId: target.id, name: '水费（固定）' }),
    ).toBe(1);
  });

  it('按表模板只使用明确指定的已结算基准，检查结果展示实际日期和读数', async () => {
    const result = await preview({
      leases: [
        {
          ...leaseRow,
          roomNo: 'meter-template',
          leaseRef: 'METER-TEMPLATE',
          tenantPhone: '13800000205',
          rentFrom: '2026-10-01',
          waterBillingMode: '按表计费',
          waterBaselineDate: '2026-08-31',
          powerBillingMode: '包含在租金内',
        },
      ],
      readings: [
        {
          rowNumber: 2,
          apartmentName,
          roomNo: 'meter-template',
          leaseRef: 'METER-TEMPLATE',
          readingDate: '2026-08-31',
          waterValue: 120,
        },
      ],
    }).expect(200);
    expect(result.body.data.errors).toEqual([]);
    await confirm(result.body.data.batchId).expect(201);
    const list = await http()
      .get(
        `/api/v1/staff/imports/history/handover?batchId=${result.body.data.batchId}`,
      )
      .set(account.headers)
      .expect(200);
    expect(list.body.data[0]).toMatchObject({ canPublish: true, blockers: [] });
    expect(list.body.data[0].summary.join(' ')).toContain(
      '2026-08-31 · 读数 120',
    );
  });
  it('暂存账单拆分守恒、金额纠错重新核实、版本冲突不覆盖；撤销保留来源与共享房间租客', async () => {
    const ref = 'CORRECTION';
    const original = {
      leases: [{ ...leaseRow, leaseRef: ref, roomNo: 'CORR' }],
      bills: [
        { ...billRow, leaseRef: ref, billRef: 'CORR-B', rentAmount: undefined },
      ],
    };
    const previewed = await preview(original).expect(200);
    expect(previewed.body.data.errors).toEqual([]);
    await confirm(previewed.body.data.batchId).expect(201);
    const target = await db.getRepository(Lease).findOneByOrFail({
      room: { roomNo: 'CORR', apartment: { name: apartmentName } },
    });
    const bill = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: target.id });
    const version = target.importHandover?.revision ?? 0;
    const path = `/api/v1/staff/imports/history/handover/${target.id}`;
    const items = [
      {
        category: 'RENT',
        name: '租金',
        amount: 1700,
        periodStart: '2026-08-01',
        periodEnd: '2026-08-31',
      },
      {
        category: 'OTHER',
        name: '管理费',
        amount: 100,
        periodStart: '2026-08-01',
        periodEnd: '2026-08-31',
      },
    ];
    await http()
      .post(`${path}/corrections`)
      .set(account.headers)
      .send({
        version,
        reason: '拆分原始合计',
        bills: [{ billId: bill.id, mode: 'SPLIT', items }],
      })
      .expect(201);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: bill.id }),
    ).toMatchObject({ totalAmount: 1800, openingPaidAmount: 1500 });
    await http()
      .post(`${path}/corrections`)
      .set(account.headers)
      .send({ version, reason: '旧页面提交', rentAmount: 999 })
      .expect(409);
    await http()
      .post(`${path}/corrections`)
      .set(account.headers)
      .send({
        version: version + 1,
        reason: '账单原额录错',
        bills: [
          {
            billId: bill.id,
            mode: 'REPLACE',
            items: [{ ...items[0], amount: 1400 }],
          },
        ],
      })
      .expect(201);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: bill.id }),
    ).toMatchObject({
      status: BillStatus.UNVERIFIED,
      totalAmount: 1400,
      openingPaidAmount: 1500,
    });
    await http()
      .post(`/api/v1/staff/imports/history/bills/${bill.id}/verify`)
      .set(account.headers)
      .send({ paidAmount: 1300 })
      .expect(201);
    const history = await http()
      .get(`${path}/history`)
      .set(account.headers)
      .expect(200);
    expect(history.body.data).toHaveLength(2);
    const impact = await http()
      .get(`${path}/revoke-preview`)
      .set(account.headers)
      .expect(200);
    expect(impact.body.data.blockers).toEqual([]);
    await http()
      .post(`${path}/revoke`)
      .set(account.headers)
      .send({
        version: impact.body.data.version,
        scopeToken: impact.body.data.scopeToken,
        reason: '错误关联重导',
      })
      .expect(201);
    expect(
      await db.getRepository(Lease).findOneBy({ id: target.id }),
    ).toBeNull();
    const retained = await db.getRepository(Lease).findOne({
      where: { id: target.id },
      withDeleted: true,
      relations: { room: true, tenant: true },
    });
    expect(retained?.room).toBeTruthy();
    expect(retained?.tenant).toBeTruthy();
    expect(
      (await http().get(`${path}/history`).set(account.headers).expect(200))
        .body.data,
    ).toHaveLength(3);
    const repeated = await preview(original).expect(200);
    expect(repeated.body.data.errors).toEqual([]);
    await confirm(repeated.body.data.batchId).expect(201);
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ roomId: target.roomId }))
        .id,
    ).not.toBe(target.id);
  });
  it('数据截止日之后发生的事实如实迁入：读数、退租与账单都不受截止日切割', async () => {
    const apartmentName2 = `导入后续-${randomUUID()}`;
    await db.getRepository(Apartment).save({
      name: apartmentName2,
      address: '测试地址',
      status: ApartmentStatus.DELIVERED,
    });
    const result = await http()
      .post('/api/v1/staff/imports/history/preview')
      .set(account.headers)
      .field('sourceName', `来源后续-${randomUUID()}`)
      .field('cutoffDate', '2026-09-01')
      .field('mode', 'INITIAL')
      .attach(
        'file',
        workbook({
          leases: [
            {
              rowNumber: 2,
              apartmentName: apartmentName2,
              roomNo: '101',
              leaseRef: 'L101',
              tenantName: '后迁租客',
              tenantPhone: '13800000011',
              startDate: '2026-01-01',
              endDate: '2026-12-31',
              termType: '固定期限',
              occupancy: '已退租',
              terminatedDate: '2026-09-05',
              rentCycle: '月付',
              rentAmount: 1800,
              depositAmount: 1000,
              depositPaid: 1000,
              keyDepositAmount: 0,
              keyDepositPaid: 0,
            },
          ],
          bills: [
            {
              rowNumber: 2,
              apartmentName: apartmentName2,
              leaseRef: 'L101',
              billRef: 'B101',
              billingDate: '2026-09-03',
              dueDate: '2026-09-05',
              periodStart: '2026-09-01',
              periodEnd: '2026-09-30',
              rentAmount: 1800,
              totalAmount: 1800,
              paidAmount: 0,
            },
          ],
          readings: [
            {
              rowNumber: 2,
              apartmentName: apartmentName2,
              roomNo: '101',
              leaseRef: 'L101',
              readingDate: '2026-09-05',
              waterValue: 150,
              powerValue: 300,
            },
          ],
        }),
        'history.xlsx',
      )
      .expect(200);
    expect(result.body.data.errors).toEqual([]);
    await confirm(result.body.data.batchId).expect(201);
    const room = await db.getRepository(Room).findOneByOrFail({
      apartment: { name: apartmentName2 },
      roomNo: '101',
    });
    const archived = await db.getRepository(Lease).findOneByOrFail({
      roomId: room.id,
    });
    expect(archived.status).toBe(LeaseStatus.TERMINATED);
    expect(dateKeyOf(archived.terminatedAt!)).toBe('2026-09-05');
    const importedBill = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: archived.id });
    expect(dateKeyOf(importedBill.billingDate)).toBe('2026-09-03');
    expect(Number(importedBill.totalAmount)).toBe(1800);
    const importedReading = await db
      .getRepository(MeterReading)
      .findOneByOrFail({
        meter: { roomId: room.id, type: 'WATER' as never },
        readingDate: new Date('2026-09-05'),
      });
    expect(Number(importedReading.value)).toBe(150);
  });
  it('未来日期被拒绝：起租、退租、抄表以及未来的数据截止日', async () => {
    const apartmentName3 = `导入未来-${randomUUID()}`;
    await db.getRepository(Apartment).save({
      name: apartmentName3,
      address: '测试地址',
      status: ApartmentStatus.DELIVERED,
    });
    const future = await http()
      .post('/api/v1/staff/imports/history/preview')
      .set(account.headers)
      .field('sourceName', `来源未来-${randomUUID()}`)
      .field('cutoffDate', '2026-09-01')
      .field('mode', 'INITIAL')
      .attach(
        'file',
        workbook({
          leases: [
            {
              rowNumber: 2,
              apartmentName: apartmentName3,
              roomNo: '201',
              leaseRef: 'L201',
              tenantName: '未来起租',
              tenantPhone: '13800000012',
              startDate: '2099-01-01',
              endDate: '2099-12-31',
              termType: '固定期限',
              occupancy: '在住',
              rentCycle: '月付',
              rentAmount: 1800,
            },
            {
              rowNumber: 3,
              apartmentName: apartmentName3,
              roomNo: '202',
              leaseRef: 'L202',
              tenantName: '未来退租',
              tenantPhone: '13800000013',
              startDate: '2026-01-01',
              endDate: '2026-12-31',
              termType: '固定期限',
              occupancy: '已退租',
              terminatedDate: '2099-01-02',
              rentCycle: '月付',
              rentAmount: 1800,
            },
          ],
          readings: [
            {
              rowNumber: 2,
              apartmentName: apartmentName3,
              roomNo: '201',
              readingDate: '2099-01-03',
              waterValue: 1,
            },
          ],
        }),
        'future.xlsx',
      )
      .expect(200);
    const messages: string[] = future.body.data.errors.map(
      (item: { message: string }) => item.message,
    );
    expect(messages).toContain('起租日期在未来；尚未起租的合同请走正常签约');
    expect(messages).toContain('退租日期不能是未来日期');
    expect(messages).toContain('抄表日期不能是未来日期');
    await http()
      .post('/api/v1/staff/imports/history/preview')
      .set(account.headers)
      .field('sourceName', `来源未来截止-${randomUUID()}`)
      .field('cutoffDate', '2099-01-01')
      .field('mode', 'INITIAL')
      .attach(
        'file',
        workbook({
          leases: [
            {
              rowNumber: 2,
              apartmentName: apartmentName3,
              roomNo: '203',
              leaseRef: 'L203',
              tenantName: '正常租客',
              tenantPhone: '13800000014',
              startDate: '2026-01-01',
              endDate: '2026-12-31',
              termType: '固定期限',
              occupancy: '在住',
              rentCycle: '月付',
              rentAmount: 1800,
            },
          ],
        }),
        'future-cutoff.xlsx',
      )
      .expect(400);
  });
  it('首个新账期可早于数据截止日，截止日当天的读数可作为起算点', async () => {
    const apartmentName4 = `导入接续-${randomUUID()}`;
    await db.getRepository(Apartment).save({
      name: apartmentName4,
      address: '测试地址',
      status: ApartmentStatus.DELIVERED,
    });
    const result = await http()
      .post('/api/v1/staff/imports/history/preview')
      .set(account.headers)
      .field('sourceName', `来源接续-${randomUUID()}`)
      .field('cutoffDate', '2026-09-01')
      .field('mode', 'INITIAL')
      .attach(
        'file',
        workbook({
          leases: [
            {
              rowNumber: 2,
              apartmentName: apartmentName4,
              roomNo: '301',
              leaseRef: 'L301',
              tenantName: '接续租客',
              tenantPhone: '13800000021',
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
            },
          ],
          bills: [
            {
              rowNumber: 2,
              apartmentName: apartmentName4,
              leaseRef: 'L301',
              billRef: 'B301',
              billingDate: '2026-06-01',
              dueDate: '2026-06-05',
              periodStart: '2026-06-01',
              periodEnd: '2026-06-30',
              rentAmount: 1800,
              totalAmount: 1800,
              paidAmount: 1800,
            },
          ],
          readings: [
            {
              rowNumber: 2,
              apartmentName: apartmentName4,
              roomNo: '301',
              readingDate: '2026-09-01',
              waterValue: 120,
              powerValue: 200,
            },
          ],
        }),
        'active.xlsx',
      )
      .expect(200);
    expect(result.body.data.errors).toEqual([]);
    await confirm(result.body.data.batchId).expect(201);
    const room = await db.getRepository(Room).findOneByOrFail({
      apartment: { name: apartmentName4 },
      roomNo: '301',
    });
    const target = await db.getRepository(Lease).findOneByOrFail({
      roomId: room.id,
    });
    const waterBaseline = await db.getRepository(MeterReading).findOneByOrFail({
      meter: { roomId: room.id, type: 'WATER' as never },
      readingDate: new Date('2026-09-01'),
    });
    const powerBaseline = await db.getRepository(MeterReading).findOneByOrFail({
      meter: { roomId: room.id, type: 'POWER' as never },
      readingDate: new Date('2026-09-01'),
    });
    const handoverResponse = await http()
      .post(`/api/v1/staff/imports/history/handover/${target.id}`)
      .set(account.headers)
      .send({
        rentFrom: '2026-07-01',
        rentAmount: 1800,
        rentCycle: 'MONTHLY',
        waterBillingMode: 'METERED',
        waterUnitPrice: 5,
        waterReadingId: waterBaseline.id,
        powerBillingMode: 'METERED',
        powerUnitPrice: 1,
        powerReadingId: powerBaseline.id,
        confirmed: true,
      });
    expect(handoverResponse.status).toBe(201);
    const confirmed = await db.getRepository(Lease).findOneByOrFail({
      id: target.id,
    });
    expect(confirmed.importHandover).toMatchObject({
      rentFrom: '2026-07-01',
      waterReadingId: waterBaseline.id,
      powerReadingId: powerBaseline.id,
    });
    await http()
      .post(`/api/v1/staff/imports/history/handover/${target.id}/publish`)
      .set(account.headers)
      .expect(201);
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id: target.id })).status,
    ).toBe(LeaseStatus.ACTIVE);
  });

  it('跨租约批量核实期初已收：只提交部分账单、超额失败、结果可回查、阻塞项减少', async () => {
    const openingSource = `核实来源-${randomUUID()}`;
    const previewed = await http()
      .post('/api/v1/staff/imports/history/preview')
      .set(account.headers)
      .field('sourceName', openingSource)
      .field('cutoffDate', cutoffDate)
      .field('mode', 'INITIAL')
      .attach(
        'file',
        workbook({
          leases: [
            {
              ...leaseRow,
              roomNo: 'opening-a',
              leaseRef: 'OPEN-A',
              tenantPhone: '13800000301',
            },
            {
              ...leaseRow,
              roomNo: 'opening-b',
              leaseRef: 'OPEN-B',
              tenantPhone: '13800000302',
            },
          ],
          bills: (
            [
              ['OPEN-A', 'OPEN-A1', '2026-05'],
              ['OPEN-A', 'OPEN-A2', '2026-06'],
              ['OPEN-A', 'OPEN-A3', '2026-07'],
              ['OPEN-B', 'OPEN-B1', '2026-05'],
            ] as const
          ).map(([ref, billRef, month]) => ({
            ...billRow,
            leaseRef: ref,
            billRef,
            billingDate: `${month}-01`,
            dueDate: `${month}-05`,
            periodStart: `${month}-01`,
            periodEnd: `${month}-30`,
            paidAmount: undefined,
          })),
        }),
        'opening.xlsx',
      )
      .expect(200);
    expect(previewed.body.data.errors).toEqual([]);
    const openingBatchId = previewed.body.data.batchId;
    await confirm(openingBatchId).expect(201);
    const targetA = await db.getRepository(Lease).findOneByOrFail({
      room: { roomNo: 'opening-a', apartment: { name: apartmentName } },
    });
    const targetB = await db.getRepository(Lease).findOneByOrFail({
      room: { roomNo: 'opening-b', apartment: { name: apartmentName } },
    });
    const billOf = (ref: string) =>
      db.getRepository(Bill).findOneByOrFail({ historicalRef: ref });
    const [a1, a2, a3, b1] = await Promise.all(
      ['OPEN-A1', 'OPEN-A2', 'OPEN-A3', 'OPEN-B1'].map(billOf),
    );

    const list = await http()
      .get(
        `/api/v1/staff/imports/history/opening-bills?leaseId=${targetA.id}&pageSize=100`,
      )
      .set(account.headers)
      .expect(200);
    expect(list.body.data.summary).toEqual({
      billCount: 3,
      amountTotal: 5400,
      leaseCount: 1,
    });
    expect(list.body.data.total).toBe(3);
    expect(
      list.body.data.items.map((item: { billRef: string }) => item.billRef),
    ).toEqual(['OPEN-A1', 'OPEN-A2', 'OPEN-A3']);
    expect(
      list.body.data.items.find(
        (item: { billRef: string }) => item.billRef === 'OPEN-A1',
      ),
    ).toMatchObject({
      apartmentName,
      roomNo: 'opening-a',
      tenantName: '导入租客',
      leaseId: targetA.id,
      leaseRef: 'OPEN-A',
      periodStart: '2026-05-01',
      periodEnd: '2026-05-30',
      dueDate: '2026-05-05',
      totalAmount: 1800,
      openingPaidAmount: 0,
      managementStatus: 'STAGED',
    });
    const byKeyword = await http()
      .get(
        '/api/v1/staff/imports/history/opening-bills?keyword=OPEN-B1&pageSize=100',
      )
      .set(account.headers)
      .expect(200);
    expect(
      byKeyword.body.data.items.map(
        (item: { billRef: string }) => item.billRef,
      ),
    ).toEqual(['OPEN-B1']);
    const bySource = await http()
      .get(
        `/api/v1/staff/imports/history/opening-bills?sourceName=${encodeURIComponent(openingSource)}&pageSize=100`,
      )
      .set(account.headers)
      .expect(200);
    expect(bySource.body.data.summary).toEqual({
      billCount: 4,
      amountTotal: 7200,
      leaseCount: 2,
    });

    const blockersOf = async () => {
      const response = await http()
        .get(`/api/v1/staff/imports/history/handover?batchId=${openingBatchId}`)
        .set(account.headers)
        .expect(200);
      return response.body.data.find(
        (item: { lease: { id: string } }) => item.lease.id === targetA.id,
      ).blockers as string[];
    };
    expect(await blockersOf()).toContain('核实 3 笔账单期初已收');

    const verified = await http()
      .post('/api/v1/staff/imports/history/opening-bills/verify')
      .set(account.headers)
      .send({
        items: [
          { billId: a1.id, paidAmount: 1500 },
          { billId: a2.id, paidAmount: 2000 },
          { billId: b1.id, paidAmount: 1800 },
        ],
      })
      .expect(201);
    const runId = verified.body.data[0].runId;
    expect(verified.body.data).toEqual([
      { billId: a1.id, success: true, runId },
      {
        billId: a2.id,
        success: false,
        error: '期初已收不能超过减免后应收',
        runId,
      },
      { billId: b1.id, success: true, runId },
    ]);

    expect(await billOf('OPEN-A1')).toMatchObject({
      openingPaidAmount: 1500,
      paidAmount: 1500,
      status: BillStatus.UNPAID,
    });
    // 超额的账单被拒绝后保持原样，未提交的账单不补零
    expect(await billOf('OPEN-A2')).toMatchObject({
      openingPaidAmount: 0,
      paidAmount: 0,
      status: BillStatus.UNVERIFIED,
    });
    expect(await billOf('OPEN-A3')).toMatchObject({
      openingPaidAmount: 0,
      paidAmount: 0,
      status: BillStatus.UNVERIFIED,
    });
    expect(await billOf('OPEN-B1')).toMatchObject({
      openingPaidAmount: 1800,
      paidAmount: 1800,
      status: BillStatus.PAID,
    });
    expect(await db.getRepository(Payment).countBy({ billId: a1.id })).toBe(0);

    const outcomes = await http()
      .get('/api/v1/staff/imports/history/bulk/results')
      .set(account.headers)
      .expect(200);
    expect(
      outcomes.body.data.filter(
        (row: { runId: string }) => row.runId === runId,
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          billId: a1.id,
          leaseId: targetA.id,
          action: 'VERIFY_OPENING',
          status: 'SUCCESS',
        }),
        expect.objectContaining({
          billId: a2.id,
          leaseId: targetA.id,
          action: 'VERIFY_OPENING',
          status: 'FAILED',
          error: '期初已收不能超过减免后应收',
        }),
        expect.objectContaining({
          billId: b1.id,
          leaseId: targetB.id,
          action: 'VERIFY_OPENING',
          status: 'SUCCESS',
        }),
      ]),
    );

    // 重复提交与非法金额：该条失败并说明原因，其它项不受影响
    const repeated = await http()
      .post('/api/v1/staff/imports/history/opening-bills/verify')
      .set(account.headers)
      .send({ items: [{ billId: a1.id, paidAmount: 1500 }] })
      .expect(201);
    expect(repeated.body.data).toMatchObject([
      {
        billId: a1.id,
        success: false,
        error: '仅尚未核实且无后续收款的历史账单可核实期初已收',
      },
    ]);
    await http()
      .post('/api/v1/staff/imports/history/opening-bills/verify')
      .set(account.headers)
      .send({ items: [{ billId: a3.id, paidAmount: -1 }] })
      .expect(400);
    await http()
      .post('/api/v1/staff/imports/history/opening-bills/verify')
      .set(account.headers)
      .send({ items: [] })
      .expect(400);

    const finished = await http()
      .post('/api/v1/staff/imports/history/opening-bills/verify')
      .set(account.headers)
      .send({
        items: [
          { billId: a2.id, paidAmount: 1000 },
          { billId: a3.id, paidAmount: 1000 },
        ],
      })
      .expect(201);
    expect(finished.body.data).toMatchObject([
      { billId: a2.id, success: true },
      { billId: a3.id, success: true },
    ]);
    expect(
      (await blockersOf()).some((blocker) => blocker.includes('账单期初已收')),
    ).toBe(false);
    const remaining = await http()
      .get(
        `/api/v1/staff/imports/history/opening-bills?leaseId=${targetA.id}&pageSize=100`,
      )
      .set(account.headers)
      .expect(200);
    expect(remaining.body.data).toMatchObject({
      items: [],
      total: 0,
      summary: { billCount: 0, amountTotal: 0, leaseCount: 0 },
    });
  });

  it('错误行在线修正：覆盖层统一三处口径，refresh 感知修正，重传批次不带旧修正', async () => {
    const fixApartment = `导入修正-${randomUUID()}`;
    await db.getRepository(Apartment).save({
      name: fixApartment,
      address: '测试地址',
      status: ApartmentStatus.DELIVERED,
    });
    const fixLease = {
      rowNumber: 2,
      apartmentName: fixApartment,
      roomNo: 'fix-1',
      leaseRef: 'FIX-L1',
      tenantName: '修正租客',
      tenantPhone: '13800000401',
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
    };
    const badBill = {
      rowNumber: 2,
      apartmentName: fixApartment,
      leaseRef: 'FIX-L1',
      billRef: 'FIX-B1',
      billingDate: '2026-02-30',
      dueDate: '2026-08-05',
      periodStart: '2026-08-01',
      periodEnd: '2026-08-31',
      rentAmount: 2000,
      totalAmount: 1800,
      paidAmount: 0,
    };
    const result = await preview({
      leases: [fixLease],
      bills: [badBill],
    }).expect(200);
    const errors = result.body.data.errors;
    const dateError = errors.find(
      (item: { field?: string }) => item.field === 'billingDate',
    );
    expect(dateError).toMatchObject({
      sheet: '历史账单',
      rowNumber: 2,
      category: '日期',
      leaseRef: 'FIX-L1',
      message: '请输入有效日期，如 2026-09-07',
    });
    expect(
      errors.find((item: { field?: string }) => item.field === 'totalAmount'),
    ).toMatchObject({
      category: '金额',
      message: '费用明细合计与原应收不一致',
    });
    const fixBatchId = result.body.data.batchId;
    const rowPath = `/api/v1/staff/imports/history/batches/${fixBatchId}/rows/${encodeURIComponent('历史账单')}/2`;
    const refreshPath = `/api/v1/staff/imports/history/${fixBatchId}/refresh`;

    // 行值：文件原值 = 当前值，尚无覆盖层
    const before = await http().get(rowPath).set(account.headers).expect(200);
    expect(before.body.data.fileValues.billingDate).toBe('2026-02-30');
    expect(before.body.data.values.billingDate).toBe('2026-02-30');
    expect(before.body.data.corrections).toEqual({});

    // 未知列与未知工作表 400
    await http()
      .put(rowPath)
      .set(account.headers)
      .send({ set: { noSuchColumn: 1 } })
      .expect(400);
    await http()
      .put(
        `/api/v1/staff/imports/history/batches/${fixBatchId}/rows/${encodeURIComponent('业务表')}/2`,
      )
      .set(account.headers)
      .send({ set: { billingDate: '2026-08-01' } })
      .expect(400);
    // set 与 revert 均为空 400
    await http().put(rowPath).set(account.headers).send({}).expect(400);

    // 在线修正日期（upsert 覆盖层），返回该行最新修正记录
    const putResult = await http()
      .put(rowPath)
      .set(account.headers)
      .send({ set: { billingDate: '2026-08-01' }, reason: '原台账日期误填' })
      .expect(200);
    expect(putResult.body.data).toEqual({ billingDate: '2026-08-01' });

    // refresh 覆盖层感知：日期错误消失，金额错误仍在
    const refreshed = await http()
      .post(refreshPath)
      .set(account.headers)
      .expect(201);
    const refreshedErrors = refreshed.body.data.errors;
    expect(
      refreshedErrors.some(
        (item: { field?: string }) => item.field === 'billingDate',
      ),
    ).toBe(false);
    expect(
      refreshedErrors.find(
        (item: { field?: string }) => item.field === 'totalAmount',
      ),
    ).toMatchObject({
      category: '金额',
      message: '费用明细合计与原应收不一致',
    });

    // 行值：文件原值保留，当前值为覆盖值
    const after = await http().get(rowPath).set(account.headers).expect(200);
    expect(after.body.data.fileValues.billingDate).toBe('2026-02-30');
    expect(after.body.data.values.billingDate).toBe('2026-08-01');

    // 单字段还原：覆盖层删除，恢复文件口径
    const reverted = await http()
      .put(rowPath)
      .set(account.headers)
      .send({ revert: ['billingDate'] })
      .expect(200);
    expect(reverted.body.data).toEqual({});
    const revertedRow = await http()
      .get(rowPath)
      .set(account.headers)
      .expect(200);
    expect(revertedRow.body.data.values.billingDate).toBe('2026-02-30');
    // 还原后错误恢复（同批次 refresh 保留修正、还原同样生效）
    const restored = await http()
      .post(refreshPath)
      .set(account.headers)
      .expect(201);
    expect(
      restored.body.data.errors.some(
        (item: { field?: string }) => item.field === 'billingDate',
      ),
    ).toBe(true);

    // 重新修正日期与金额，清零错误后确认导入的是修正后的值
    await http()
      .put(rowPath)
      .set(account.headers)
      .send({ set: { billingDate: '2026-08-01' } })
      .expect(200);
    await http()
      .put(rowPath)
      .set(account.headers)
      .send({ set: { totalAmount: 2000 } })
      .expect(200);
    const clean = await http()
      .post(refreshPath)
      .set(account.headers)
      .expect(201);
    expect(clean.body.data.errors).toEqual([]);
    await confirm(fixBatchId).expect(201);
    const imported = await db
      .getRepository(Bill)
      .findOneByOrFail({ historicalRef: 'FIX-B1' });
    expect(dateKeyOf(imported.billingDate)).toBe('2026-08-01');
    expect(Number(imported.totalAmount)).toBe(2000);

    // 回归：新上传批次不带旧批次修正，原日期错误复现
    const reupload = await preview({
      leases: [fixLease],
      bills: [badBill],
    }).expect(200);
    expect(
      reupload.body.data.errors.some(
        (item: { field?: string; message?: string }) =>
          item.field === 'billingDate' &&
          item.message === '请输入有效日期，如 2026-09-07',
      ),
    ).toBe(true);
    expect(
      reupload.body.data.errors.some(
        (item: { field?: string }) => item.field === 'totalAmount',
      ),
    ).toBe(true);
  });
});
