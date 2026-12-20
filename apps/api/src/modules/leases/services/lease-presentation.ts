import { leaseFeesOn } from '../entities/dated-lease-fees';
import {
  businessDateStart,
  businessToday,
  dateKeyOf,
} from '../../../common/utils/date.util';
import { datedTermOn } from '../../../common/utils/dated-rates';
import {
  type Lease,
  canVoidContract,
  leaseRentOn,
  rentChangesForVersion,
} from '../entities/lease.entity';

export function presentLease<
  T extends Pick<
    Lease,
    | 'legacyStage'
    | 'openingUsageFrom'
    | 'occupiesRoom'
    | 'id'
    | 'rentAmount'
    | 'rentCycle'
    | 'depositAmount'
    | 'endDate'
    | 'paymentDay'
    | 'termsVersionId'
    | 'rentChanges'
    | 'nextBillingDate'
    | 'terminatedAt'
    | 'fees'
    | 'waterUnitPrice'
    | 'powerUnitPrice'
  >,
>(lease: T, asOf?: string) {
  const {
    legacyStage,
    openingUsageFrom: _openingUsageFrom,
    ...contract
  } = lease;
  const rentDate =
    asOf ??
    (lease.terminatedAt
      ? businessToday(lease.terminatedAt)
      : dateKeyOf(businessDateStart()));
  const changes = rentChangesForVersion(lease);
  const effectiveFees = changes.some(
    (change) => change.fees && change.effectiveDate <= rentDate,
  )
    ? leaseFeesOn(lease.fees ?? [], changes, rentDate)
    : undefined;
  const pendingEnd = changes.find(
    (change) =>
      change.effectiveDate > rentDate && change.previousEndDate !== undefined,
  );
  const shownEnd = pendingEnd
    ? pendingEnd.previousEndDate
      ? new Date(pendingEnd.previousEndDate)
      : null
    : lease.endDate;
  return {
    ...contract,
    endDate: shownEnd,
    effectiveFees,
    editableRentChangeIds: changes
      .filter(
        (change) =>
          change.effectiveDate > rentDate &&
          (!lease.nextBillingDate ||
            change.effectiveDate >= dateKeyOf(lease.nextBillingDate)),
      )
      .map((change) => change.id),
    rentAmount: leaseRentOn(lease, rentDate),
    rentCycle: datedTermOn(rentDate, 'rentCycle', lease.rentCycle, changes),
    depositAmount: datedTermOn(
      rentDate,
      'depositAmount',
      lease.depositAmount,
      changes,
    ),
    waterUnitPrice: datedTermOn(
      rentDate,
      'waterUnitPrice',
      lease.waterUnitPrice,
      changes,
    ),
    powerUnitPrice: datedTermOn(
      rentDate,
      'powerUnitPrice',
      lease.powerUnitPrice,
      changes,
    ),
    paymentDay: datedTermOn(
      rentDate,
      'paymentDay',
      lease.paymentDay,
      rentChangesForVersion(lease),
    ),
    canVoid: canVoidContract(legacyStage),
    canSettle: !!lease.occupiesRoom && !legacyStage,
  };
}
