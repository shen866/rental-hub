import {
  createTestApp,
  createUser,
  enterFixture,
  switchToNewApartment,
} from './helpers';
import { BadRequestException } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { KeyDepositsService } from '../src/modules/deposit-accounts';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import {
  Bill,
  BillStatus,
  requireBillAmount,
} from '../src/modules/bills/entities/bill.entity';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { BillingEngineService, PaymentsService } from '../src/modules/bills';
import { PaymentMethod } from '../src/shared/payment-method.enum';
import {
  Expense,
  ExpenseStatus,
} from '../src/modules/expenses/entities/expense.entity';
import { unzipSync } from 'fflate';
import type { INestApplication } from '@nestjs/common';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { ImportsService } from '../src/modules/imports/services/imports.service';
import { HistoryExcelParser } from '../src/modules/imports/parsers/history-excel.parser';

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
    enterFixture(app, owner.headers);
    await switchToNewApartment(app, owner.headers, '迁移公寓', '测试地址');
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
          settledThroughMonth: startDate.slice(0, 7),
          defaultWaterUnitPrice: 4,
          defaultMonthlyManagementFee: 30,
          defaultMonthlyNetworkFee: 20,
          defaultMonthlySanitationFee: 8,
        },
      ],
      rooms: [{ rowNumber: 2, roomNo: '003' }],
      leases: [
        {
          rowNumber: 2,
          roomNo,
          rentCycle: '月付',
          settledThroughMonth: startDate.slice(0, 7),
          depositAmount: 1500,
          keyDepositAmount: 100,
          keyDepositPaidAmount: 80,
          keyHolding: 2,
          monthlyFees: [{ name: '电梯费', amount: 25 }],
          autoRenew: '否',
          startDate,
          endDate,
          rentAmount: 1500,
          monthlyManagementFee: 14.5,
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
          settledThroughMonth: today.subtract(1, 'month').format('YYYY-MM'),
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
    const missingRooms = (draft: Pick<typeof batch, 'warnings'>) =>
      draft.warnings?.filter(
        (w) => w.sheet === 'leases' && w.field === 'roomNo',
      );
    expect(missingRooms(batch)).toEqual([
      expect.objectContaining({
        rowNumber: 3,
        message: expect.stringContaining('「001」'),
      }),
      expect.objectContaining({
        rowNumber: 4,
        message: expect.stringContaining('「002」'),
      }),
    ]);
    expect(missingRooms(await service.getDetail(batch.id))).toEqual(
      missingRooms(batch),
    );
    expect(batch.leaseStatusCounts).toEqual({ ACTIVE: 2 });
    const added = await service.resolveMissingRoom(batch.id, 3, {
      action: 'addRoom',
      updatedAt: batch.updatedAt.toISOString(),
    });
    await expect(
      service.resolveMissingRoom(batch.id, 3, {
        action: 'removeLease',
        updatedAt: batch.updatedAt.toISOString(),
      }),
    ).rejects.toThrow('重新核对');
    expect(added.rows?.rooms?.at(-1)?.roomNo).toBe('001');
    expect(missingRooms(added)?.map((w) => w.rowNumber)).toEqual([4]);
    const restored = await service.removeRow(
      batch.id,
      'rooms',
      added.rows!.rooms!.at(-1)!.rowNumber,
    );
    expect(missingRooms(restored)).toEqual(missingRooms(batch));
    expect(batch.errors).toContainEqual(
      expect.objectContaining({
        sheet: 'openingBills',
        rowNumber: 4,
        field: 'billType',
      }),
    );
    expect(batch.errors).toEqual(
      expect.arrayContaining(
        [3, 4].map((rowNumber) =>
          expect.objectContaining({
            sheet: 'openingBills',
            rowNumber,
            field: 'settledAmount',
          }),
        ),
      ),
    );
    await expect(service.confirm(batch.id, userId)).rejects.toThrow(
      '未通过校验',
    );
    const invalidMonth = await service.updateRow(batch.id, 'openingBills', 3, {
      period: today.subtract(3, 'month').format('YYYY-MM-DD'),
    });
    expect(invalidMonth.errors).toContainEqual(
      expect.objectContaining({ rowNumber: 3, field: 'period' }),
    );
    await service.updateRow(batch.id, 'openingBills', 3, {
      period: today.format('YYYY-MM-DD'),
      settledAmount: 1500,
    });
    const corrected = await service.updateRow(batch.id, 'openingBills', 4, {
      billType: '维修维护',
      settledAmount: 480,
    });
    expect(corrected.errors).toEqual([]);
    await expect(
      service.confirm(batch.id, userId, '2000-01-01T00:00:00.000Z'),
    ).rejects.toThrow('批次已修改');
    const confirmed = await service.confirm(
      batch.id,
      userId,
      corrected.updatedAt.toISOString(),
    );
    await expect(service.confirm(batch.id, userId)).rejects.toThrow(
      '该批次已迁入',
    );
    expect(
      new Set(confirmed.leases.outcomes.map((row) => row.leaseRef)).size,
    ).toBe(2);
    expect(confirmed.leases.outcomes[0].leaseRef).toMatch(/^ZL\d+$/);
    const db = app.get(DataSource);
    // 维修维护和其他支出均挂在拿房合同上，不能在公寓毛利中漏掉或重复计算。
    const ledger = await app
      .get(LedgerService)
      .apartmentPeriod(
        confirmed.apartments.outcomes[0].apartmentId,
        startDate.slice(0, 7),
      );
    expect(ledger.billProgress.payable).toBe(530);
    expect(ledger.payable).toBe(530);
    expect(ledger.grossProfit).toBe(ledger.receivable - 530);
    const leaseId = confirmed.leases.outcomes[0].leaseId;
    const lease = await db.manager.findOneByOrFail(Lease, { id: leaseId });
    expect(
      await db.query(
        'SELECT name,amount::float AS amount FROM lease_fees WHERE "leaseId"=$1',
        [lease.id],
      ),
    ).toEqual(
      expect.arrayContaining([
        { name: '电梯费', amount: 25 },
        { name: '网费', amount: 20 },
        { name: '管理费', amount: 14.5 },
        { name: '卫生费', amount: 8 },
      ]),
    );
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
      startOfDay(startDate).add(1, 'month').format('YYYY-MM-DD'),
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
    ).rejects.toMatchObject({
      constructor: BadRequestException,
      message: '退还数量不能超过未退回数量，数量和金额不能同时为 0',
    });
    expect(await keys.snapshot(leaseId, db.manager)).toMatchObject({
      holding: 1,
      balance: 40,
    });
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
      rentCycle: '月付',
      depositAmount: 1500,
      keyDepositAmount: 60,
      keyDepositPaidAmount: 40,
      keyHolding: 1,
      monthlyNetworkFee: 20,
      monthlyManagementFee: 14.5,
      monthlySanitationFee: 8,
      waterUnitPrice: 4,
      autoRenew: '否',
      monthlyFees: [{ name: '电梯费', amount: 25 }],
      waterBaseline: 0,
      powerBaseline: 12,
    });
    expect(rows.openingBills?.[0]).toMatchObject({
      roomNo: '002',
      amount: 1500,
      settledAmount: 1500,
    });
    expect(rows.openingBills).toContainEqual(
      expect.objectContaining({
        direction: '应付',
        billType: '维修维护',
        amount: 480,
        settledAmount: 480,
      }),
    );
    const receivableId = rows.openingBills![0].sourceBillId!.slice(
      'bill-'.length,
    );
    const payableId = rows
      .openingBills!.find((b) => b.billType === '维修维护')!
      .sourceBillId!.slice('expense-'.length);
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
    await db.query(
      `INSERT INTO checkouts(id,"leaseId",status,"terminateDate") VALUES ($1,$2,'SETTLED',CURRENT_DATE)`,
      [checkoutId, leaseId],
    );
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
    await expect(
      service.createBatch(foreignBillFile, '其他公寓.xlsx', userId),
    ).rejects.toThrow('当前公寓不一致');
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
    const billing = app.get(BillingEngineService);
    const mixedLease = confirmed.leases.outcomes[1].leaseId!;
    await billing.billUpTo(mixedLease, {
      horizon: today.toDate(),
      forTermination: true,
    });
    const mixedBills = await db.manager.findBy(Bill, { leaseId: mixedLease });
    expect(
      mixedBills.filter((b) => b.category === BillCategory.RENT),
    ).toHaveLength(1);
    expect(mixedBills).toContainEqual(
      expect.objectContaining({ name: '管理费', status: BillStatus.UNPAID }),
    );
    await billing.billUpTo(leaseId, {
      horizon: startOfDay(startDate).add(3, 'month').toDate(),
    });
    const billed = await db.manager.findBy(Bill, { leaseId });
    const rent = billed.find((bill) => bill.name === '房租');
    expect(rent?.statementId).toBeTruthy();
    expect(billed).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: '管理费',
          totalAmount: 14.5,
          statementId: rent!.statementId,
        }),
        expect.objectContaining({
          name: '卫生费',
          totalAmount: 8,
          statementId: rent!.statementId,
        }),
        expect.objectContaining({
          name: '电梯费',
          totalAmount: 25,
          statementId: rent!.statementId,
        }),
        expect.objectContaining({
          name: '网费',
          totalAmount: 20,
          statementId: rent!.statementId,
        }),
      ]),
    );
  });

  it('迁入后退租先补齐周期应收，保留欠款供收款，收清才可结算', async () => {
    enterFixture(app, owner.headers);
    await switchToNewApartment(app, owner.headers, '退租拦截公寓', '测试地址');
    const { userId, headers } = owner;
    const month = startOfDay(businessDateStart()).startOf('month');
    const startDate = month.subtract(2, 'month').format('YYYY-MM-DD');
    const endDate = month.add(1, 'year').format('YYYY-MM-DD');
    const settledThroughMonth = startDate.slice(0, 7);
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
          settledThroughMonth,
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
          settledThroughMonth,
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
          settledAmount: 1500,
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
  it('在线空草稿可继续编辑，整批确认后接续经营，重复提交不能重复建档', async () => {
    enterFixture(app, owner.headers);
    await switchToNewApartment(app, owner.headers, '在线测试公寓', '测试地址');
    const http = request(app.getHttpServer());
    const path = '/api/v1/staff/imports/migration/batches';
    const draft = await http
      .post(path + '/draft')
      .set(owner.headers)
      .expect(201);
    const id: string = draft.body.data.id;
    const service = app.get(ImportsService);
    expect(draft.body.data).toMatchObject({ status: 'PENDING', totalRows: 0 });
    await http
      .post(path + '/' + id + '/confirm')
      .set(owner.headers)
      .expect(400);
    const today = startOfDay(businessDateStart());
    const start = today.subtract(2, 'month').startOf('month');
    const startDate = start.format('YYYY-MM-DD');
    const endDate = today.add(1, 'year').format('YYYY-MM-DD');
    await service.addRow(id, 'apartments', {
      apartmentName: '在线测试公寓',
      address: '测试地址',
      landlordName: '在线测试房东',
      startDate,
      endDate,
      takenOverOn: startDate,
      rentAmount: 4000,
      depositAmount: 1000,
      depositPaidAmount: 0,
      settledThroughMonth: today.format('YYYY-MM'),
    });
    await service.addRow(id, 'rooms', { roomNo: '102' });
    await service.addRow(id, 'leases', {
      roomNo: '101',
      startDate,
      endDate,
      rentAmount: 2000,
      depositAmount: 500,
      waterUnitPrice: 3,
      powerUnitPrice: 1,
      waterBaseline: 0,
      powerBaseline: 0,
      settledThroughMonth: today.format('YYYY-MM'),
    });
    await service.addRow(id, 'openingBills', {
      direction: '应收',
      roomNo: '101',
      billType: '租金',
      period: today.format('YYYY-MM-DD'),
      dueDate: today.format('YYYY-MM-DD'),
      amount: 2000,
      settledAmount: 2000,
    });
    const detail = await http
      .get(path + '/' + id)
      .set(owner.headers)
      .expect(200);
    expect(detail.body.data.errors).toEqual([]);
    expect(detail.body.data).toMatchObject({
      failedRows: 0,
      review: {
        roomCount: 2,
        vacantRooms: 1,
        leaseCount: 1,
        received: 2000,
        paid: 0,
        tenantDeposits: 500,
        landlordDeposit: 0,
        leases: [
          {
            nextCycle: today
              .startOf('month')
              .add(1, 'month')
              .format('YYYY-MM-DD'),
            settledAmount: 2000,
          },
        ],
      },
    });
    const result = await http
      .post(path + '/' + id + '/confirm')
      .set(owner.headers)
      .expect(201);
    const leaseId: string = result.body.data.leases.outcomes[0].leaseId;
    const history = await http
      .get('/api/v1/staff/bills/statements')
      .query({ leaseId, billingMonth: today.format('YYYY-MM') })
      .set(owner.headers)
      .expect(200);
    expect(history.body.data.items).toContainEqual(
      expect.objectContaining({ paidAmount: 2000 }),
    );
    expect(
      (
        await app
          .get(BillingEngineService)
          .billUpTo(leaseId, { horizon: today.toDate(), forTermination: true })
      ).billIds,
    ).toEqual([]);
    const apartmentId: string = result.body.data.apartmentId;
    const apartment = await http
      .get('/api/v1/staff/apartments/' + apartmentId)
      .set(owner.headers)
      .expect(200);
    expect(apartment.body.data.status).toBe('OPERATING');
    const contract = await http
      .get(
        '/api/v1/staff/master-leases/' +
          apartment.body.data.currentMasterLeaseId,
      )
      .set(owner.headers)
      .expect(200);
    expect(contract.body.data.takenOverAt).toContain(startDate);
    await http
      .post(path + '/' + id + '/confirm')
      .set(owner.headers)
      .expect(400);
  });
});
