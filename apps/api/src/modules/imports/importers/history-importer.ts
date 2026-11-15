import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, Raw } from 'typeorm';
import {
  businessToday,
  dateKeyOf,
  monthKeyOf,
  monthOf,
  monthShift,
  parseMonthKey,
} from '../../../common/utils/date.util';
import {
  Apartment,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
import {
  Meter,
  MeterScope,
  MeterType,
} from '../../apartments/entities/meter.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { RoomLifecycleService } from '../../apartments';
import { Tenant } from '../../tenants/entities/tenant.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { nextLeaseRef, LEASE_REF_PREFIX } from '../../leases';
import {
  LeaseFee,
  LeaseFeeCategory,
} from '../../leases/entities/lease-fee.entity';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../../leases/entities/deposit.entity';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../../leases/entities/deposit-transaction.entity';
import { Bill } from '../../bills/entities/bill.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { rentDay, rentMonthStart, saveMeterReading } from '../../bills';
import type { ImportHandover } from '../../leases/entities/import-handover';
import type {
  ImportBatchRow,
  ImportBatchRowField,
  ImportRowError,
  ImportRowOutcome,
  ImportRowWarning,
} from '../types/history-row.type';
import { normalizeHistoryDate } from '../validators/history-row.validator';

const cents = (value: number) => Math.round(value * 100) / 100;

const FEE_FIELDS = [
  ['networkFee', LeaseFeeCategory.NETWORK, '网费'],
  ['sanitationFee', LeaseFeeCategory.SANITATION, '卫生费'],
] as const;

const UTILITY_FIELDS = [
  ['water', MeterType.WATER],
  ['power', MeterType.POWER],
] as const;

const BILL_LOCKED_SUFFIX =
  '该租约已产生账单，仅支持修改租客信息与备注，其余请到租约管理中办理';

/**
 * 租约行的公寓解析结果：operatingAssumed 表示公寓来自同文件公寓台账
 * （同事务内先落公寓并启用），跳过「公寓须可经营」前置检查；
 * inFilePending 表示该公寓尚未落库（占位档案，无 DB 记录），
 * 跳过房间占用/读数冲突等依赖数据库记录的校验。
 */
export interface LeaseApartmentResolution {
  apartment: Apartment;
  operatingAssumed: boolean;
  inFilePending?: boolean;
}

/**
 * 租约行的公寓解析入口（合并迁入时由外层注入）：
 * 同文件编号映射优先，其次 DB apartments.code；解析失败返回 null（行级报错）。
 */
export type LeaseApartmentResolver = (
  manager: EntityManager,
  row: ImportBatchRow,
) => Promise<LeaseApartmentResolution | null>;

/** 批次执行器：在同一事务内完成「校验通过」行的新建与更新；不发布签约、出账或收款事件。 */
@Injectable()
export class HistoryImporter {
  constructor(private readonly roomLifecycle: RoomLifecycleService) {}

  /**
   * 数据库约束校验（只读）：公寓编号可命中、房间占用不冲突、
   * 已出账租约只允许修改租客与备注。与 execute 使用同一套行分类规则。
   * 公寓解析可注入（合并迁入时由外层按「同文件公寓行优先、DB 编号兜底」预解析）。
   */
  async check(
    manager: EntityManager,
    rows: ImportBatchRow[],
    resolveApartment?: LeaseApartmentResolver,
  ): Promise<ImportRowError[]> {
    const today = businessToday();
    const errors: ImportRowError[] = [];
    for (const row of rows) {
      const resolution = await this.findApartment(
        manager,
        row,
        errors,
        resolveApartment,
      );
      if (!resolution) continue;
      if (row.leaseRef)
        await this.checkUpdateRow(
          manager,
          row,
          resolution.apartment,
          today,
          errors,
        );
      else await this.checkCreateRow(manager, row, resolution, today, errors);
    }
    return errors;
  }

  /** 逐行落地；调用方须已在同一事务内通过 check。返回每行的编号与动作。 */
  async execute(
    manager: EntityManager,
    rows: ImportBatchRow[],
    batchId: string,
    batchName: string,
    operatorId: string,
    resolveApartment?: LeaseApartmentResolver,
  ): Promise<{ outcomes: ImportRowOutcome[]; warnings: ImportRowWarning[] }> {
    const today = businessToday();
    const warnings: ImportRowWarning[] = [];
    const outcomes: ImportRowOutcome[] = [];
    const refs = new Set(await this.existingRefs(manager));
    for (const row of rows) {
      if (row.leaseRef) {
        outcomes.push(await this.updateLease(manager, row));
      } else {
        const apartment = await this.mustApartment(
          manager,
          row,
          resolveApartment,
        );
        const leaseRef = this.allocateRef(refs);
        outcomes.push(
          await this.createLease(
            manager,
            row,
            apartment,
            leaseRef,
            batchId,
            batchName,
            today,
            operatorId,
            warnings,
          ),
        );
      }
    }
    return { outcomes, warnings };
  }

  private error(
    row: ImportBatchRow,
    field: ImportBatchRowField,
    message: string,
  ): ImportRowError {
    return { rowNumber: row.rowNumber, field, message };
  }

  /**
   * 公寓解析：注入 resolver 时（合并迁入）按外层口径解析，失败定位到公寓编号列；
   * 默认按编号命中数据库已迁入公寓（不区分大小写），未命中定位到公寓编号列。
   */
  private async findApartment(
    manager: EntityManager,
    row: ImportBatchRow,
    errors: ImportRowError[],
    resolveApartment?: LeaseApartmentResolver,
  ): Promise<LeaseApartmentResolution | null> {
    if (resolveApartment) {
      const resolution = await resolveApartment(manager, row);
      if (!resolution)
        errors.push(
          this.error(
            row,
            'apartmentCode',
            `公寓编号「${row.apartmentCode}」不存在：请在「公寓台账」工作表填写该编号，或核对已迁入公寓的编号`,
          ),
        );
      return resolution;
    }
    if (!row.apartmentCode) return null;
    const apartment = await manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.code) = LOWER(:code)', { code: row.apartmentCode })
      .getOne();
    if (apartment) return { apartment, operatingAssumed: false };
    errors.push(
      this.error(
        row,
        'apartmentCode',
        `公寓编号「${row.apartmentCode}」不存在：请在「公寓台账」工作表填写该编号，或核对已迁入公寓的编号`,
      ),
    );
    return null;
  }

  /** 落地阶段的公寓定位：默认按编号命中数据库；合并迁入由外层预解析 */
  private async mustApartment(
    manager: EntityManager,
    row: ImportBatchRow,
    resolveApartment?: LeaseApartmentResolver,
  ) {
    if (resolveApartment) {
      const resolution = await resolveApartment(manager, row);
      if (!resolution)
        throw new BadRequestException(
          `公寓编号「${row.apartmentCode}」不存在（第 ${row.rowNumber} 行）`,
        );
      return resolution.apartment;
    }
    const apartment = await manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.code) = LOWER(:code)', { code: row.apartmentCode })
      .getOne();
    if (!apartment)
      throw new BadRequestException(
        `公寓编号「${row.apartmentCode}」不存在（第 ${row.rowNumber} 行）`,
      );
    return apartment;
  }

  /** 按系统生成的编号定位已迁入租约 */
  private async findLeaseByRef(
    manager: EntityManager,
    leaseRef: string,
    lock = false,
  ): Promise<Lease | null> {
    // TypeORM 对 jsonb 列传入的 Raw 别名不带引号（Lease.importHandover 被 PG 当成小写表名），
    // 故显式写带引号的实体别名
    const where = {
      importHandover: Raw(
        () => `"Lease"."importHandover"->>'leaseRef' = :leaseRef`,
        { leaseRef },
      ),
    };
    if (!lock)
      return manager.getRepository(Lease).findOne({
        where,
        relations: { room: { apartment: true }, fees: true },
      });
    // FOR UPDATE 不能施加于外连接的可空侧（room/fees 为 LEFT JOIN）：
    // 先锁主行，再在同一事务内按主键补关联（事务内快照一致）
    const locked = await manager.getRepository(Lease).findOne({
      where,
      lock: { mode: 'pessimistic_write' },
    });
    if (!locked) return null;
    return manager.getRepository(Lease).findOne({
      where: { id: locked.id },
      relations: { room: { apartment: true }, fees: true },
    });
  }

  /** 已占用编号集合：租约编号列已统一承载系统与迁入编号，扫描 ZL 形态参与取号 */
  private async existingRefs(manager: EntityManager) {
    const leases = await manager.getRepository(Lease).find({
      where: {
        ref: Raw((alias) => `${alias} LIKE '${LEASE_REF_PREFIX}%'`),
      },
      select: { id: true, ref: true },
    });
    return leases.map((lease) => lease.ref);
  }

  /** 顺序分配编号：ZL0001 起，跳过已占用；提交持有事务级咨询锁，无并发竞争 */
  private allocateRef(allocated: Set<string>): string {
    const leaseRef = nextLeaseRef(allocated);
    allocated.add(leaseRef);
    return leaseRef;
  }

  /** 更新行：编号命中、房间一致、开始日期不可改、计费字段受账单锁保护 */
  private async checkUpdateRow(
    manager: EntityManager,
    row: ImportBatchRow,
    apartment: Apartment,
    today: string,
    errors: ImportRowError[],
  ) {
    const lease = await this.findLeaseByRef(manager, row.leaseRef!);
    if (!lease) {
      errors.push(
        this.error(
          row,
          'leaseRef',
          `租约编号「${row.leaseRef}」不存在；留空编号则为新增租约`,
        ),
      );
      return;
    }
    if (
      lease.room.apartment.name.toLowerCase() !==
        apartment.name.toLowerCase() ||
      lease.room.roomNo !== row.roomNo
    )
      errors.push(
        this.error(
          row,
          'roomNo',
          `编号「${row.leaseRef}」对应 ${lease.room.apartment.name} ${lease.room.roomNo}，不能修改已迁入租约的房间`,
        ),
      );
    if (
      row.startDate &&
      normalizeHistoryDate(row.startDate) !== dateKeyOf(lease.startDate)
    )
      errors.push(
        this.error(row, 'startDate', '开始日期不可修改，请保持原值或留空'),
      );
    const hasBills = await this.hasBills(manager, lease.id);
    const end = row.endDate ? normalizeHistoryDate(row.endDate) : null;
    if (
      end &&
      end < today &&
      [LeaseStatus.ACTIVE, LeaseStatus.EXPIRED].includes(lease.status)
    )
      errors.push(
        this.error(row, 'endDate', '结束日期早于今天，请在租约管理中办理退租'),
      );
    if (
      end &&
      end >= today &&
      (lease.endDate ? dateKeyOf(lease.endDate) !== end : true)
    )
      this.guardBillLock(
        row,
        hasBills,
        'endDate',
        errors,
        '结束日期与已迁入值不一致',
      );
    if (
      row.rentAmount !== undefined &&
      cents(lease.rentAmount) !== cents(row.rentAmount)
    )
      this.guardBillLock(
        row,
        hasBills,
        'rentAmount',
        errors,
        '租金与已迁入值不一致',
      );
    for (const [field, type, label] of FEE_FIELDS)
      if (this.feeDiffers(lease, type, row[field]))
        this.guardBillLock(
          row,
          hasBills,
          field,
          errors,
          `${label}金额与已迁入值不一致`,
        );
    for (const field of ['waterUnitPrice', 'powerUnitPrice'] as const)
      if (row[field] !== undefined && cents(lease[field]) !== cents(row[field]))
        this.guardBillLock(
          row,
          hasBills,
          field,
          errors,
          `${field === 'waterUnitPrice' ? '水' : '电'}费单价与已迁入值不一致`,
        );
    for (const prefix of ['water', 'power'] as const) {
      const value = row[`${prefix}Baseline`];
      if (value === undefined) continue;
      const readingId = lease.importHandover?.[`${prefix}ReadingId`];
      const reading = readingId
        ? await manager.getRepository(MeterReading).findOneBy({ id: readingId })
        : null;
      if (reading && cents(reading.value) !== cents(value))
        this.guardBillLock(
          row,
          hasBills,
          `${prefix}Baseline`,
          errors,
          `${prefix === 'water' ? '水' : '电'}表上期读数与已迁入值不一致`,
        );
    }
    for (const [field, label] of [
      ['depositAmount', '押金'],
      ['keyDepositAmount', '钥匙押金'],
    ] as const)
      if (row[field] !== undefined && cents(lease[field]) !== cents(row[field]))
        errors.push(
          this.error(
            row,
            field,
            `${label}已按「全部收齐」入账，不能通过迁移修改，请在押金管理中办理`,
          ),
        );
  }

  /** 账单锁：有账单的租约拒绝计费相关变更，无账单则放行 */
  private guardBillLock(
    row: ImportBatchRow,
    hasBills: boolean,
    field: ImportBatchRowField,
    errors: ImportRowError[],
    diffDescription: string,
  ) {
    if (hasBills)
      errors.push(
        this.error(row, field, `${diffDescription}；${BILL_LOCKED_SUFFIX}`),
      );
  }

  private hasBills(manager: EntityManager, leaseId: string) {
    return manager.getRepository(Bill).existsBy({ leaseId });
  }

  /** 固定费金额是否与租约现值不同（留空表示保持不变，不算差异） */
  private feeDiffers(
    lease: Lease,
    type: LeaseFeeCategory,
    value: number | undefined,
  ): boolean {
    if (value === undefined) return false;
    const current = lease.fees?.find((fee) => fee.type === type)?.amount ?? 0;
    return cents(current) !== cents(value);
  }

  /**
   * 新增行：迁入租约一律按在住处理（结束日期早于今天的转为不定期继续占用出账），
   * 因此要求空置房间、可经营公寓（同文件公寓行由同事务先启用，跳过此前置），
   * 且占用区间不与既有租约冲突。
   */
  private async checkCreateRow(
    manager: EntityManager,
    row: ImportBatchRow,
    resolution: LeaseApartmentResolution,
    today: string,
    errors: ImportRowError[],
  ) {
    const { apartment, operatingAssumed, inFilePending } = resolution;
    if (!row.roomNo || !row.startDate) return;
    // 同文件未落库的占位公寓没有 DB 房间记录，房间占用/读数冲突校验无从谈起，落库时新建
    let room: Room | null = null;
    if (!inFilePending) {
      room = await manager.getRepository(Room).findOne({
        where: { apartmentId: apartment.id, roomNo: row.roomNo },
      });
      if (room) {
        if (room.status !== RoomStatus.VACANT) {
          errors.push(
            this.error(
              row,
              'roomNo',
              `房间 ${row.roomNo} 当前不是空置，不能迁入在住租约`,
            ),
          );
          return;
        }
        await this.assertIntervalFree(manager, row, room, today, errors);
      }
    }
    if (!operatingAssumed && apartment.status !== ApartmentStatus.OPERATING)
      errors.push(
        this.error(
          row,
          'apartmentCode',
          `公寓「${apartment.name}」合同尚未生效或已停止经营，在住租约暂不能迁入`,
        ),
      );
    if (room) await this.checkReadingSlots(manager, row, room, errors);
  }

  /** 新租约占用区间与房间既有租约（含续租接替终态）比较，同日交接请先处理原租约 */
  private async assertIntervalFree(
    manager: EntityManager,
    row: ImportBatchRow,
    room: Room,
    today: string,
    errors: ImportRowError[],
  ) {
    const leases = await manager
      .getRepository(Lease)
      .find({ where: { roomId: room.id } });
    const start = normalizeHistoryDate(row.startDate!)!;
    // 固定期限按其结束日；无结束日或转不定期（原结束日已过）按持续占用校验
    const endKey = row.endDate ? normalizeHistoryDate(row.endDate) : null;
    const end = endKey && endKey >= today ? endKey : '9999-12-31';
    for (const lease of leases) {
      const previousEnd = lease.terminatedAt
        ? dateKeyOf(lease.terminatedAt)
        : lease.status === LeaseStatus.RENEWED && lease.endDate
          ? dateKeyOf(lease.endDate)
          : '9999-12-31';
      if (start <= previousEnd && end >= dateKeyOf(lease.startDate)) {
        errors.push(
          this.error(
            row,
            'startDate',
            `房间 ${room.roomNo} 的占用区间与已有租约冲突，请先核对原租约的退租或续租状态`,
          ),
        );
        return;
      }
    }
  }

  /** 基准读数按上次出账月归属：归属月已有不同读数的表计必须先处理冲突 */
  private async checkReadingSlots(
    manager: EntityManager,
    row: ImportBatchRow,
    room: Room,
    errors: ImportRowError[],
  ) {
    const baselineMonthKey = monthKeyOf(
      this.baselineReadingMonth(row.startDate!, businessToday()),
    );
    for (const [prefix, type, label] of [
      ['water', MeterType.WATER, '水'],
      ['power', MeterType.POWER, '电'],
    ] as const) {
      const value = row[`${prefix}Baseline`];
      if (value === undefined) continue;
      const meter = await manager.getRepository(Meter).findOneBy({
        roomId: room.id,
        type,
      });
      if (!meter) continue;
      const existing = await manager.getRepository(MeterReading).findOneBy({
        meterId: meter.id,
        month: parseMonthKey(baselineMonthKey),
      });
      if (existing && cents(existing.value) !== cents(value))
        errors.push(
          this.error(
            row,
            `${prefix}Baseline`,
            `${label}表上期读数归属月（${baselineMonthKey}）已有读数 ${existing.value}，与填写的上期读数不同，请核对后填写`,
          ),
        );
    }
  }

  /** 新增租约及其全部从属资料；编号在进入前已分配，供占位租客命名使用 */
  private async createLease(
    manager: EntityManager,
    row: ImportBatchRow,
    apartment: Apartment,
    leaseRef: string,
    batchId: string,
    batchName: string,
    today: string,
    operatorId: string,
    warnings: ImportRowWarning[],
  ): Promise<ImportRowOutcome> {
    const room = await this.resolveRoom(manager, row, apartment, batchId);
    const tenant = await this.resolveTenant(manager, row, leaseRef, batchId);
    if (!row.tenantName || !row.tenantPhone)
      warnings.push({
        rowNumber: row.rowNumber,
        message: '租客姓名或手机号为空，已建立占位租客，请后续补录',
      });
    const startDate = new Date(
      `${normalizeHistoryDate(row.startDate!)!}T00:00:00Z`,
    );
    const endKey = row.endDate ? normalizeHistoryDate(row.endDate) : null;
    const endDate = endKey ? new Date(`${endKey}T00:00:00Z`) : null;
    // 结束日期早于今天 = 与到期自动续租同形态：转为不定期，原结束日留痕、持续占用出账
    const toOpenEnded = endKey !== null && endKey < today;
    const termType = endKey && !toOpenEnded ? '固定期限' : '不定期';
    const handover = this.buildHandover(
      row,
      leaseRef,
      batchId,
      batchName,
      today,
      termType,
    );
    if (!apartment.currentMasterLeaseId)
      throw new BadRequestException('迁入公寓缺少生效拿房合同');
    const lease = await manager.getRepository(Lease).save({
      ref: leaseRef,
      roomId: room.id,
      masterLeaseId: apartment.currentMasterLeaseId,
      tenantId: tenant.id,
      startDate,
      endDate: toOpenEnded ? null : endDate,
      signedEndDate: endDate,
      originalEndDate: toOpenEnded ? endDate : null,
      autoRenewedAt: toOpenEnded ? new Date() : null,
      rentAmount: row.rentAmount ?? 0,
      rentCycle: RentCycle.MONTHLY,
      paymentDay: row.paymentDay ?? startDate.getUTCDate(),
      managementFee: row.managementFee ?? 0,
      depositAmount: row.depositAmount ?? 0,
      keyDepositAmount: row.keyDepositAmount ?? 0,
      waterUnitPrice: row.waterUnitPrice ?? 0,
      powerUnitPrice: row.powerUnitPrice ?? 0,
      autoRenew: true,
      status: LeaseStatus.ACTIVE,
      note: row.note ?? null,
      importHandover: handover,
    });
    for (const [field, type, name] of FEE_FIELDS)
      if (row[field] !== undefined)
        await manager
          .getRepository(LeaseFee)
          .save({ leaseId: lease.id, type, name, amount: row[field] });
    if ((row.depositAmount ?? 0) > 0)
      await this.createCollectedDeposit(
        manager,
        lease.id,
        DepositType.ROOM,
        row.depositAmount!,
        row.depositPaidAmount ?? row.depositAmount!,
        '押金',
        today,
        operatorId,
      );
    if ((row.keyDepositAmount ?? 0) > 0)
      await this.createCollectedDeposit(
        manager,
        lease.id,
        DepositType.KEY,
        row.keyDepositAmount!,
        row.keyDepositPaidAmount ?? row.keyDepositAmount!,
        '钥匙押金',
        today,
        operatorId,
      );
    const baselineMonth = this.baselineReadingMonth(row.startDate!, today);
    for (const [prefix, type] of UTILITY_FIELDS) {
      const value = row[`${prefix}Baseline`];
      if (value === undefined) continue;
      const reading = await this.saveBaselineReading(
        manager,
        row,
        prefix,
        type,
        value,
        room.id,
        lease.id,
        baselineMonth,
      );
      handover[`${prefix}ReadingId`] = reading.id;
      handover[`${prefix}BillingMode`] = 'METERED';
    }
    await manager
      .getRepository(Lease)
      .update(lease.id, { importHandover: handover });
    await this.roomLifecycle.occupyImportedRoom(manager, room.id);
    await manager
      .getRepository(Tenant)
      .update(tenant.id, { managedAt: new Date() });
    return {
      rowNumber: row.rowNumber,
      leaseRef,
      leaseId: lease.id,
      action: 'CREATED',
    };
  }

  /** 房间不存在则按「待补录」新建；存在时加锁防并发占用 */
  private async resolveRoom(
    manager: EntityManager,
    row: ImportBatchRow,
    apartment: Apartment,
    batchId: string,
  ): Promise<Room> {
    const repo = manager.getRepository(Room);
    let room = await repo.findOneBy({
      apartmentId: apartment.id,
      roomNo: row.roomNo!,
    });
    if (!room)
      room = await this.roomLifecycle.createImportedRoom(manager, {
        apartmentId: apartment.id,
        roomNo: row.roomNo!,
        layout: '待补录',
        importBatchId: batchId,
      });
    await repo.findOne({
      where: { id: room.id },
      lock: { mode: 'pessimistic_write' },
    });
    return room;
  }

  /** 每行建立独立租客档案；姓名或手机号缺失即为占位租客，后续补录 */
  private resolveTenant(
    manager: EntityManager,
    row: ImportBatchRow,
    leaseRef: string,
    batchId: string,
  ) {
    return manager.getRepository(Tenant).save({
      name: row.tenantName || `待补录-${leaseRef}`,
      phone: row.tenantPhone || '',
      emergencyContact: row.emergencyContact || null,
      isPlaceholder: !row.tenantName || !row.tenantPhone,
      importBatchId: batchId,
      managedAt: null,
    });
  }

  /** 按真实押金余额建立期初台账，历史收款只作快照、不计入当日现金流。 */
  private async createCollectedDeposit(
    manager: EntityManager,
    leaseId: string,
    type: DepositType,
    amount: number,
    paidAmount: number,
    label: string,
    today: string,
    operatorId: string,
  ) {
    if (paidAmount < 0 || paidAmount > amount)
      throw new BadRequestException(`${label}实际余额必须在 0 与合同押金之间`);
    const deposit = await manager.getRepository(Deposit).save({
      leaseId,
      type,
      amount,
      paidAmount,
      refundedAmount: 0,
      deductedAmount: 0,
      status:
        paidAmount === 0
          ? DepositStatus.UNPAID
          : paidAmount < amount
            ? DepositStatus.PARTIAL
            : DepositStatus.PAID,
      note: `历史迁入，${label}期初余额（截止 ${today}）`,
    });
    if (paidAmount > 0)
      await manager.getRepository(DepositTransaction).save({
        depositId: deposit.id,
        type: DepositTransactionType.CHARGE,
        amount: paidAmount,
        method: null,
        operatorId,
        note: '历史迁入期初余额，非当日现金流水',
      });
  }

  /** 接续资料骨架：水电基准在租约落库后回填；迁入租约一律在住，出账自下一账期接续 */
  private buildHandover(
    row: ImportBatchRow,
    leaseRef: string,
    batchId: string,
    batchName: string,
    today: string,
    termType: '固定期限' | '不定期',
  ): ImportHandover {
    return {
      sourceName: batchName,
      revision: 1,
      leaseRef,
      batchId,
      cutoffDate: today,
      termType,
      occupancy: '在住',
      rentKnown: true,
      cycleKnown: true,
      waterPriceKnown: true,
      powerPriceKnown: true,
      depositKnown: true,
      keyDepositKnown: true,
      rentFrom: this.firstBillingAnchor(row.startDate!, today),
      waterReadingId: null,
      powerReadingId: null,
      waterBillingMode: 'INCLUDED',
      powerBillingMode: 'INCLUDED',
      managementStatus: 'MANAGED',
      managedAt: new Date().toISOString(),
    };
  }

  /** 基准读数记在上次出账所在月并挂到租约：后续抄表从它接续用量 */
  private saveBaselineReading(
    manager: EntityManager,
    row: ImportBatchRow,
    prefix: 'water' | 'power',
    type: MeterType,
    value: number,
    roomId: string,
    leaseId: string,
    month: Date,
  ) {
    return manager
      .getRepository(Meter)
      .findOneBy({ roomId, type })
      .then(async (meter) => {
        const ensured =
          meter ??
          (await manager.getRepository(Meter).save({
            roomId,
            scope: MeterScope.ROOM,
            type,
            code: `${row.roomNo}-${type}`,
            initialValue: 0,
          }));
        return saveMeterReading(manager, {
          meterId: ensured.id,
          leaseId,
          month,
          value,
          note: '历史迁入基准读数（上期出账/签约初值）',
        });
      });
  }

  /**
   * 上期读数归属月份：上次出账所在月（= 首个待出账日前推一个账期）。
   * 出账日早于迁入日的租约本月已出过账，读数归属本月；出账日未到的归属上月。
   */
  private baselineReadingMonth(startDateKey: string, today: string): Date {
    return monthShift(
      monthOf(this.firstBillingAnchor(startDateKey, today)),
      -1,
    );
  }

  /**
   * 首个新租金账期：起租日对齐月付序列上第一个不早于今天的账期日。
   * 当前周期视为旧台账已收，出账自下一个账期起接续；月末起租沿用出账引擎的钳制序列。
   */
  private firstBillingAnchor(startDateKey: string, today: string): string {
    const boundary = rentDay(today);
    let months = Math.max(0, boundary.diff(rentDay(startDateKey), 'month'));
    while (rentMonthStart(startDateKey, months).isBefore(boundary, 'day'))
      months += 1;
    return rentMonthStart(startDateKey, months).format('YYYY-MM-DD');
  }

  /** 更新已迁入租约：留空字段保持不变；账单锁在 check 阶段已确保放行的字段安全 */
  private async updateLease(
    manager: EntityManager,
    row: ImportBatchRow,
  ): Promise<ImportRowOutcome> {
    const lease = await this.findLeaseByRef(manager, row.leaseRef!, true);
    if (!lease)
      throw new BadRequestException(
        `租约编号「${row.leaseRef}」不存在（第 ${row.rowNumber} 行）`,
      );
    let changed = false;
    if (row.tenantName !== undefined || row.tenantPhone !== undefined) {
      const tenant = await manager
        .getRepository(Tenant)
        .findOneByOrFail({ id: lease.tenantId });
      const name = row.tenantName ?? tenant.name;
      const phone = row.tenantPhone ?? tenant.phone;
      if (name !== tenant.name || phone !== tenant.phone) {
        await manager.getRepository(Tenant).update(tenant.id, {
          name,
          phone,
          isPlaceholder: !name || !phone,
        });
        changed = true;
      }
    }
    if (row.note !== undefined && (lease.note ?? '') !== row.note) {
      await manager.getRepository(Lease).update(lease.id, { note: row.note });
      changed = true;
    }
    if (!(await this.hasBills(manager, lease.id))) {
      if (
        row.rentAmount !== undefined &&
        cents(lease.rentAmount) !== cents(row.rentAmount)
      ) {
        await manager
          .getRepository(Lease)
          .update(lease.id, { rentAmount: row.rentAmount });
        changed = true;
      }
      if (
        row.managementFee !== undefined &&
        cents(lease.managementFee) !== cents(row.managementFee)
      ) {
        await manager
          .getRepository(Lease)
          .update(lease.id, { managementFee: row.managementFee });
        changed = true;
      }
      const end = row.endDate ? normalizeHistoryDate(row.endDate) : null;
      if (end && (!lease.endDate || dateKeyOf(lease.endDate) !== end)) {
        await manager
          .getRepository(Lease)
          .update(lease.id, { endDate: new Date(`${end}T00:00:00Z`) });
        changed = true;
      }
      for (const [field, type, name] of FEE_FIELDS) {
        if (row[field] === undefined) continue;
        const fee = lease.fees?.find((item) => item.type === type);
        if (!fee) {
          await manager
            .getRepository(LeaseFee)
            .save({ leaseId: lease.id, type, name, amount: row[field] });
          changed = true;
        } else if (cents(fee.amount) !== cents(row[field])) {
          await manager
            .getRepository(LeaseFee)
            .update(fee.id, { amount: row[field] });
          changed = true;
        }
      }
      for (const field of ['waterUnitPrice', 'powerUnitPrice'] as const)
        if (
          row[field] !== undefined &&
          cents(lease[field]) !== cents(row[field])
        ) {
          await manager
            .getRepository(Lease)
            .update(lease.id, { [field]: row[field] });
          changed = true;
        }
      for (const prefix of ['water', 'power'] as const) {
        const value = row[`${prefix}Baseline`];
        const readingId = lease.importHandover?.[`${prefix}ReadingId`];
        if (value === undefined || !readingId) continue;
        const reading = await manager
          .getRepository(MeterReading)
          .findOneBy({ id: readingId });
        if (reading && cents(reading.value) !== cents(value)) {
          await manager
            .getRepository(MeterReading)
            .update(reading.id, { value });
          changed = true;
        }
      }
    }
    return {
      rowNumber: row.rowNumber,
      leaseRef: row.leaseRef!,
      leaseId: lease.id,
      action: changed ? 'UPDATED' : 'UNCHANGED',
    };
  }
}
