import {
  createTestApp,
  createUser,
  enterFixture,
  switchToNewApartment,
} from './helpers';
import request from 'supertest';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { MeterType } from '../src/modules/apartments/entities/meter.entity';
import { DataSource } from 'typeorm';
import { unzipSync } from 'fflate';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { DailyBillingJob } from '../src/daily-billing/daily-billing.job';
import { BillingEngineService } from '../src/modules/bills';
import { ExpenseEngineService } from '../src/modules/expenses';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { ImportsService } from '../src/modules/imports/services/imports.service';
import { HistoryExcelParser } from '../src/modules/imports/parsers/history-excel.parser';

it('四表迁入后重跑首账，已结租金不重出，未结费用不漏出，导出可逐项核对', async () => {
  const app = await createTestApp();
  try {
    await app.get(DailyBillingJob).run();
    const { userId, headers } = await createUser(app, 'owner');
    enterFixture(app, headers);
    await switchToNewApartment(app, headers, '接管核账样本', '测试地址');
    const service = app.get(ImportsService);
    const parser = app.get(HistoryExcelParser);
    const month = startOfDay(businessDateStart()).startOf('month');
    const period = month.format('YYYY-MM');
    const first = month.format('YYYY-MM-DD');
    const previous = month.subtract(1, 'month').format('YYYY-MM-DD');
    const contract = {
      startDate: month.subtract(2, 'month').format('YYYY-MM-DD'),
      endDate: month.add(1, 'year').format('YYYY-MM-DD'),
      settledThroughMonth: previous.slice(0, 7),
    };
    const file = parser.buildMigrationWorkbook({
      apartments: [
        {
          rowNumber: 2,
          apartmentName: '接管核账样本',
          address: '测试地址',
          landlordName: '测试房东',
          ...contract,
          takenOverOn: first,
          rentAmount: 3000,
          depositAmount: 3000,
          depositPaidAmount: 3000,
          defaultWaterUnitPrice: 4,
          defaultPowerUnitPrice: 1,
          defaultMonthlyManagementFee: 30,
        },
      ],
      rooms: [
        { rowNumber: 2, roomNo: '001', status: '已租' },
        { rowNumber: 3, roomNo: '002', status: '已租' },
        { rowNumber: 4, roomNo: '003', status: '空置' },
      ],
      leases: [
        {
          rowNumber: 2,
          roomNo: '001',
          ...contract,
          rentAmount: 1500,
          depositAmount: 1500,
          keyDepositAmount: 100,
          keyDepositPaidAmount: 80,
          keyHolding: 2,
          waterBaseline: 10,
          powerBaseline: 50,
        },
        {
          rowNumber: 3,
          roomNo: '002',
          ...contract,
          rentAmount: 1800,
          waterBaseline: 0,
          powerBaseline: 0,
          monthlyManagementFee: 0,
        },
      ],
      openingBills: [
        {
          rowNumber: 2,
          direction: '应收',
          roomNo: '001',
          billType: '租金',
          amount: 1500,
          settledAmount: 1500,
          period: first,
          dueDate: first,
        },
        {
          rowNumber: 3,
          direction: '应付',
          billType: '维修维护',
          amount: 120,
          settledAmount: 120,
          period: previous,
          dueDate: previous,
        },
      ],
    });
    const draft = await service.createBatch(file, '合成.xlsx', userId);
    expect(draft.errors).toEqual([]);
    const result = await service.confirm(draft.id, userId);
    await expect(service.confirm(draft.id, userId)).rejects.toThrow('已迁入');
    const { apartmentId } = result.apartments.outcomes[0];
    for (let i = 0; i < 2; i++) {
      await app.get(BillingEngineService).generateCurrentBills(month.toDate());
      await app.get(ExpenseEngineService).generateExpenses(month.toDate());
    }
    const ledger = await app
      .get(LedgerService)
      .apartmentPeriod(apartmentId, period);
    expect(ledger).toMatchObject({
      receivable: 3330,
      payable: 3000,
      grossProfit: 330,
      remaining: 1830,
      received: 0,
      paid: 0,
      billProgress: { received: 1500, paid: 0 },
      tenantDepositNet: 1580,
      landlordDepositNet: 3000,
    });
    const db = app.get(DataSource);
    const leaseId = result.leases.outcomes[0].leaseId!;
    const pending = await db.manager.findBy(Bill, {
      leaseId,
      status: BillStatus.PENDING,
    });
    expect(pending.map((b) => b.meterType).sort()).toEqual(['POWER', 'WATER']);
    for (const bill of pending) {
      const currentReading = bill.meterType === MeterType.WATER ? 15 : 75;
      await request(app.getHttpServer())
        .post('/api/v1/staff/bills/' + bill.id + '/utility-reading')
        .set(headers)
        .send({ currentReading })
        .expect(201);
    }
    // 水 5 × 4，电 25 × 1。接管前的结清项不能生成接管后现金流。
    expect(
      await app.get(LedgerService).apartmentPeriod(apartmentId, period),
    ).toMatchObject({
      receivable: 3375,
      payable: 3000,
      grossProfit: 375,
      remaining: 1875,
      received: 0,
      paid: 0,
    });
    const files = Object.values(
      unzipSync(await service.exportSystemData(userId)),
    );
    expect(files).toHaveLength(1);
    const rows = parser.parseMigrationWorkbook(Buffer.from(files[0]));
    expect(rows.apartments).toMatchObject([
      {
        ...contract,
        takenOverOn: first,
        rentAmount: 3000,
        depositAmount: 3000,
        depositPaidAmount: 3000,
      },
    ]);
    expect(rows.rooms).toMatchObject([
      { roomNo: '001', status: '已租' },
      { roomNo: '002', status: '已租' },
      { roomNo: '003', status: '空置' },
    ]);
    expect(rows.leases).toMatchObject([
      {
        roomNo: '001',
        ...contract,
        rentAmount: 1500,
        monthlyManagementFee: 30,
        depositPaidAmount: 1500,
        keyDepositPaidAmount: 80,
        keyHolding: 2,
        waterBaseline: 15,
        powerBaseline: 75,
        waterUnitPrice: 4,
        powerUnitPrice: 1,
      },
      {
        roomNo: '002',
        ...contract,
        rentAmount: 1800,
        monthlyManagementFee: 0,
        waterBaseline: 0,
        powerBaseline: 0,
      },
    ]);
    // 两笔已结清的期初单和五笔未结单都应导出，每张来源单据只出现一次。
    const outstanding = { direction: '应收', period: first, settledAmount: 0 };
    const bills = rows.openingBills ?? [];
    expect(bills).toHaveLength(7);
    expect(new Set(bills.map((b) => b.sourceBillId)).size).toBe(7);
    expect(bills).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ...outstanding,
          roomNo: '001',
          billType: '租金',
          amount: 1500,
          settledAmount: 1500,
        }),
        expect.objectContaining({
          ...outstanding,
          roomNo: '001',
          billType: '固定费用',
          sourceBillName: '管理费',
          amount: 30,
        }),
        expect.objectContaining({
          ...outstanding,
          roomNo: '001',
          billType: '水电费用',
          sourceBillName: '水费',
          amount: 20,
        }),
        expect.objectContaining({
          ...outstanding,
          roomNo: '001',
          billType: '水电费用',
          sourceBillName: '电费',
          amount: 25,
        }),
        expect.objectContaining({
          ...outstanding,
          roomNo: '002',
          billType: '租金',
          amount: 1800,
        }),
        expect.objectContaining({
          direction: '应付',
          billType: '维修维护',
          amount: 120,
          settledAmount: 120,
          period: previous,
        }),
        expect.objectContaining({
          direction: '应付',
          billType: '租赁费用',
          amount: 3000,
          settledAmount: 0,
          period: first,
          payableSource: 'CONTRACT',
        }),
      ]),
    );
  } finally {
    await app.close();
  }
});
