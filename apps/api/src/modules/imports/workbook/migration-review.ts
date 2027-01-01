import {
  exportedBillIds,
  validOpeningSettlement,
} from '../validators/exported-bills';
import { businessToday } from '../../../common/utils/date.util';
import { firstImportedCycle } from '../billing/billing-month';
import type { MigrationReviewDto } from '../dto/migration-batch-detail.dto';
import type { MigrationBatchRows } from '../types/migration-batch.type';
import type { ImportBatchRow } from '../types/history-row.type';
import { normalizeHistoryDate } from '../validators/history-row.validator';

/** 汇总接续账期及历史实收实付金额，房间按房号去重。 */
export function migrationReview(
  rows: MigrationBatchRows,
  today = businessToday(),
): MigrationReviewDto {
  const tenantRooms = new Set(
    rows.leases.map((row) => row.roomNo).filter(Boolean),
  );
  const rooms = new Set([
    ...tenantRooms,
    ...(rows.rooms ?? []).map((row) => row.roomNo).filter(Boolean),
  ]);
  const vacantRooms = new Set(
    (rows.rooms ?? [])
      .filter(
        (row) =>
          row.roomNo &&
          !tenantRooms.has(row.roomNo) &&
          (!row.status || row.status === '空置'),
      )
      .map((row) => row.roomNo),
  );
  const byRoom = new Map<string | undefined, number>();
  const exportedIds = exportedBillIds(rows);
  let received = 0;
  let paid = 0;
  for (const bill of rows.openingBills ?? []) {
    if (
      bill.settledAmount == null ||
      !validOpeningSettlement(bill, exportedIds)
    )
      continue;
    const cents = Math.round(
      (bill.settledAmount - (bill.openingOffsetAmount ?? 0)) * 100,
    );
    if (bill.direction === '应收') {
      received += cents;
      byRoom.set(bill.roomNo, (byRoom.get(bill.roomNo) ?? 0) + cents);
    } else if (bill.direction === '应付') paid += cents;
  }
  function reviewContract(
    row: ImportBatchRow,
    start: string | undefined,
    cents: number,
  ) {
    const date = start && normalizeHistoryDate(start);
    return {
      rowNumber: row.rowNumber,
      nextCycle: date ? firstImportedCycle(row, date, today) : undefined,
      settledAmount: cents / 100,
    };
  }
  const master = rows.apartments[0];
  return {
    roomCount: rooms.size,
    vacantRooms: vacantRooms.size,
    leaseCount: rows.leases.length,
    received: received / 100,
    paid: paid / 100,
    tenantDeposits:
      rows.leases.reduce(
        (sum, row) =>
          sum +
          Math.round((row.depositPaidAmount ?? row.depositAmount ?? 0) * 100) +
          Math.round(
            (row.keyDepositPaidAmount ?? row.keyDepositAmount ?? 0) * 100,
          ),
        0,
      ) / 100,
    landlordDeposit: master?.depositPaidAmount ?? master?.depositAmount ?? 0,
    apartments: rows.apartments.map((row) =>
      reviewContract(row, row.rentStartDate ?? row.startDate, paid),
    ),
    leases: rows.leases.map((row) =>
      reviewContract(row, row.startDate, byRoom.get(row.roomNo) ?? 0),
    ),
  };
}
