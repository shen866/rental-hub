import { groupById } from '../../../common/utils/group-by-id';
import {
  billsForExport,
  serviceChargesForExport,
  rentMonthStart,
} from '../../bills';
import {
  tenantDepositsForExport,
  landlordDepositsForExport,
  summarizeKeys,
  depositAvailable,
} from '../../deposit-accounts';
import { expensesForExport } from '../../expenses';
import { activeContractsForExport } from '../../master-leases';
import {
  transferPlansForExport,
  occupiedLeasesForExport,
  keyRecordsForExport,
} from '../../leases';
import { roomsForExport, latestReadingsForExport } from '../../apartments';
import { exportedBillingMonth } from '../billing/billing-month';
import { KeyRecord } from '../../leases/entities/key-record.entity';
import {
  openingBillChoices,
  payableItemLabels,
  receivableCategoryLabels,
} from '../../../shared/opening-bill-categories';
import { rentCycleLabels } from '../billing/rent-cycle';
import { FEE_FIELDS } from '../billing/lease-fees';
import { LeaseCharge } from '../../bills/entities/lease-charge.entity';
import { LeaseFeeCategory } from '../../leases/entities/lease-fee.entity';
import { isNetworkFee } from '../../leases/entities/network-fee';
import { type EntityManager } from 'typeorm';
import { businessToday, dateKeyOf } from '../../../common/utils/date.util';
import { addMoney } from '../../../common/utils/money.util';
import { MeterType } from '../../apartments/entities/meter.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { MeterReading } from '../../apartments/entities/meter-reading.entity';
import {
  Expense,
  ExpenseSource,
  ExpenseBillKind,
  ExpenseStatus,
} from '../../expenses/entities/expense.entity';
import { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import {
  Lease,
  LegacyLeaseStage,
  LeaseStatus,
  TRANSFER_OUT_STAGES,
  CYCLE_MONTHS,
} from '../../leases/entities/lease.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { LandlordDeposit } from '../../deposit-accounts/entities/landlord-deposit.entity';
import { ROOM_IMPORT_STATUSES } from '../sheets/operation-import-columns';
import type { MigrationBatchRows } from '../types/migration-batch.type';

const roomLabels = new Map(
  [...ROOM_IMPORT_STATUSES].map(([label, status]) => [status, label]),
);
const apartmentCode = (contract: MasterLease) =>
  contract.apartment.code ?? contract.apartment.id;
const date = (value?: Date | null) => (value ? dateKeyOf(value) : undefined);

/** 查询接管日已生效、仍可迁入的合同及其关联台账，一次导出在同一数据库快照内读取。 */
export async function loadMigrationRows(
  manager: EntityManager,
  today = businessToday(),
): Promise<MigrationBatchRows> {
  const contracts = (await activeContractsForExport(manager)).filter(
    (c) =>
      c.apartment.currentMasterLeaseId === c.id &&
      dateKeyOf(c.startDate) <= today &&
      dateKeyOf(c.endDate) > today,
  );
  const ids = contracts.map((c) => c.id);
  const apartments = contracts.map((c) => c.apartmentId);
  const leases = await occupiedLeasesForExport(manager, ids);
  const leaseIds = leases.map((l) => l.id);
  // 费用和押金都是一对多，分开批量读取以免相乘。
  const byLease = groupById(
    await tenantDepositsForExport(manager, leaseIds),
    (deposit) => deposit.leaseId,
  );
  for (const lease of leases) lease.deposits = byLease.get(lease.id) ?? [];
  const charges = await serviceChargesForExport(manager, leaseIds);
  const keys = await keyRecordsForExport(manager, leaseIds);
  const rooms = await roomsForExport(manager, apartments);
  const deposits = await landlordDepositsForExport(manager, ids);
  const bills = await billsForExport(manager, leaseIds);
  const expenses = await expensesForExport(manager, ids, apartments);
  const readings = await latestReadingsForExport(manager, leaseIds, today);
  return migrationRows(
    contracts,
    rooms,
    leases,
    deposits,
    bills,
    expenses,
    readings,
    keys,
    charges,
    today,
    await transferPlansForExport(manager, leaseIds),
  );
}

/** 四张表共用接管范围、公寓编号和租约编号，缺失的表底保留空值供核对。 */
export function migrationRows(
  contracts: MasterLease[],
  rooms: Room[],
  leases: Lease[],
  deposits: LandlordDeposit[],
  bills: Bill[],
  expenses: Expense[],
  readings: MeterReading[],
  keys: KeyRecord[] = [],
  charges: LeaseCharge[] = [],
  today = businessToday(),
  transfers = new Map<string, string>(),
): MigrationBatchRows {
  const codes = new Map(
    contracts.map((c) => [c.apartmentId, apartmentCode(c)]),
  );
  const contractCodes = new Map(contracts.map((c) => [c.id, apartmentCode(c)]));
  const balances = new Map(
    deposits.map((d) => [d.masterLeaseId, depositAvailable(d)]),
  );
  const leaseCodes = new Map(
    leases.map((l) => [l.id, contractCodes.get(l.masterLeaseId)]),
  );
  const roomDepositBills = new Set(
    leases.flatMap((l) =>
      l.deposits
        .filter((d) => d.type === DepositType.ROOM && d.billId)
        .map((d) => d.billId),
    ),
  );
  const leaseById = new Map(leases.map((l) => [l.id, l]));
  const latest = new Map(
    readings.map((r) => [`${r.leaseId}:${r.meter.type}`, r.value]),
  );
  const baselines = (id: string) => ({
    waterBaseline: latest.get(`${id}:${MeterType.WATER}`),
    powerBaseline: latest.get(`${id}:${MeterType.POWER}`),
  });
  const unpaidRenters = new Map<string, string>();
  const unpaidContracts = new Map<string, string>();
  function recordUnsettled(
    map: Map<string, string>,
    id: string,
    period?: string,
  ) {
    if (period && period < (map.get(id) ?? '9999')) map.set(id, period);
  }
  for (const bill of bills) {
    if (bill.status !== BillStatus.PAID)
      recordUnsettled(
        unpaidRenters,
        bill.leaseId,
        date(bill.billingCycleStart ?? bill.dueDate),
      );
  }
  for (const expense of expenses) {
    if (expense.masterLeaseId && expense.status !== ExpenseStatus.PAID)
      recordUnsettled(
        unpaidContracts,
        expense.masterLeaseId,
        date(expense.periodStart),
      );
  }
  return {
    apartments: contracts.map((c, i) => ({
      rowNumber: i + 2,
      apartmentCode: apartmentCode(c),
      apartmentName: c.apartment.name,
      address: c.apartment.address,
      landlordName: c.landlord.name ?? undefined,
      landlordPhone: c.landlord.phone ?? undefined,
      startDate: date(c.startDate),
      endDate: date(c.endDate),
      takenOverOn: c.takenOverAt ? businessToday(c.takenOverAt) : undefined,
      settledThroughMonth: exportedBillingMonth(
        date(c.nextBillingDate ?? c.billingFromDate),
        date(c.rentStartDate ?? c.startDate),
        unpaidContracts.get(c.id),
      ),
      rentAmount: c.rentAmount,
      rentCycle: rentCycleLabels[c.rentCycle],
      paymentDay: c.paymentDay,
      rentStartDate: date(c.rentStartDate),
      escalations: c.escalations?.length
        ? JSON.stringify(c.escalations)
        : undefined,
      depositAmount: c.depositAmount,
      depositPaidAmount: balances.get(c.id) ?? 0,
    })),
    rooms: rooms.map((r, i) => ({
      rowNumber: i + 2,
      apartmentCode: codes.get(r.apartmentId),
      roomNo: r.roomNo,
      status: roomLabels.get(r.status),
      bedroomCount: r.bedroomCount,
      bathroomCount: r.bathroomCount,
      livingRoomCount: r.livingRoomCount,
      vacantSince: r.vacantSince ? businessToday(r.vacantSince) : undefined,
      handoverOn: r.handoverOn ?? undefined,
    })),
    leases: leases.map((l, i) => {
      const keySnapshot = summarizeKeys(
        keys.filter((k) => k.leaseId === l.id),
        l.deposits.filter((d) => d.type === DepositType.KEY),
        l.importHandover,
      );
      const standardFees = Object.fromEntries(
        FEE_FIELDS.map(([field, type]) => {
          const amounts = l.fees
            .filter((fee) => fee.type === type)
            .map((fee) => fee.amount);
          const monthlyField =
            field === 'managementFee'
              ? 'monthlyManagementFee'
              : 'monthlySanitationFee';
          return [
            monthlyField,
            amounts.length
              ? addMoney(...amounts) / CYCLE_MONTHS[l.rentCycle]
              : undefined,
          ];
        }),
      );
      const network = l.fees.find(
        (item) => item.type === LeaseFeeCategory.NETWORK,
      );
      const agreements = charges.filter((c) => c.leaseId === l.id);
      const service = agreements.find(
        (c) =>
          isNetworkFee(c.name) &&
          c.startDate <= today &&
          (!c.stopDate || c.stopDate >= today),
      );
      const billedThrough =
        service &&
        rentMonthStart(l.startDate, service.nextMonth)
          .subtract(1, 'day')
          .format('YYYY-MM-DD');
      const extra = l.fees
        .filter(
          (fee) =>
            !FEE_FIELDS.some(([, type]) => fee.type === type) &&
            fee.type !== LeaseFeeCategory.NETWORK,
        )
        .map(({ name, amount }) => ({
          name,
          amount: amount / CYCLE_MONTHS[l.rentCycle],
        }));
      return {
        rowNumber: i + 2,
        apartmentCode: contractCodes.get(l.masterLeaseId),
        roomNo: l.room.roomNo,
        sourceTenantId: l.tenantId,
        newLeaseRef: l.ref,
        settledStatus:
          l.legacyStage === LegacyLeaseStage.TRANSFER_OUT_EARLY
            ? 'TERMINATED_EARLY'
            : l.legacyStage === LegacyLeaseStage.TRANSFER_OUT
              ? LeaseStatus.TERMINATED
              : undefined,
        handoverState:
          l.room.status === RoomStatus.PENDING_MOVE_IN
            ? '待入住'
            : l.room.status === RoomStatus.PENDING_MOVE_OUT
              ? l.checkoutPlan
                ? '计划退租'
                : '换房待交接'
              : undefined,
        transferPlan: transfers.get(l.id),
        checkoutPlan: l.checkoutPlan
          ? JSON.stringify(l.checkoutPlan)
          : undefined,
        serviceAgreements: agreements.length
          ? JSON.stringify(
              agreements.map(
                ({
                  name,
                  monthlyAmount,
                  startDate,
                  stopDate,
                  prepaidThrough,
                  nextMonth,
                  note,
                }) => ({
                  name,
                  monthlyAmount,
                  startDate,
                  stopDate,
                  prepaidThrough,
                  nextMonth,
                  note,
                }),
              ),
            )
          : undefined,
        depositPaidAmount: addMoney(
          ...l.deposits
            .filter((d) => d.type === DepositType.ROOM)
            .map(depositAvailable),
        ),
        tenantName: l.tenant.name ?? undefined,
        tenantPhone: l.tenant.phone ?? undefined,

        startDate: date(l.startDate),
        endDate: date(
          l.legacyStage && TRANSFER_OUT_STAGES.includes(l.legacyStage)
            ? (l.signedEndDate ?? l.endDate)
            : l.endDate,
        ),
        settledThroughMonth: exportedBillingMonth(
          date(l.nextBillingDate) ?? l.importHandover?.rentFrom ?? undefined,
          date(l.startDate),
          unpaidRenters.get(l.id),
        ),
        rentAmount: l.rentAmount,
        rentCycle: rentCycleLabels[l.rentCycle],
        paymentDay: l.paymentDay,
        ...standardFees,
        monthlyNetworkFee:
          service?.monthlyAmount ??
          (network && network.amount / CYCLE_MONTHS[l.rentCycle]),
        networkStopDate: service?.stopDate ?? undefined,
        networkPrepaidThrough:
          service?.prepaidThrough &&
          billedThrough &&
          service.prepaidThrough > billedThrough
            ? service.prepaidThrough
            : billedThrough,
        monthlyFees: extra.length ? extra : undefined,
        autoRenew: l.autoRenew ? '是' : '否',
        depositAmount: l.depositAmount,
        keyDepositAmount: keySnapshot.outstandingDepositAmount,
        keyDepositPaidAmount: keySnapshot.balance,
        keyHolding: keySnapshot.holding ?? undefined,
        waterUnitPrice: l.waterUnitPrice,
        powerUnitPrice: l.powerUnitPrice,
        ...baselines(l.id),
      };
    }),
    openingBills: [
      ...bills
        .filter(
          (b): b is Bill & { confirmedAmount: number } =>
            b.confirmedAmount !== null &&
            b.confirmedAmount > 0 &&
            ((b.confirmedAmount === b.paidAmount &&
              b.status === BillStatus.PAID) ||
              (b.paidAmount >= 0 &&
                b.paidAmount < b.confirmedAmount &&
                (b.status === BillStatus.UNPAID ||
                  b.status === BillStatus.PARTIAL))),
        )
        .map((b) => ({
          sourceBillId: `bill-${b.id}`,
          direction: '应收',
          depositType: roomDepositBills.has(b.id)
            ? DepositType.ROOM
            : undefined,
          roomNo: leaseById.get(b.leaseId)?.room.roomNo,
          leaseRef: leaseById.get(b.leaseId)?.ref,
          sourceTenantId: leaseById.get(b.leaseId)?.tenantId,
          openingOffsetAmount: addMoney(
            b.settlementOffsetAmount ?? 0,
            ...(b.allocations ?? []).map((a) => a.discountAmount),
          ),
          apartmentCode: leaseCodes.get(b.leaseId),
          billType: receivableCategoryLabels[b.category],
          sourceBillName: b.name,
          period: date(b.billingCycleStart ?? b.dueDate),
          amount: b.confirmedAmount,
          settledAmount: b.paidAmount,
          dueDate: date(b.dueDate ?? b.billingCycleStart),
        })),
      ...expenses
        .filter(
          (e) =>
            e.totalAmount > 0 &&
            ((e.totalAmount === e.paidAmount &&
              e.status === ExpenseStatus.PAID) ||
              (e.status === ExpenseStatus.UNPAID &&
                e.source === ExpenseSource.CONTRACT &&
                e.masterLeaseId &&
                !e.adjustsExpenseId &&
                e.billKind === ExpenseBillKind.RENT &&
                e.paidAmount >= 0 &&
                e.paidAmount < e.totalAmount)),
        )
        .map((e) => ({
          sourceBillId: e.openingSourceId ?? `expense-${e.id}`,
          payableSource:
            e.status === ExpenseStatus.UNPAID
              ? ExpenseSource.CONTRACT
              : e.source === ExpenseSource.MANUAL && !e.masterLeaseId
                ? e.source
                : undefined,
          direction: '应付',
          apartmentCode: e.masterLeaseId
            ? contractCodes.get(e.masterLeaseId)
            : codes.get(e.apartmentId!),
          billType: exportedPayableCategory(e),
          sourceBillName:
            e.expenseCategory ??
            (e.items.map((item) => item.name).join('、') || undefined),
          period: date(e.periodStart),
          amount: e.totalAmount,
          settledAmount: e.paidAmount,
          dueDate: date(e.dueDate),
        })),
    ].map((row, i) => ({ ...row, rowNumber: i + 2 })),
  };
}

/** 以支出分类或实际账单条目导出，历史多分类合账保留明细名称。 */
function exportedPayableCategory(expense: Expense) {
  if (expense.expenseType === '卫生清洁') return '清洁保洁';
  if (
    expense.expenseType &&
    openingBillChoices.应付.includes(expense.expenseType)
  )
    return expense.expenseType;
  const categories = new Set(
    expense.items.map((item) => payableItemLabels[item.category]),
  );
  if (categories.size === 1) return [...categories][0];
  if (expense.billKind) return payableItemLabels[expense.billKind];
  return expense.source === ExpenseSource.DEPOSIT
    ? payableItemLabels.DEPOSIT
    : payableItemLabels.OTHER;
}
