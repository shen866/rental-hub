import {
  createTestApp,
  createUser,
  enterFixture,
  switchToNewApartment,
} from './helpers';
import { randomUUID } from 'node:crypto';
import { unzipSync } from 'fflate';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { LeaseLifecycleService } from '../src/modules/leases';
import { Room } from '../src/modules/apartments/entities/room.entity';
import {
  Deposit,
  DepositType,
} from '../src/modules/deposit-accounts/entities/deposit.entity';
import { BillingEngineService } from '../src/modules/bills';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { PaymentMethod } from '../src/shared/payment-method.enum';
import {
  ExpensePaymentsService,
  ManualExpenseType,
  ManualExpensesService,
} from '../src/modules/expenses';
import { Expense } from '../src/modules/expenses/entities/expense.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { LeaseCharge } from '../src/modules/bills/entities/lease-charge.entity';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { ImportsService } from '../src/modules/imports/services/imports.service';
import { MigrationImporter } from '../src/modules/imports/importers/migration-importer';
import { apartmentArchive } from '../src/modules/imports/exporters/apartment-archive';
import { loadMigrationRows } from '../src/modules/imports/exporters/system-data-export';
import { HistoryExcelParser } from '../src/modules/imports/parsers/history-excel.parser';

it('正式工作簿迁入空库后保留公寓应付、月费进度、换房与普通退租意向', async () => {
  const app = await createTestApp();
  try {
    const { userId, headers } = await createUser(app, 'owner');
    enterFixture(app, headers);
    await switchToNewApartment(app, headers, '往返测试', '测试地址');
    const db = app.get(DataSource);
    const parser = app.get(HistoryExcelParser);
    const day = startOfDay(businessDateStart());
    const today = day.format('YYYY-MM-DD'),
      tomorrow = day.add(1, 'day').format('YYYY-MM-DD');
    const start = day.subtract(1, 'year').format('YYYY-MM-DD'),
      end = day.add(2, 'year').format('YYYY-MM-DD');
    const building = {
      apartmentCode: 'GY-X',
      rowNumber: 2,
      apartmentName: '往返测试',
      landlordName: '房东',
      address: '测试地址',
      startDate: start,
      endDate: end,
      rentAmount: 3000,
    };
    const lease = {
      apartmentCode: 'GY-X',
      rentAmount: 600,
      waterUnitPrice: 4,
      powerUnitPrice: 1,
      waterBaseline: 0,
      powerBaseline: 0,
      startDate: today,
      endDate: end,
      tenantName: '租客',
    };
    const charge = {
      monthlyAmount: 50,
      startDate: tomorrow,
      stopDate: null,
      prepaidThrough: null,
      nextMonth: 0,
    };
    const tenantId = randomUUID();
    const room = (roomNo: string, status: string, handoverOn?: string) => ({
      apartmentCode: 'GY-X',
      roomNo,
      status,
      handoverOn,
      rowNumber: Number(roomNo),
    });
    const runner = db.createQueryRunner();
    let workbook: Buffer;
    await runner.connect();
    await runner.startTransaction();
    try {
      const m = runner.manager;
      const batchId = randomUUID();
      await m.query(
        'INSERT INTO import_batches (id,"fileName") VALUES ($1,$2)',
        [batchId, '来源资料'],
      );
      const source = await app.get(MigrationImporter).execute(
        m,
        {
          apartments: [building],
          rooms: [
            room('01', '待退房', tomorrow),
            room('02', '待入住', tomorrow),
            room('03', '待退房'),
            room('04', '待入住', tomorrow),
            room('05', '已租'),
            room('06', '空置'),
          ],
          leases: [
            {
              ...lease,
              sourceTenantId: tenantId,
              rowNumber: 2,
              roomNo: '01',
              startDate: start,
              handoverState: '换房待交接',
              settledStatus: 'TERMINATED_EARLY',
            },
            {
              ...lease,
              sourceTenantId: tenantId,
              rowNumber: 3,
              roomNo: '02',
              startDate: tomorrow,
              handoverState: '待入住',
              networkFee: 30,
              depositAmount: 100,
              depositPaidAmount: 75,
              serviceAgreements: JSON.stringify([
                { ...charge, name: '网费', monthlyAmount: 30 },
                {
                  ...charge,
                  name: '保洁费',
                  nextMonth: 1,
                  prepaidThrough: day
                    .add(1, 'day')
                    .add(1, 'month')
                    .subtract(1, 'day')
                    .format('YYYY-MM-DD'),
                },
                { ...charge, name: '已停服务', stopDate: today },
              ]),
            },
            {
              ...lease,
              rowNumber: 4,
              roomNo: '03',
              handoverState: '计划退租',
              checkoutPlan: JSON.stringify({ terminateDate: tomorrow }),
            },
            {
              ...lease,
              roomNo: '04',
              rowNumber: 5,
              handoverState: '待入住',
              startDate: tomorrow,
              depositAmount: 150,
              depositPaidAmount: 0,
            },
            {
              ...lease,
              rowNumber: 6,
              roomNo: '05',
              newLeaseRef: 'ZL0042',
              transferPlan: JSON.stringify({
                targetRoomNo: '06',
                handoverDate: tomorrow,
                planNote: '换至六号',
                initialWaterReading: 0,
                initialPowerReading: 7.5,
              }),
            },
          ],
        },
        batchId,
        '来源资料',
        userId,
      );
      const apartmentId = source.outcomes.apartments[0].apartmentId;
      const manual = await app.get(ManualExpensesService).createUnpaid(
        {
          apartmentId,
          expenseType: ManualExpenseType.MAINTENANCE,
          expenseCategory: '修门',
          amount: 500,
          occurredDate: today,
        },
        userId,
        m,
      );
      await app
        .get(ExpensePaymentsService)
        .recordExpensePayment(
          manual.id,
          userId,
          { amount: 500, method: PaymentMethod.CASH },
          m,
        );
      const signed = source.outcomes.leases.find((l) => l.rowNumber === 5)!;
      await app.get(BillingEngineService).billUpTo(signed.leaseId, {
        manager: m,
        horizon: day.add(1, 'day').toDate(),
      });
      const rows = await loadMigrationRows(m);
      expect(rows.openingBills?.filter((b) => b.direction === '应付')).toEqual([
        expect.objectContaining({
          sourceBillId: 'expense-' + manual.id,
          amount: 500,
          settledAmount: 500,
        }),
      ]);
      workbook = Buffer.from(
        Object.values(
          unzipSync(
            apartmentArchive(rows, (r) => parser.buildMigrationWorkbook(r)),
          ),
        )[0],
      );
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
    expect(await db.manager.count(Lease)).toBe(0);
    const imports = app.get(ImportsService);
    const batch = await imports.createBatch(workbook, '正式交接.xlsx', userId);
    expect(batch.errors).toEqual([]);
    await imports.confirm(batch.id, userId);
    const expense = await db.manager.findOneByOrFail(Expense, {
      expenseCategory: '修门',
    });
    expect(expense.masterLeaseId).toBeNull();
    expect(expense.openingSourceId).toMatch(/^expense-/);
    expect((await loadMigrationRows(db.manager)).openingBills).toContainEqual(
      expect.objectContaining({
        sourceBillId: expense.openingSourceId,
        payableSource: 'MANUAL',
      }),
    );
    expect(expense.totalAmount - expense.paidAmount).toBe(0);
    expect(await db.query('SELECT * FROM disbursements')).toHaveLength(0);
    const leases = await db.manager.find(Lease, {
      relations: { room: true },
      order: { ref: 'ASC' },
    });
    const [old, next, planned, signed] = leases;
    expect(old).toMatchObject({
      tenantId: next.tenantId,
      status: 'ACTIVE',
      legacyStage: 'TRANSFER_OUT_EARLY',
      room: { status: 'PENDING_MOVE_OUT', handoverOn: tomorrow },
    });
    expect(next.room).toMatchObject({
      status: 'PENDING_MOVE_IN',
      handoverOn: tomorrow,
    });
    expect(planned.checkoutPlan?.terminateDate).toBe(tomorrow);
    expect(await db.manager.countBy(LeaseCharge, { leaseId: next.id })).toBe(3);
    const lifecycle = app.get(LeaseLifecycleService);
    const horizon = day.add(1, 'day').toDate();
    for (let i = 0; i < 2; i++) {
      await lifecycle.completeDueHandovers(horizon);
      await app.get(BillingEngineService).billUpTo(next.id, { horizon });
    }
    const rooms = await db.manager.find(Room, { order: { roomNo: 'ASC' } });
    expect(rooms.map((r) => r.status)).toEqual([
      'VACANT',
      'OCCUPIED',
      'PENDING_MOVE_OUT',
      'OCCUPIED',
      'OCCUPIED',
      'VACANT',
    ]);
    const restored = await db.manager.findOneByOrFail(Lease, { ref: 'ZL0042' });
    expect(restored.plannedTransferRoomId).toBe(rooms[5].id);
    expect(restored.plannedTransferDate).toBe(tomorrow);
    expect(
      await db.query(
        'SELECT note,"initialWaterReading"::float8 AS water,"initialPowerReading"::float8 AS power FROM lease_transfer_plans WHERE "leaseId"=$1',
        [restored.id],
      ),
    ).toEqual([{ note: '换至六号', water: 0, power: 7.5 }]);
    await app.get(BillingEngineService).billUpTo(signed.id, { horizon });
    const linked = await db.manager.findOneByOrFail(Deposit, {
      leaseId: signed.id,
      type: DepositType.ROOM,
    });
    expect(await db.manager.findBy(Bill, { leaseId: signed.id })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: '房租', totalAmount: 600 }),
        expect.objectContaining({
          id: linked.billId,
          depositType: DepositType.ROOM,
          totalAmount: 150,
        }),
      ]),
    );
    expect(await db.manager.countBy(Bill, { leaseId: signed.id })).toBe(2);
    const bills = () => db.manager.findBy(Bill, { leaseId: next.id });
    const first = await bills();
    expect(
      first.filter((b) => b.name === '网费').map((b) => b.totalAmount),
    ).toEqual([30]);
    expect(
      first.some((b) => b.name === '保洁费' || b.name === '已停服务'),
    ).toBe(false);
    const deposit = await db.manager.findOneByOrFail(Deposit, {
      leaseId: next.id,
      type: DepositType.ROOM,
    });
    expect(deposit.paidAmount).toBe(75);
    expect(first.filter((b) => b.depositType === DepositType.ROOM)).toEqual([
      expect.objectContaining({ id: deposit.billId, totalAmount: 25 }),
    ]);
    const nextHorizon = startOfDay(horizon).add(1, 'month').toDate();
    for (let i = 0; i < 2; i++)
      await app
        .get(BillingEngineService)
        .billUpTo(next.id, { horizon: nextHorizon });
    const second = await bills();
    expect(second.filter((b) => b.name === '网费')).toHaveLength(2);
    expect(
      second.filter((b) => b.name === '保洁费').map((b) => b.totalAmount),
    ).toEqual([50]);
    expect(second.filter((b) => b.name === '已停服务')).toHaveLength(0);
    expect(
      second.filter((b) => b.depositType === DepositType.ROOM),
    ).toHaveLength(1);
    // 同一房间两次空置，第二段采用变更后的分摊；当前房态与历史结果独立。
    const month = day.subtract(1, 'month').startOf('month');
    const date = (n: number) => month.date(n).format('YYYY-MM-DD');
    await db.query('UPDATE rooms SET "createdAt"=$2 WHERE id=$1', [
      rooms[0].id,
      date(1),
    ]);
    for (const [n, status, share] of [
      [1, 'VACANT', 0.5],
      [11, 'OCCUPIED', 0.5],
      [15, 'VACANT', 0.25],
      [18, 'OCCUPIED', 0.25],
    ] as const)
      await db.query(
        'INSERT INTO room_operating_history ("roomId",since,status,"shareRatio") VALUES ($1,$2,$3,$4)',
        [rooms[0].id, date(n), status, share],
      );
    const report = await app
      .get(LedgerService)
      .roomPeriod(rooms[0].id, month.format('YYYY-MM'));
    expect(report.vacancyDays).toBe(13);
    expect(report.vacancyCost).toBeCloseTo(
      (3000 / month.daysInMonth()) * (10 * 0.5 + 3 * 0.25),
      2,
    );

    const readPeriod = () =>
      app.get(LedgerService).roomPeriod(rooms[0].id, month.format('YYYY-MM'));
    await db.query(
      'UPDATE room_operating_history SET "shareRatio"=NULL WHERE "roomId"=$1 AND since=$2',
      [rooms[0].id, date(1)],
    );
    expect(await readPeriod()).toMatchObject({
      vacancyDays: 13,
      vacancyCost: null,
    });
    await db.query(
      'UPDATE room_operating_history SET since=$3,"shareRatio"=0.5 WHERE "roomId"=$1 AND since=$2',
      [rooms[0].id, date(1), date(2)],
    );
    expect(await readPeriod()).toMatchObject({
      vacancyDays: null,
      vacancyCost: null,
    });
  } finally {
    await app.close();
  }
});
