import { FEE_FIELDS } from '../lease-fees';
import { In, type EntityManager } from 'typeorm';
import { businessToday, dateKeyOf } from '../../../common/utils/date.util';
import { addMoney, depositAvailable } from '../../../common/utils/money.util';
import { MeterType } from '../../apartments/entities/meter.entity';
import { Room } from '../../apartments/entities/room.entity';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { AmountConfirmation } from '../../bills/entities/receivable.types';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { Expense, ExpenseStatus } from '../../expenses/entities/expense.entity';
import { DepositType } from '../../leases/entities/deposit.entity';
import {
  Lease,
  EFFECTIVE_LEASE_STATUSES,
} from '../../leases/entities/lease.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';
import { LandlordDeposit } from '../../master-leases/entities/landlord-deposit.entity';
import { ROOM_IMPORT_STATUSES } from '../types/operation-import-row.type';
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
  const contracts = (
    await manager.find(MasterLease, {
      where: { status: MasterLeaseStatus.ACTIVE, isTerminating: false },
      relations: { apartment: true, landlord: true },
      order: { id: 'ASC' },
    })
  ).filter(
    (c) =>
      c.apartment.currentMasterLeaseId === c.id &&
      dateKeyOf(c.startDate) <= today &&
      dateKeyOf(c.endDate) > today,
  );
  const ids = contracts.map((c) => c.id);
  const apartments = contracts.map((c) => c.apartmentId);
  const leases = await manager.find(Lease, {
    where: { masterLeaseId: In(ids), status: In(EFFECTIVE_LEASE_STATUSES) },
    relations: { room: true, tenant: true, fees: true, deposits: true },
    order: { ref: 'ASC' },
  });
  const leaseIds = leases.map((l) => l.id);
  const rooms = await manager.find(Room, {
    where: { apartmentId: In(apartments) },
    order: { apartmentId: 'ASC', roomNo: 'ASC' },
  });
  const deposits = await manager.findBy(LandlordDeposit, {
    masterLeaseId: In(ids),
  });
  const bills = await manager.find(Bill, {
    where: {
      leaseId: In(leaseIds),
      confirmation: AmountConfirmation.CONFIRMED,
      status: In([BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING]),
    },
    order: { id: 'ASC' },
  });
  const expenses = await manager.find(Expense, {
    where: { masterLeaseId: In(ids), status: ExpenseStatus.UNPAID },
    relations: { items: true },
    order: { id: 'ASC' },
  });
  const readings = await manager
    .getRepository(MeterReading)
    .createQueryBuilder('r')
    .innerJoinAndSelect('r.meter', 'meter')
    .where(
      '(r."leaseId" IN (:...leaseIds) OR r."masterLeaseId" IN (:...ids))',
      {
        leaseIds: leaseIds.length ? leaseIds : [null],
        ids: ids.length ? ids : [null],
      },
    )
    .andWhere('r.month <= :today', { today })
    .distinctOn(['r.leaseId', 'r.masterLeaseId', 'meter.type'])
    .orderBy('r.leaseId')
    .addOrderBy('r.masterLeaseId')
    .addOrderBy('meter.type')
    .addOrderBy('r.month', 'DESC')
    .addOrderBy('r.id', 'DESC')
    .getMany();
  return migrationRows(
    contracts,
    rooms,
    leases,
    deposits,
    bills,
    expenses,
    readings,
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
): MigrationBatchRows {
  const codes = new Map(
    contracts.map((c) => [c.apartmentId, apartmentCode(c)]),
  );
  const contractCodes = new Map(contracts.map((c) => [c.id, apartmentCode(c)]));
  const balances = new Map(
    deposits.map((d) => [d.masterLeaseId, depositAvailable(d)]),
  );
  const refs = new Map(leases.map((l) => [l.id, l.ref]));
  const latest = new Map(
    readings.map((r) => [
      `${r.leaseId ?? r.masterLeaseId}:${r.meter.type}`,
      r.value,
    ]),
  );
  const baselines = (id: string) => ({
    waterBaseline: latest.get(`${id}:${MeterType.WATER}`),
    powerBaseline: latest.get(`${id}:${MeterType.POWER}`),
  });
  return {
    apartments: contracts.map((c, i) => ({
      rowNumber: i + 2,
      apartmentCode: apartmentCode(c),
      apartmentName: c.apartment.name,
      address: c.apartment.address,
      landlordName: c.landlord.name,
      landlordPhone: c.landlord.phone ?? undefined,
      startDate: date(c.startDate),
      endDate: date(c.endDate),
      nextBillingDate: date(c.nextBillingDate),
      rentAmount: c.rentAmount,
      rentCycle: c.rentCycle,
      paymentDay: c.paymentDay,
      rentStartDate: date(c.rentStartDate),
      escalations: c.escalations?.length
        ? JSON.stringify(c.escalations)
        : undefined,
      depositAmount: c.depositAmount,
      depositPaidAmount: balances.get(c.id) ?? 0,
      waterUnitPrice: c.waterUnitPrice,
      powerUnitPrice: c.powerUnitPrice,
      ...baselines(c.id),
    })),
    rooms: rooms.map((r, i) => ({
      rowNumber: i + 2,
      apartmentCode: codes.get(r.apartmentId),
      roomNo: r.roomNo,
      status: roomLabels.get(r.status),
      bedroomCount: r.bedroomCount,
      bathroomCount: r.bathroomCount,
      livingRoomCount: r.livingRoomCount,
      vacantSince: date(r.vacantSince),
    })),
    leases: leases.map((l, i) => {
      const balance = (type: DepositType) =>
        addMoney(
          ...l.deposits.filter((d) => d.type === type).map(depositAvailable),
        );
      const standardFees = Object.fromEntries(
        FEE_FIELDS.map(([field, type, name]) => {
          const amounts = l.fees
            .filter((fee) => fee.type === type || fee.name === name)
            .map((fee) => fee.amount);
          return [field, amounts.length ? addMoney(...amounts) : undefined];
        }),
      );
      const extra = l.fees
        .filter(
          (fee) =>
            !FEE_FIELDS.some(
              ([, type, name]) => fee.type === type || fee.name === name,
            ),
        )
        .map(({ name, amount, type }) => ({ name, amount, type }));
      return {
        rowNumber: i + 2,
        newLeaseRef: l.ref,
        apartmentCode: contractCodes.get(l.masterLeaseId),
        roomNo: l.room.roomNo,
        tenantName: l.tenant.name,
        tenantPhone: l.tenant.phone ?? undefined,
        emergencyContact: l.tenant.emergencyContact ?? undefined,
        startDate: date(l.startDate),
        endDate: date(l.endDate),
        nextBillingDate:
          date(l.nextBillingDate) ?? l.importHandover?.rentFrom ?? undefined,
        rentAmount: l.rentAmount,
        rentCycle: l.rentCycle,
        paymentDay: l.paymentDay,
        ...standardFees,
        additionalFees: extra.length ? JSON.stringify(extra) : undefined,
        autoRenew: l.autoRenew ? '是' : '否',
        depositAmount: l.depositAmount,
        keyDepositAmount: l.keyDepositAmount,
        depositPaidAmount: balance(DepositType.ROOM),
        keyDepositPaidAmount: balance(DepositType.KEY),
        waterUnitPrice: l.waterUnitPrice,
        powerUnitPrice: l.powerUnitPrice,
        ...baselines(l.id),
        note: l.note ?? undefined,
      };
    }),
    openingBills: [
      ...bills
        .filter((b) => b.confirmedAmount > b.paidAmount && b.paidAmount >= 0)
        .map((b) => ({
          sourceBillId: `bill-${b.id}`,
          direction: '应收',
          leaseRef: refs.get(b.leaseId),
          billType: b.name,
          period: date(b.dueDate ?? b.billingCycleStart),
          amount: b.confirmedAmount,
          settledAmount: b.paidAmount,
          dueDate: date(b.dueDate ?? b.billingCycleStart),
        })),
      ...expenses
        .filter((e) => e.totalAmount > e.paidAmount && e.paidAmount >= 0)
        .map((e) => ({
          sourceBillId: `expense-${e.id}`,
          direction: '应付',
          apartmentCode: contractCodes.get(e.masterLeaseId!),
          billType:
            e.expenseType ??
            (e.items.map((item) => item.name).join('、') || '应付费用'),
          period: date(e.periodStart),
          amount: e.totalAmount,
          settledAmount: e.paidAmount,
          dueDate: date(e.dueDate),
        })),
    ].map((row, i) => ({ ...row, rowNumber: i + 2 })),
  };
}
