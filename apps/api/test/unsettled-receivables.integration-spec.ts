import { ExpenseEngineService } from '../src/modules/expenses';
import { Expense } from '../src/modules/expenses/entities/expense.entity';
import { loadMigrationRows } from '../src/modules/imports/exporters/system-data-export';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { BillingEngineService } from '../src/modules/bills';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { HistoryExcelParser } from '../src/modules/imports/parsers/history-excel.parser';
import { ImportsService } from '../src/modules/imports/services/imports.service';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import {
  createTestApp,
  createUser,
  enterFixture,
  switchToNewApartment,
} from './helpers';

it('迁入部分收款、结清和未收的租金后按月补跑只生成后续缺失租金，不产生期初收款流水', async () => {
  const app = await createTestApp();
  try {
    const { userId, headers } = await createUser(app, 'owner');
    enterFixture(app, headers);
    await switchToNewApartment(app, headers, '接续测试', '测试地址');
    const db = app.get(DataSource);
    const day = startOfDay(businessDateStart())
      .startOf('month')
      .subtract(3, 'month');
    const period = (index: number) =>
      day.add(index, 'month').format('YYYY-MM-DD');
    const contract = {
      rowNumber: 2,
      apartmentCode: 'GY-X',
      startDate: period(0),
      endDate: period(20),
    };
    const tenant = { roomNo: '201', sourceTenantId: randomUUID() };
    const file = app.get(HistoryExcelParser).buildMigrationWorkbook({
      apartments: [
        {
          ...contract,
          apartmentName: '接续测试',
          address: '测试地址',
          landlordName: '房东',
          rentAmount: 1000,
        },
      ],
      rooms: [
        {
          rowNumber: 2,
          apartmentCode: contract.apartmentCode,
          roomNo: '201',
          status: '已租',
        },
      ],
      leases: [
        {
          ...contract,
          ...tenant,
          tenantName: '租客',
          rentAmount: 100,
          newLeaseRef: 'ZL0004',
          settledThroughMonth: '尚未结清',
          waterUnitPrice: 5,
          powerUnitPrice: 1,
          waterBaseline: 0,
          powerBaseline: 0,
        },
      ],
      openingBills: [
        ...[400, 0].map((settledAmount, index) => ({
          rowNumber: 5 + index,
          apartmentCode: contract.apartmentCode,
          sourceBillId: 'expense-' + randomUUID(),
          payableSource: 'CONTRACT',
          direction: '应付',
          billType: '租赁费用',
          sourceBillName: '房租',
          amount: 1000,
          settledAmount,
          period: period(index),
          dueDate: period(index),
        })),
        ...[60, 100, 0].map((settledAmount, index) => ({
          ...tenant,
          rowNumber: index + 2,
          apartmentCode: contract.apartmentCode,
          leaseRef: 'ZL0004',
          sourceBillId: 'bill-' + randomUUID(),
          direction: '应收',
          billType: '租金',
          sourceBillName: '房租',
          amount: 100,
          settledAmount,
          openingOffsetAmount: index === 0 ? 8 : 0,
          period: period(index),
          dueDate: period(index),
        })),
      ],
    });
    const imports = app.get(ImportsService);
    const batch = await imports.createBatch(file, '历史未清.xlsx', userId);
    expect(batch.errors).toEqual([]);
    await imports.confirm(batch.id, userId);
    const lease = await db.manager.findOneByOrFail(Lease, { ref: 'ZL0004' });
    const payables = () =>
      db.manager.find(Expense, {
        where: { masterLeaseId: lease.masterLeaseId },
        order: { periodStart: 'ASC' },
      });
    expect((await payables()).map((e) => e.totalAmount - e.paidAmount)).toEqual(
      [600, 1000],
    );
    const restored = await loadMigrationRows(db.manager);
    expect(
      restored.openingBills?.filter((row) => row.direction === '应付'),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          amount: 1000,
          settledAmount: 400,
          payableSource: 'CONTRACT',
        }),
        expect.objectContaining({
          amount: 1000,
          settledAmount: 0,
          payableSource: 'CONTRACT',
        }),
      ]),
    );
    for (let n = 0; n < 2; n++)
      await app
        .get(ExpenseEngineService)
        .billExpensesUpTo(lease.masterLeaseId, {
          horizon: day.add(3, 'month').toDate(),
        });
    expect(
      (await payables()).filter(
        (e) => String(e.periodStart).slice(0, 7) === period(0).slice(0, 7),
      ),
    ).toHaveLength(1);
    expect(await db.query('SELECT id FROM disbursements')).toHaveLength(0);
    const rents = () =>
      db.manager.find(Bill, {
        where: { leaseId: lease.id, name: '房租' },
        order: { billingCycleStart: 'ASC' },
      });
    const before = await rents();
    expect(before.map((b) => b.totalAmount! - b.paidAmount)).toEqual([
      40, 0, 100,
    ]);
    expect(before[0]).toMatchObject({
      openingPaidAmount: 52,
      settlementOffsetAmount: 8,
      status: 'PARTIAL',
    });
    for (let i = 0; i < 2; i++)
      await app
        .get(BillingEngineService)
        .billUpTo(lease.id, { horizon: day.add(3, 'month').toDate() });
    expect((await rents()).map((b) => b.totalAmount! - b.paidAmount)).toEqual([
      40, 0, 100, 100,
    ]);
    expect(await db.manager.countBy(Payment, { leaseId: lease.id })).toBe(0);
  } finally {
    await app.close();
  }
});
