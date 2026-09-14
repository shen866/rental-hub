import { ImportLink } from '../entities/import-link.entity';
import { ImportSource } from '../entities/import-source.entity';
import { ImportHandoverService } from '../import-handover.service';
import type { ImportHandoverDto } from '../dto/import-handover.dto';
import { isUUID } from 'class-validator';
import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, Not } from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import {
  Meter,
  MeterScope,
  MeterType,
} from '../../apartments/entities/meter.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { LeaseFee, FeeType } from '../../leases/entities/lease-fee.entity';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../../leases/entities/deposit.entity';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../../leases/entities/deposit-transaction.entity';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { BillItem, BillCategory } from '../../bills/entities/bill-item.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { saveMeterReading } from '../../bills';
import { ImportRecord } from '../entities/import-record.entity';
import type {
  HistoryLeaseRow,
  HistoryBillRow,
  HistoryReadingRow,
  HistoryImportData,
  ImportOptions,
  HistoryValidationError,
} from '../types/history-row.type';
import { dateKeyOf } from '../validators/history-row.validator';
import { emptyStats, historyFingerprint } from './import-context.model';
export { emptyStats } from './import-context.model';

const date = (value: string) => new Date(`${value}T00:00:00Z`);
const cents = (value: number) => Math.round(value * 100) / 100;
const depositStatus = (
  amount: number,
  paid: number,
  refunded: number,
  deducted: number,
) => {
  const disposed = cents(refunded + deducted);
  if (paid === 0) return DepositStatus.UNPAID;
  if (disposed >= paid && deducted > 0) return DepositStatus.DEDUCTED;
  if (disposed >= paid) return DepositStatus.REFUNDED;
  if (paid < amount) return DepositStatus.PARTIAL;
  return DepositStatus.PAID;
};
const cycles = {
  月付: RentCycle.MONTHLY,
  季付: RentCycle.QUARTERLY,
  年付: RentCycle.YEARLY,
};
type Context = {
  manager: EntityManager;
  options: ImportOptions;
  batchId: string;
  operatorId: string;
  stats: Record<string, number>;
  warnings: HistoryValidationError[];
};

@Injectable()
export class HistoryImporter {
  constructor(private readonly handoverService: ImportHandoverService) {}
  /** 同一事务内按依赖导入；不发布签约、出账、收款或续租事件。 */
  async execute(
    manager: EntityManager,
    data: HistoryImportData,
    options: ImportOptions,
    batchId: string,
    operatorId: string,
  ) {
    const context: Context = {
      manager,
      options,
      batchId,
      operatorId,
      stats: emptyStats(),
      warnings: [],
    };
    for (const row of data.leases)
      await this.withRow('租约台账', row.rowNumber, () =>
        this.importLease(context, row),
      );
    for (const row of data.bills)
      await this.withRow('历史账单', row.rowNumber, () =>
        this.importBill(context, row),
      );
    for (const row of [...data.readings].sort((a, b) =>
      a.readingDate!.localeCompare(b.readingDate!),
    ))
      await this.withRow('抄表记录', row.rowNumber, () =>
        this.importReading(context, row),
      );
    for (const row of data.leases) {
      if (
        row.occupancy === '在住' &&
        (row.rentFrom || row.waterBillingMode || row.powerBillingMode)
      ) {
        await this.withRow('租约台账', row.rowNumber, () =>
          this.applyHandover(context, row),
        );
      }
    }
    return { stats: context.stats, warnings: context.warnings };
  }

