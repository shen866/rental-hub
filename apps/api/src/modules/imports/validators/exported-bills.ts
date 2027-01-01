import { roundMoney } from '../../../common/utils/money.util';
import type { MigrationBatchRows } from '../types/migration-batch.type';
import type { OpeningBillImportRow } from '../types/operation-import-row.type';

const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

/** 未清租金须关联同一工作簿内的拿房合同或在住租约。 */
export function exportedBillIds(rows: MigrationBatchRows) {
  const leases = new Map(rows.leases.map((row) => [row.newLeaseRef, row]));
  const ids = new Set<string>();
  for (const bill of rows.openingBills ?? []) {
    if (
      bill.direction === '应付' &&
      bill.payableSource === 'CONTRACT' &&
      bill.billType === '租赁费用' &&
      bill.sourceBillId?.startsWith('expense-') &&
      uuid.test(bill.sourceBillId.slice(8)) &&
      rows.apartments.length === 1 &&
      bill.apartmentCode &&
      bill.apartmentCode === rows.apartments[0].apartmentCode &&
      !bill.sourceTenantId &&
      !bill.leaseRef &&
      !bill.roomNo &&
      bill.openingOffsetAmount == null
    ) {
      ids.add(bill.sourceBillId);
      continue;
    }
    const lease = leases.get(bill.leaseRef);
    if (
      bill.direction === '应收' &&
      bill.sourceBillId?.startsWith('bill-') &&
      uuid.test(bill.sourceBillId.slice(5)) &&
      bill.sourceTenantId &&
      uuid.test(bill.sourceTenantId) &&
      bill.leaseRef &&
      lease &&
      !lease.leaseRef &&
      lease.sourceTenantId === bill.sourceTenantId &&
      lease.roomNo &&
      lease.roomNo === bill.roomNo &&
      bill.sourceBillName &&
      bill.openingOffsetAmount != null
    )
      ids.add(bill.sourceBillId);
  }
  return ids;
}

export function validOpeningSettlement(
  row: OpeningBillImportRow,
  ids: ReadonlySet<string>,
) {
  const { amount, settledAmount, openingOffsetAmount: offset } = row;
  if (
    amount == null ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    settledAmount == null ||
    !Number.isFinite(settledAmount)
  )
    return false;
  if (row.direction === '应付' && row.payableSource === 'CONTRACT')
    return (
      !!row.sourceBillId &&
      ids.has(row.sourceBillId) &&
      settledAmount >= 0 &&
      settledAmount <= amount &&
      [amount, settledAmount].every((n) => roundMoney(n) === n)
    );
  if (!row.sourceTenantId && offset == null) return settledAmount === amount;
  return (
    row.direction === '应收' &&
    !!row.sourceBillId &&
    ids.has(row.sourceBillId) &&
    offset != null &&
    Number.isFinite(offset) &&
    offset >= 0 &&
    offset <= settledAmount &&
    settledAmount <= amount &&
    [amount, settledAmount, offset].every((n) => roundMoney(n) === n)
  );
}
