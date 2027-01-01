import { randomUUID } from 'node:crypto';
import type { MasterLease } from '../../master-leases/entities/master-lease.entity';
import type { Lease } from '../../leases/entities/lease.entity';
import { BillStatus, type Bill } from '../../bills/entities/bill.entity';
import { HistoryExcelParser } from '../parsers/history-excel.parser';
import {
  exportedBillIds,
  validOpeningSettlement,
} from '../validators/exported-bills';
import { migrationReview } from '../workbook/migration-review';
import { migrationRows } from './system-data-export';

const start = new Date('2027-01-01');
const contract = {
  id: 'm',
  apartmentId: 'a',
  apartment: { id: 'a', name: '甲' },
  landlord: {},
} as MasterLease;
const lease = {
  id: 'l',
  masterLeaseId: 'm',
  ref: 'ZL0004',
  tenantId: randomUUID(),
  tenant: {},
  room: { roomNo: '201' },
  deposits: [],
  fees: [],
  startDate: start,
  nextBillingDate: new Date('2027-04-01'),
} as unknown as Lease;
function bill(month: number, paidAmount: number, status: BillStatus) {
  return {
    id: randomUUID(),
    leaseId: 'l',
    category: 'RENT',
    name: '房租',
    confirmedAmount: 100,
    totalAmount: 100,
    paidAmount,
    status,
    dueDate: new Date(Date.UTC(2027, month - 1, 1)),
  } as Bill;
}
function roundTrip() {
  const bills = [
    bill(1, 60, BillStatus.PARTIAL),
    bill(2, 100, BillStatus.PAID),
    bill(3, 0, BillStatus.UNPAID),
  ];
  bills[0].settlementOffsetAmount = 5;
  bills[0].allocations = [{ discountAmount: 3 }] as Bill['allocations'];
  const rows = migrationRows([contract], [], [lease], [], bills, [], []);
  const parser = new HistoryExcelParser();
  return parser.parseMigrationWorkbook(parser.buildMigrationWorkbook(rows));
}
it('混合账期保留部分收款和未收，确认金额不把减免、抵扣算成现金', () => {
  const rows = roundTrip();
  const ids = exportedBillIds(rows);
  expect(ids.size).toBe(3);
  expect(rows.openingBills?.map((b) => validOpeningSettlement(b, ids))).toEqual(
    [true, true, true],
  );
  expect(rows.openingBills?.map((b) => b.amount! - b.settledAmount!)).toEqual([
    40, 0, 100,
  ]);
  expect(rows.openingBills?.[0].openingOffsetAmount).toBe(8);
  expect(migrationReview(rows).received).toBe(152);
  expect(rows.leases[0].settledThroughMonth).toBe('尚未结清');
});
it('手填未清账单、来源错配、非法抵扣和超额核销不能绕过期初校验', () => {
  const rows = roundTrip();
  const first = rows.openingBills![0];
  for (const patch of [
    { sourceBillId: 'bill-1' },
    { leaseRef: 'ZL0006' },
    { sourceTenantId: randomUUID() },
    { direction: '应付' },
    { roomNo: '203' },
    { openingOffsetAmount: -1 },
    { openingOffsetAmount: 61 },
    { settledAmount: 101 },
    { settledAmount: 0.001 },
    { sourceTenantId: undefined, openingOffsetAmount: undefined },
  ]) {
    const row = { ...first, ...patch };
    expect(
      validOpeningSettlement(
        row,
        exportedBillIds({ ...rows, openingBills: [row] }),
      ),
    ).toBe(false);
  }
});