  /** 完整模板直接携带接续信息，仍经过与页面相同的校验，且不会自动发布。 */
  private async applyHandover(context: Context, row: HistoryLeaseRow) {
    const apartment = await this.apartment(context, row.apartmentName!);
    const lease = await this.lease(context, apartment.id, row.leaseRef!);
    const state = lease.importHandover!;
    if (state.managementStatus === 'MANAGED') return;
    const values: ImportHandoverDto = {
      confirmed: true,
      rentFrom: state.rentFrom ? undefined : row.rentFrom,
    };
    const modes = {
      按表计费: 'METERED',
      固定费用: 'FIXED',
      包含在租金内: 'INCLUDED',
    } as const;
    for (const [prefix, type] of [
      ['water', MeterType.WATER],
      ['power', MeterType.POWER],
    ] as const) {
      if (state[`${prefix}BillingMode`] || !row[`${prefix}BillingMode`])
        continue;
      const mode = modes[row[`${prefix}BillingMode`] as keyof typeof modes];
      values[`${prefix}BillingMode`] = mode;
      if (mode === 'FIXED')
        values[`${prefix}FixedAmount`] = row[`${prefix}FixedAmount`];
      if (mode === 'METERED') {
        const readings = await context.manager
          .getRepository(MeterReading)
          .find({
            where: {
              leaseId: lease.id,
              readingDate: date(row[`${prefix}BaselineDate`]!),
              meter: { type },
            },
          });
        if (readings.length !== 1)
          throw new BadRequestException(
            '已结算基准日期必须对应本租约唯一的水/电表读数，请补齐抄表记录或在页面逐表核实',
          );
        values[`${prefix}ReadingId`] = readings[0].id;
      }
    }
    await this.handoverService.confirm(
      lease.id,
      values,
      context.operatorId,
      false,
      context.manager,
    );
  }

  private async withRow(
    sheet: string,
    row: number,
    action: () => Promise<void>,
  ) {
    try {
      await action();
    } catch (error) {
      if (error instanceof BadRequestException)
        throw new BadRequestException({
          row: `${sheet} 第${row}行`,
          message: error.message,
        });
      throw error;
    }
  }

