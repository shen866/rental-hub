import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { KeyDepositsService } from '../src/modules/leases';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import {
  Bill,
  BillStatus,
  requireBillAmount,
} from '../src/modules/bills/entities/bill.entity';
import { PaymentsService } from '../src/modules/bills';
import { PaymentMethod } from '../src/modules/bills/entities/payment-method.enum';
import { ExpensePaymentsService } from '../src/modules/expenses';
import {
  Expense,
  ExpenseStatus,
} from '../src/modules/expenses/entities/expense.entity';
import { unzipSync } from 'fflate';
import type { INestApplication } from '@nestjs/common';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { ImportsService } from '../src/modules/imports/imports.service';
import { HistoryExcelParser } from '../src/modules/imports/parsers/history-excel.parser';
import { createTestApp, createUser } from './helpers';

describe('经营台账迁移', () => {
  let app: INestApplication;
  let owner: Awaited<ReturnType<typeof createUser>>;
  beforeAll(async () => {
    app = await createTestApp();
    owner = await createUser(app, 'owner');
  });
  afterAll(async () => {
    await app.close();
  });

  it('整批关联新租约与应收，导出保留房态、余额、表底及编号，再次提交拒绝重复接管', async () => {
    const { userId } = owner;
    const service = app.get(ImportsService);
    const parser = app.get(HistoryExcelParser);
    const today = startOfDay(businessDateStart());
    const startDate = today.subtract(2, 'month').format('YYYY-MM-DD');
    const endDate = today.add(1, 'year').format('YYYY-MM-DD');
    const roomNo = '001';
    const file = parser.buildMigrationWorkbook({
      apartments: [
        {
          rowNumber: 2,
          apartmentName: '迁移公寓',
          address: '测试地址',
          landlordName: '测试房东',
          startDate,
          endDate,
          rentAmount: 5000,
          billedThroughMonth: startDate.slice(0, 7),
          defaultWaterUnitPrice: 4,
          defaultManagementFee: 30,
          defaultNetworkFee: 20,
        },
      ],
      rooms: [{ rowNumber: 2, roomNo: '003' }],
      leases: [
        {
          rowNumber: 2,
          roomNo,
          rentCycle: '季付',
          billedThroughMonth: startDate.slice(0, 7),
          depositAmount: 1500,
          keyDepositAmount: 100,
          keyDepositPaidAmount: 80,
          keyHolding: 2,
          additionalFees: JSON.stringify([{ name: '电梯费', amount: 25 }]),
          autoRenew: '否',
          startDate,
          endDate,
          rentAmount: 1500,
          managementFee: 0,
          powerUnitPrice: 1,
          waterBaseline: 0,
          powerBaseline: 12,
        },
        {
          rowNumber: 3,
          roomNo: '002',
          startDate,
          endDate,
          rentAmount: 900,
          billedThroughMonth: startDate.slice(0, 7),
          powerUnitPrice: 1,
          waterBaseline: 0,
          powerBaseline: 0,
        },
      ],
      openingBills: [
        {
          rowNumber: 2,
          direction: '应收',
          roomNo: '002',
          billType: '租金',
          amount: 1500,
          settledAmount: 300,
          period: startDate,
          dueDate: startDate,
        },
        {
          rowNumber: 3,
          direction: '应付',
          billType: '固定费用',
          amount: 480,
          settledAmount: 80,
          period: startDate,
          dueDate: startDate,
        },
        {
          rowNumber: 4,
          direction: '应付',
          billType: '其他支出',
          amount: 50,
          settledAmount: 50,
          period: startDate,
          dueDate: startDate,
        },
      ],
    });
    const batch = await service.createBatch(file, '迁移.xlsx', userId);
    expect(batch.errors).toContainEqual(
      expect.objectContaining({
        sheet: 'openingBills',
        rowNumber: 3,
        field: 'billType',
      }),
    );
    await expect(service.confirm(batch.id, userId)).rejects.toThrow(
      '未通过校验',
    );
    const invalidMonth = await service.updateRow(batch.id, 'openingBills', 2, {
      period: today.format('YYYY-MM-DD'),
    });
    expect(invalidMonth.errors).toContainEqual(
      expect.objectContaining({ rowNumber: 2, field: 'period' }),
    );
    await service.updateRow(batch.id, 'openingBills', 2, { period: startDate });
    const corrected = await service.updateRow(batch.id, 'openingBills', 3, {
      billType: '维修维护',
    });
    expect(corrected.errors).toEqual([]);
    const confirmed = await service.confirm(batch.id, userId);
    expect(
      new Set(confirmed.leases.outcomes.map((row) => row.leaseRef)).size,
    ).toBe(2);
    expect(confirmed.leases.outcomes[0].leaseRef).toMatch(/^ZL\d+$/);
    const db = app.get(DataSource);
    const leaseId = confirmed.leases.outcomes[0].leaseId;
    const lease = await db.manager.findOneByOrFail(Lease, { id: leaseId });
    expect(lease).not.toHaveProperty('keyDepositAmount');
    expect(
      await db.query(
        'SELECT name, phone, "profileStatus" FROM tenants WHERE id=$1',
        [lease.tenantId],
      ),
    ).toEqual([{ name: null, phone: null, profileStatus: 'PENDING' }]);
    await expect(
      db.query("UPDATE tenants SET name = '' WHERE id=$1", [lease.tenantId]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      db.query('UPDATE tenants SET "profileStatus"=\'COMPLETE\' WHERE id=$1', [
        lease.tenantId,
      ]),
    ).rejects.toMatchObject({ code: '23514' });
    expect(lease.importHandover?.rentFrom).toBe(
      startOfDay(startDate).add(3, 'month').format('YYYY-MM-DD'),
    );
    const keys = app.get(KeyDepositsService);
    expect(await keys.snapshot(leaseId, db.manager)).toMatchObject({
      holding: 2,
      balance: 80,
    });
    await db.transaction((m) =>
      keys.returnKeys(
        leaseId,
        {
          requestId: randomUUID(),
          quantity: 1,
          amount: 40,
          method: PaymentMethod.CASH,
        },
        userId,
        m,
      ),
    );
    expect(await keys.snapshot(leaseId, db.manager)).toMatchObject({
      holding: 1,
      balance: 40,
    });
    await expect(
      db.transaction((m) =>
        keys.prepareCheckout(leaseId, 2, 40, randomUUID(), userId, m),
      ),
    ).rejects.toThrow();
    const saved = await service.getDetail(batch.id);
    expect(saved.rows!.apartments[0].apartmentCode).toMatch(/^GY-/);
    const files = Object.values(
      unzipSync(await service.exportSystemData(userId)),
    );
    expect(files).toHaveLength(1);
    const exported = Buffer.from(files[0]);
    const rows = parser.parseMigrationWorkbook(exported);
    expect(rows.rooms).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ roomNo, status: '已租' }),
        expect.objectContaining({ roomNo: '003', status: '空置' }),
      ]),
    );
    expect(rows.leases[0]).toMatchObject({
      rentCycle: '季付',
      depositAmount: 1500,
      keyDepositAmount: 60,
      keyDepositPaidAmount: 40,
      keyHolding: 1,
      networkFee: 20.01,
      waterUnitPrice: 4,
      autoRenew: '否',
      additionalFees: JSON.stringify([
        { name: '电梯费', amount: 25, type: null },
      ]),
      waterBaseline: 0,
      powerBaseline: 12,
    });
    expect(rows.openingBills?.[0]).toMatchObject({
      roomNo: '002',
      amount: 1500,
      settledAmount: 300,
    });
    expect(rows.openingBills).toContainEqual(
      expect.objectContaining({
        direction: '应付',
        billType: '维修维护',
        amount: 480,
        settledAmount: 80,
      }),
    );
    const receivableId = rows.openingBills![0].sourceBillId!.slice(
      'bill-'.length,
    );
    const payableId = rows
      .openingBills!.find((b) => b.billType === '维修维护')!
      .sourceBillId!.slice('expense-'.length);
    const receivable = await db.manager.findOneByOrFail(Bill, {
      id: receivableId,
    });
    await app
      .get(PaymentsService)
      .recordLeasePayment(receivable.leaseId, userId, {
        statementIds: [receivable.statementId!],
        amount: 1200,
        method: PaymentMethod.BANK_TRANSFER,
      });
    await app
      .get(ExpensePaymentsService)
      .recordExpensePayment(payableId, userId, {
        amount: 400,
        method: PaymentMethod.BANK_TRANSFER,
      });
    expect(
      await db.manager.findOneByOrFail(Bill, { id: receivableId }),
    ).toMatchObject({ paidAmount: 1500, status: BillStatus.PAID });
    expect(
      await db.manager.findOneByOrFail(Expense, { id: payableId }),
    ).toMatchObject({ paidAmount: 480, status: ExpenseStatus.PAID });
    const paidExport = Object.values(
      unzipSync(await service.exportSystemData(userId)),
    )[0];
    expect(
      parser.parseMigrationWorkbook(Buffer.from(paidExport)).openingBills,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ amount: 1500, settledAmount: 1500 }),
        expect.objectContaining({ amount: 480, settledAmount: 480 }),
      ]),
    );
    expect(rows.openingBills).toContainEqual(
      expect.objectContaining({
        direction: '应付',
        billType: '其他支出',
        amount: 50,
        settledAmount: 50,
      }),
    );
    const checkoutId = randomUUID();
    await db.transaction((m) =>
      keys.prepareCheckout(leaseId, 1, 40, checkoutId, userId, m),
    );
    expect((await keys.snapshot(leaseId, db.manager)).holding).toBe(0);
    const foreignBillFile = parser.buildMigrationWorkbook({
      apartments: [],
      leases: [],
      openingBills: [
        {
          ...rows.openingBills![0],
          sourceBillId: undefined,
          apartmentCode: 'GY002',
        },
      ],
    });
    const foreignBill = await service.createBatch(
      foreignBillFile,
      '其他公寓.xlsx',
      userId,
    );
    expect(foreignBill.errors).toContainEqual(
      expect.objectContaining({ field: 'roomNo', sheet: 'openingBills' }),
    );
    await expect(service.confirm(foreignBill.id, userId)).rejects.toThrow(
      '未通过校验',
    );
    const billFile = parser.buildMigrationWorkbook({
      apartments: [],
      leases: [],
      openingBills: rows.openingBills,
    });
    const repeatedBill = await service.createBatch(
      billFile,
      '重复账单.xlsx',
      userId,
    );
    expect(repeatedBill.errors).toContainEqual(
      expect.objectContaining({ field: 'sourceBillId' }),
    );
    const repeat = await service.createBatch(exported, '再次导入.xlsx', userId);
    expect(repeat.failedRows).toBeGreaterThan(0);
    await expect(service.confirm(repeat.id, userId)).rejects.toThrow(
      '未通过校验',
    );
  });

  it('迁入后退租先补齐周期应收，保留欠款供收款，收清才可结算', async () => {
    const { userId, headers } = owner;
    const month = startOfDay(businessDateStart()).startOf('month');
    const startDate = month.subtract(2, 'month').format('YYYY-MM-DD');
    const endDate = month.add(1, 'year').format('YYYY-MM-DD');
    const billedThroughMonth = startDate.slice(0, 7);
    const roomNo = '002';
    const file = app.get(HistoryExcelParser).buildMigrationWorkbook({
      apartments: [
        {
          rowNumber: 2,
          apartmentName: '退租拦截公寓',
          address: '测试地址',
          landlordName: '测试房东',
          startDate,
          endDate,
          rentAmount: 5000,
          billedThroughMonth,
          defaultManagementFee: 30,
          defaultNetworkFee: 20,
          defaultWaterUnitPrice: 4,
        },
      ],
      leases: [
        {
          rowNumber: 2,
          roomNo,
          startDate,
          endDate,
          rentAmount: 900,
          billedThroughMonth,
          powerUnitPrice: 1,
          waterBaseline: 0,
          powerBaseline: 0,
        },
      ],
      openingBills: [
        {
          rowNumber: 2,
          direction: '应收',
          roomNo,
          billType: '租金',
          amount: 1500,
          settledAmount: 300,
          period: startDate,
          dueDate: startDate,
        },
      ],
    });
    const imports = app.get(ImportsService);
    const batch = await imports.createBatch(file, '退租.xlsx', userId);
    expect(batch.errors).toEqual([]);
    const result = await imports.confirm(batch.id, userId);
    const leaseId = result.leases.outcomes[0].leaseId!;
    const repo = app.get(DataSource).getRepository(Bill);
    const opening = await repo.findOneByOrFail({ leaseId });
    const http = request(app.getHttpServer());
    const plan = '/api/v1/staff/leases/' + leaseId + '/checkout-plan';
    await http
      .post(plan)
      .set(headers)
      .send({
        terminateDate: month.format('YYYY-MM-DD'),
        terminationReason: 'MUTUAL',
      })
      .expect(201);
    const settle = () =>
      http
        .post(plan + '/settle')
        .set(headers)
        .send({
          returnedKeyCount: 0,
          keyRefundAmount: 0,
          finalWaterReading: 2,
          finalPowerReading: 4,
          paymentMethod: 'CASH',
          paymentAmount: 12,
        });
    const payments = app.get(PaymentsService);
    const collect = (bill: Bill) =>
      payments.recordLeasePayment(bill.leaseId, userId, {
        statementIds: [bill.statementId!],
        amount: requireBillAmount(bill) - bill.paidAmount,
        method: PaymentMethod.BANK_TRANSFER,
      });
    expect((await settle().expect(400)).body.message).toContain('¥3100.00');
    await collect(opening);
    expect((await settle().expect(400)).body.message).toContain('¥1900.00');
    const listDue = async () => {
      const response = await http
        .post(plan + '/bills')
        .set(headers)
        .expect(201);
      return response.body.data as Bill[];
    };
    const due = await listDue();
    expect(due).toHaveLength(6);
    expect(await listDue()).toEqual(due);
    for (const bill of due) await collect(bill);
    expect(await listDue()).toEqual([]);
    expect((await settle().expect(201)).body.data).toMatchObject({
      unpaidPeriodicAmount: 0,
      settlementNetAmount: 12,
    });
  });
});