  /** 公寓必须唯一匹配；历史归档不要求当前经营状态。 */
  private async apartment(context: Context, name: string) {
    const matches = await context.manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.name) = LOWER(:name)', { name })
      .getMany();
    if (matches.length !== 1)
      throw new BadRequestException(
        `公寓「${name}」不存在或名称不唯一，请先处理公寓资料`,
      );
    return matches[0];
  }

  /** 来源编号一致时只允许复用相同事实，不覆盖已有记录。 */
  private async existing(
    context: Context,
    apartmentId: string,
    kind: string,
    externalRef: string,
    row: object,
  ) {
    const record = await context.manager.getRepository(ImportRecord).findOneBy({
      sourceName: context.options.sourceName,
      apartmentId,
      kind,
      externalRef,
      active: true,
    });
    if (record && record.fingerprint !== historyFingerprint(row))
      throw new BadRequestException(
        `编号「${externalRef}」已有不同内容，请核对原批次，不能覆盖`,
      );
    if (record) {
      context.stats.skipped++;
      await this.linkRecord(context, record);
    }
    return record;
  }

  private async remember(
    context: Context,
    apartmentId: string,
    kind: string,
    externalRef: string,
    entityId: string,
    row: object,
  ) {
    const sources = context.manager.getRepository(ImportSource);
    await sources.upsert({ name: context.options.sourceName }, ['name']);
    const source = await sources.findOneByOrFail({
      name: context.options.sourceName,
    });
    const record = await context.manager.getRepository(ImportRecord).save({
      sourceId: source.id,
      sourceName: context.options.sourceName,
      apartmentId,
      kind,
      externalRef,
      entityId,
      fingerprint: historyFingerprint(row),
      batchId: context.batchId,
    });
    await this.linkRecord(context, record);
  }

  /** 记录批次真实引用的租约；租客记录不反推房间或租约归属。 */
  private async linkRecord(context: Context, record: ImportRecord) {
    let leaseId: string | null =
      record.kind === 'lease' ? record.entityId : null;
    if (record.kind === 'bill')
      leaseId =
        (
          await context.manager
            .getRepository(Bill)
            .findOneBy({ id: record.entityId })
        )?.leaseId ?? null;
    if (record.kind === 'reading')
      leaseId =
        (
          await context.manager
            .getRepository(MeterReading)
            .findOneBy({ id: record.entityId })
        )?.leaseId ?? null;
    await context.manager
      .getRepository(ImportLink)
      .upsert({ batchId: context.batchId, recordId: record.id, leaseId }, [
        'batchId',
        'recordId',
      ]);
  }

  /** 房间集中在预览统计中展示；仅用户确认后提交创建。 */
  private async room(
    context: Context,
    apartmentId: string,
    roomNo: string,
    create = false,
  ) {
    const repo = context.manager.getRepository(Room);
    let room = await repo.findOneBy({ apartmentId, roomNo });
    if (!room && create) {
      room = await repo.save(
        repo.create({
          apartmentId,
          roomNo,
          layout: '待补录',
          status: RoomStatus.VACANT,
          importBatchId: context.batchId,
          managedAt: null,
        }),
      );
      context.stats.rooms++;
    }
    if (!room)
      throw new BadRequestException(
        `房间「${roomNo}」不存在，请先补入租约或创建房间`,
      );
    await repo.findOne({
      where: { id: room.id },
      lock: { mode: 'pessimistic_write' },
    });
    return room;
  }

  /** 有稳定租客编号才复用；姓名或手机号相同仅提示，不冒险合并。 */
  private async tenant(
    context: Context,
    apartmentId: string,
    row: HistoryLeaseRow,
  ) {
    const ref = row.tenantRef ?? `lease:${row.leaseRef}`;
    const identity = {
      name: row.tenantName ?? '',
      phone: row.tenantPhone ?? '',
    };
    const existing = await this.existing(
      context,
      apartmentId,
      'tenant',
      ref,
      identity,
    );
    if (existing)
      return context.manager
        .getRepository(Tenant)
        .findOneByOrFail({ id: existing.entityId });
    const tenant = await context.manager.getRepository(Tenant).save({
      name: row.tenantName || `待补录-${row.leaseRef}`,
      phone: row.tenantPhone || '',
      isPlaceholder: !row.tenantName || !row.tenantPhone,
      importBatchId: context.batchId,
      managedAt: null,
    });
    if (tenant.isPlaceholder)
      context.warnings.push({
        row: `租约台账 第${row.rowNumber}行`,
        message: '已建立独立待补录租客，请后续完善身份信息',
      });
    await this.remember(
      context,
      apartmentId,
      'tenant',
      ref,
      tenant.id,
      identity,
    );
    context.stats.tenants++;
    return tenant;
  }

  /** 核对实际占用区间；不推断结束日，不覆盖线上在住房间。 */
  private async assertLeaseInterval(
    context: Context,
    room: Room,
    row: HistoryLeaseRow,
  ) {
    const leases = await context.manager
      .getRepository(Lease)
      .find({ where: { roomId: room.id } });
    const start = row.startDate!;
    const end = row.terminatedDate ?? '9999-12-31';
    for (const lease of leases) {
      const previousEnd = lease.terminatedAt
        ? dateKeyOf(lease.terminatedAt)
        : lease.status === LeaseStatus.RENEWED && lease.endDate
          ? dateKeyOf(lease.endDate)
          : '9999-12-31';
      if (start <= previousEnd && end >= dateKeyOf(lease.startDate))
        throw new BadRequestException(
          `房间 ${room.roomNo} 实际占用区间与已有租约冲突（同日交接请先在租约管理处理），原合同未被裁剪`,
        );
    }
    if (row.occupancy === '在住' && room.status !== RoomStatus.VACANT)
      throw new BadRequestException(
        `房间 ${room.roomNo} 当前不是空置，不能导入在住租约`,
      );
  }

  /** 导入事实后全部保持待接管；运行时数值占位由 known 标记隔离，不参与计费。 */
  private async importLease(context: Context, row: HistoryLeaseRow) {
    const apartment = await this.apartment(context, row.apartmentName!);
    if (await this.existing(context, apartment.id, 'lease', row.leaseRef!, row))
      return;
    const room = await this.room(context, apartment.id, row.roomNo!, true);
    await this.assertLeaseInterval(context, room, row);
    if (
      row.startDate! >= context.options.takeoverDate ||
      (row.terminatedDate && row.terminatedDate >= context.options.takeoverDate)
    )
      throw new BadRequestException(
        '历史起租和退租日期须早于接管日；接管后的事件请在日常业务中登记',
      );
    const tenant = await this.tenant(context, apartment.id, row);
    const lease = await context.manager.getRepository(Lease).save({
      roomId: room.id,
      tenantId: tenant.id,
      startDate: date(row.startDate!),
      endDate: row.endDate ? date(row.endDate) : null,
      terminatedAt: row.terminatedDate ? date(row.terminatedDate) : null,
      rentAmount: row.rentAmount ?? 0,
      rentCycle:
        cycles[row.rentCycle as keyof typeof cycles] ?? RentCycle.MONTHLY,
      depositAmount: row.depositAmount ?? 0,
      keyDepositAmount: row.keyDepositAmount ?? 0,
      waterUnitPrice: row.waterUnitPrice ?? 0,
      powerUnitPrice: row.powerUnitPrice ?? 0,
      // 与日常签约一致：到期自动续租默认开启（F-21），接管方可逐份关闭
      autoRenew: true,
      status:
        row.occupancy === '已退租' ? LeaseStatus.TERMINATED : LeaseStatus.DRAFT,
      note: row.note ?? null,
      importHandover: {
        sourceName: context.options.sourceName,
        leaseRef: row.leaseRef!,
        batchId: context.batchId,
        takeoverDate: context.options.takeoverDate,
        termType: row.termType!,
        occupancy: row.occupancy!,
        rentKnown: row.rentAmount !== undefined,
        cycleKnown: !!row.rentCycle,
        waterPriceKnown: row.waterUnitPrice !== undefined,
        powerPriceKnown: row.powerUnitPrice !== undefined,
        depositKnown: row.depositPaid !== undefined,
        keyDepositKnown: row.keyDepositPaid !== undefined,
        rentFrom: null,
        waterReadingId: null,
        powerReadingId: null,
        waterBillingMode: null,
        powerBillingMode: null,
        managementStatus: 'STAGED',
        managedAt: null,
      },
    });
    for (const [type, name, amount] of [
      [FeeType.MANAGEMENT, '管理费', row.managementFee],
      [FeeType.NETWORK, '网费', row.networkFee],
      [FeeType.SANITATION, '卫生费', row.sanitationFee],
    ] as const)
      if (amount !== undefined)
        await context.manager
          .getRepository(LeaseFee)
          .save({ leaseId: lease.id, type, name, amount });
    await this.importDeposit(context, lease, row, 'deposit', DepositType.ROOM);
    await this.importDeposit(
      context,
      lease,
      row,
      'keyDeposit',
      DepositType.KEY,
    );
    if (row.occupancy === '在住') {
      context.stats.awaitingHandover++;
    }
    await this.remember(
      context,
      apartment.id,
      'lease',
      row.leaseRef!,
      lease.id,
      row,
    );
    context.stats.leases++;
  }

  /** 押金期初事实保留收、退、抵扣，方式为空表示非当日现金流水。 */
  private async importDeposit(
    context: Context,
    lease: Lease,
    row: HistoryLeaseRow,
    prefix: 'deposit' | 'keyDeposit',
    type: DepositType,
  ) {
    const paid = row[`${prefix}Paid`];
    if (paid === undefined) return;
    const amount = row[`${prefix}Amount`] ?? 0;
    const refunded = row[`${prefix}Refunded`] ?? 0;
    const deducted = row[`${prefix}Deducted`] ?? 0;
    const status = depositStatus(amount, paid, refunded, deducted);
    const deposit = await context.manager.getRepository(Deposit).save({
      leaseId: lease.id,
      type,
      amount,
      paidAmount: paid,
      refundedAmount: refunded,
      deductedAmount: deducted,
      status,
      note: `历史期初余额，截至 ${context.options.takeoverDate} 前一日`,
    });
    for (const [transactionType, value] of [
      [DepositTransactionType.CHARGE, paid],
      [DepositTransactionType.REFUND, refunded],
      [DepositTransactionType.DEDUCT, deducted],
    ] as const)
      if (value)
        await context.manager.getRepository(DepositTransaction).save({
          depositId: deposit.id,
          type: transactionType,
          amount: value,
          method: null,
          operatorId: context.operatorId,
          note: '历史期初事实（非当日现金流水）',
        });
    context.stats.deposits++;
    context.stats.depositBalance = cents(
      context.stats.depositBalance + paid - refunded - deducted,
    );
  }

  /** 编号可引用此前已导入租约，也可填写本系统租约 ID。 */
  private async lease(context: Context, apartmentId: string, ref: string) {
    const record = await context.manager.getRepository(ImportRecord).findOneBy({
      sourceName: context.options.sourceName,
      active: true,
      apartmentId,
      kind: 'lease',
      externalRef: ref,
    });
    if (!record && !isUUID(ref))
      throw new BadRequestException(
        `租约编号「${ref}」未匹配，请先导入租约或填写本系统租约 ID`,
      );
    const lease = await context.manager.getRepository(Lease).findOne({
      where: { id: record?.entityId ?? ref, room: { apartmentId } },
      relations: { room: true },
    });
    if (!lease)
      throw new BadRequestException(
        `租约编号「${ref}」未匹配，请先导入租约或填写本系统租约 ID`,
      );
    if (
      lease.importHandover &&
      lease.importHandover.takeoverDate !== context.options.takeoverDate
    )
      throw new BadRequestException('补录必须沿用原租约接管日期');
    return lease;
  }

  /** 按原账建单；期初已收不生成 Payment，历史金额不依赖读数。 */
  private async importBill(context: Context, row: HistoryBillRow) {
    const apartment = await this.apartment(context, row.apartmentName!);
    if (await this.existing(context, apartment.id, 'bill', row.billRef!, row))
      return;
    const lease = await this.lease(context, apartment.id, row.leaseRef!);
    await context.manager.getRepository(Lease).findOne({
      where: { id: lease.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (row.billingDate! >= context.options.takeoverDate)
      throw new BadRequestException(
        '历史账单出账日期须早于接管日；接管后账单请通过日常出账登记',
      );
    const items = this.billItems(row);
    const existingItems = await context.manager.getRepository(BillItem).find({
      where: { bill: { leaseId: lease.id, status: Not(BillStatus.VOID) } },
    });
    for (const item of items.filter((item) => item.amount >= 0)) {
      if (
        existingItems.some(
          (existing) =>
            existing.name === item.name &&
            dateKeyOf(existing.periodStart) <= row.periodEnd! &&
            dateKeyOf(existing.periodEnd) >= row.periodStart!,
        )
      )
        throw new BadRequestException(
          `同租约「${item.name}」费用期间与已有账单重叠，请对账后再导入`,
        );
    }
    const handover = lease.importHandover;
    if (
      handover?.rentFrom &&
      (row.rentAmount !== undefined || row.feeAmount !== undefined) &&
      row.periodEnd! >= handover.rentFrom
    )
      throw new BadRequestException(
        '历史租金或固定费进入已接管期间，请先核对收费范围',
      );
    const total = cents(row.totalAmount! - (row.reductionAmount ?? 0));
    const bill = await context.manager.getRepository(Bill).save({
      leaseId: lease.id,
      billingDate: date(row.billingDate!),
      dueDate: row.dueDate ? date(row.dueDate) : null,
      totalAmount: total,
      confirmedAmount: total,
      paidAmount: row.paidAmount ?? 0,
      openingPaidAmount: row.paidAmount ?? 0,
      openingReductionAmount: row.reductionAmount ?? 0,
      source: BillSource.HISTORY,
      status:
        row.paidAmount === undefined
          ? BillStatus.UNVERIFIED
          : row.paidAmount >= total
            ? BillStatus.PAID
            : BillStatus.UNPAID,
      importBatchId: context.batchId,
      historicalRef: row.billRef,
      note: row.note ?? null,
    });
    await context.manager.getRepository(BillItem).save(
      items.map((item) => ({
        ...item,
        billId: bill.id,
        periodStart: date(row.periodStart!),
        periodEnd: date(row.periodEnd!),
      })),
    );
    await this.remember(
      context,
      apartment.id,
      'bill',
      row.billRef!,
      bill.id,
      row,
    );
    context.stats.bills++;
    context.stats.totalAmount = cents(
      context.stats.totalAmount + row.totalAmount!,
    );
    context.stats.reduction = cents(
      context.stats.reduction + (row.reductionAmount ?? 0),
    );
    context.stats.openingPaid = cents(
      context.stats.openingPaid + (row.paidAmount ?? 0),
    );
    const field = row.paidAmount === undefined ? 'unverified' : 'outstanding';
    context.stats[field] = cents(
      context.stats[field] + total - (row.paidAmount ?? 0),
    );
    if (row.paidAmount === undefined || !row.dueDate)
      context.warnings.push({
        row: `历史账单 第${row.rowNumber}行`,
        message:
          row.paidAmount === undefined
            ? '已收待核实，暂不收款或催收；可在导入任务中核实'
            : '缺应付日期，不参与逾期判断',
      });
  }

  /** 金额未知的费用不补零；只有总额时保留未拆分事实。 */
  private billItems(row: HistoryBillRow) {
    const definitions = [
      ['rentAmount', '房租', BillCategory.RENT],
      ['waterAmount', '水费', BillCategory.UTILITY],
      ['powerAmount', '电费', BillCategory.UTILITY],
      ['feeAmount', '管理及其他固定费', BillCategory.FEE],
      ['otherAmount', '其他费', BillCategory.OTHER],
    ] as const;
    const items: { name: string; category: BillCategory; amount: number }[] =
      definitions
        .filter(([key]) => row[key] !== undefined)
        .map(([key, name, category]) => ({
          name,
          category,
          amount: row[key]!,
        }));
    if (!items.length)
      items.push({
        name: '历史费用未拆分',
        category: BillCategory.OTHER,
        amount: row.totalAmount!,
      });
    if (row.reductionAmount)
      items.push({
        name: '历史减免',
        category: BillCategory.OTHER,
        amount: -row.reductionAmount,
      });
    return items;
  }

  /** 水电独立记录；无租约也可归档，默认不触发任何账单重算。 */
  private async importReading(context: Context, row: HistoryReadingRow) {
    const apartment = await this.apartment(context, row.apartmentName!);
    const room = await this.room(context, apartment.id, row.roomNo!);
    const lease = row.leaseRef
      ? await this.lease(context, apartment.id, row.leaseRef)
      : null;
    if (lease && lease.roomId !== room.id)
      throw new BadRequestException('读数房间与指定租约不一致');
    if (row.readingDate! >= context.options.takeoverDate)
      throw new BadRequestException(
        '历史读数须早于接管日，之后读数请在抄表管理登记',
      );
    for (const [type, value, code] of [
      [MeterType.WATER, row.waterValue, row.waterMeterCode],
      [MeterType.POWER, row.powerValue, row.powerMeterCode],
    ] as const) {
      if (value === undefined) continue;
      const meters = await context.manager
        .getRepository(Meter)
        .find({ where: { roomId: room.id, type } });
      const candidates = code
        ? meters.filter((meter) => meter.code === code)
        : meters;
      if (candidates.length > 1 || (meters.length && !candidates.length))
        throw new BadRequestException(
          '表号不唯一或与当前表号不同，请先在表计管理核对换表资料',
        );
      const meter =
        candidates[0] ??
        (await context.manager.getRepository(Meter).save({
          roomId: room.id,
          scope: MeterScope.ROOM,
          type,
          code: code ?? `${room.roomNo}-${type}`,
          initialValue: 0,
        }));
      const ref = `${meter.id}:${row.readingDate}`;
      const fact = { value, leaseId: lease?.id ?? null, note: row.note ?? '' };
      const existing = await context.manager
        .getRepository(MeterReading)
        .findOneBy({ meterId: meter.id, readingDate: date(row.readingDate!) });
      if (
        existing &&
        (existing.value !== value ||
          (lease && existing.leaseId && existing.leaseId !== lease.id))
      )
        throw new BadRequestException(
          '该表当日已有不同读数或租约归属，不能覆盖',
        );
      if (await this.existing(context, apartment.id, 'reading', ref, fact))
        continue;
      const reading = await saveMeterReading(context.manager, {
        meterId: meter.id,
        leaseId: lease?.id ?? null,
        readingDate: date(row.readingDate!),
        value,
        note: row.note,
      });
      await this.remember(
        context,
        apartment.id,
        'reading',
        ref,
        reading.id,
        fact,
      );
      if (existing) context.stats.skipped++;
      else context.stats.meterReadings++;
    }
  }
}
