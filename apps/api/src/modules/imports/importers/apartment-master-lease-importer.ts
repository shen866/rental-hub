import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In, LessThan, MoreThan } from 'typeorm';
import {
  businessToday,
  monthKeyOf,
  monthOf,
} from '../../../common/utils/date.util';
import {
  Apartment,
  PricingMode,
} from '../../apartments/entities/apartment.entity';
import { MeterType } from '../../apartments/entities/meter.entity';
import { ApartmentsService, MetersService } from '../../apartments';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { saveMeterReading, rentDay } from '../../bills';
import { Landlord } from '../../landlords/entities/landlord.entity';
import { CYCLE_MONTHS, RentCycle } from '../../leases/entities/lease.entity';
import { LandlordDepositTransactionType } from '../../master-leases/entities/landlord-deposit-transaction.entity';
import {
  MasterLease,
  MasterLeaseStatus,
  OCCUPYING_MASTER_LEASE_STATUSES,
  UtilityBillingMode,
} from '../../master-leases/entities/master-lease.entity';
import { LandlordDepositService } from '../../master-leases';
import type {
  ApartmentImportOutcome,
  ApartmentImportRow,
  ApartmentImportRowField,
} from '../types/apartment-row.type';
import type {
  ImportRowError,
  ImportRowWarning,
} from '../types/history-row.type';
import { normalizeHistoryDate } from '../validators/history-row.validator';
import {
  APARTMENT_IMPORT_RENT_CYCLES,
  APARTMENT_IMPORT_UTILITY_MODES,
} from '../validators/apartment-import-row.validator';

function parseEscalations(value?: string): MasterLease['escalations'] {
  if (!value) return [];
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed))
    throw new BadRequestException('递增规则 JSON 必须为数组');
  return parsed as MasterLease['escalations'];
}

/**
 * 接管出账起点：在 rentStartDate 起、按付款周期步进的出账日序列上，
 * 第一个不早于今天的出账日（算法同租客侧 firstBillingAnchor）。接管前周期视为旧台账已结。
 */
export function takeoverBillingAnchor(
  rentStartKey: string,
  cycleMonths: number,
  today: string,
): string {
  const boundary = rentDay(today);
  let months = 0;
  while (rentDay(rentStartKey).add(months, 'month').isBefore(boundary, 'day'))
    months += cycleMonths;
  return rentDay(rentStartKey).add(months, 'month').format('YYYY-MM-DD');
}

/** 行级提示：占位房东、结束日早于首个出账日在提交前明示 */
export function predictApartmentImportWarnings(
  rows: ApartmentImportRow[],
  today: string = businessToday(),
): ImportRowWarning[] {
  const warnings: ImportRowWarning[] = [];
  for (const row of rows) {
    if (row.landlordName && !row.landlordPhone)
      warnings.push({
        rowNumber: row.rowNumber,
        message: '房东手机号为空，迁入后将建立待补录房东档案，请后续补录',
      });
    const anchor = anchorOfRow(row, today);
    const end = row.endDate ? normalizeHistoryDate(row.endDate) : null;
    if (anchor && end && anchor > end)
      warnings.push({
        rowNumber: row.rowNumber,
        message: `合同结束日早于接管后首个出账日（${anchor}），该合同接管期间不会产生应付`,
      });
  }
  return warnings;
}

/** 行内水电结算方式（缺省房东直缴，与签约表单一致）；非法取值由格式校验拦截 */
function resolveUtilityMode(row: ApartmentImportRow): UtilityBillingMode {
  return row.utilityBillingMode
    ? (APARTMENT_IMPORT_UTILITY_MODES[row.utilityBillingMode] ??
        UtilityBillingMode.LANDLORD_BILL)
    : UtilityBillingMode.LANDLORD_BILL;
}

/** 行内付款周期（缺省月付）；非法取值由格式校验拦截 */
function resolveRentCycle(row: ApartmentImportRow): RentCycle {
  return row.rentCycle
    ? (APARTMENT_IMPORT_RENT_CYCLES[row.rentCycle] ?? RentCycle.MONTHLY)
    : RentCycle.MONTHLY;
}

/** 行内接管出账起点；日期非法或缺失时返回 null（格式校验已拦截，这里仅兜底） */
function anchorOfRow(row: ApartmentImportRow, today: string): string | null {
  const start = row.startDate ? normalizeHistoryDate(row.startDate) : null;
  if (!start) return null;
  const rentStart =
    (row.rentStartDate ? normalizeHistoryDate(row.rentStartDate) : null) ??
    start;
  return takeoverBillingAnchor(
    rentStart,
    CYCLE_MONTHS[resolveRentCycle(row)],
    today,
  );
}

const UTILITY_FIELDS = [
  ['water', MeterType.WATER, '水'],
  ['power', MeterType.POWER, '电'],
] as const;

/**
 * 公寓迁入执行器：一行 = 一套公寓 + 一份拿房合同（+房东建档 + 押金按已付登记 + 总表基线读数）。
 * 在同一事务内逐行落库；不发布任何领域事件，也不在迁入时出账（等每日 cron 或手动「生成应付」从接管月起出账）。
 */
@Injectable()
export class ApartmentMasterLeaseImporter {
  constructor(
    private readonly apartmentsService: ApartmentsService,
    private readonly metersService: MetersService,
    private readonly landlordDepositService: LandlordDepositService,
  ) {}

  /**
   * 数据库约束校验（只读）：公寓按编号优先命中复用，未命中按名称（多命中报错、编号不一致报错、
   * 编号为空复用待回填），全部未命中须填地址方可新建；已有公寓须无生效拿房合同（排他）、
   * 房东同名档案须唯一、总表基线读数不与既有读数冲突。与 execute 使用同一套行解析规则。
   */
  async check(
    manager: EntityManager,
    rows: ApartmentImportRow[],
  ): Promise<ImportRowError[]> {
    const today = businessToday();
    const errors: ImportRowError[] = [];
    for (const row of rows) {
      const apartment = await this.checkApartment(manager, row, errors);
      await this.checkLandlord(manager, row, errors);
      if (apartment)
        await this.checkBaselineSlots(manager, row, apartment, today, errors);
    }
    return errors;
  }

  /** 逐行落地；调用方须已在同一事务内通过 check。返回每行的落地 ID 与创建标记。 */
  async execute(
    manager: EntityManager,
    rows: ApartmentImportRow[],
    _batchId: string,
    _batchName: string,
    operatorId: string,
  ): Promise<{
    outcomes: ApartmentImportOutcome[];
    warnings: ImportRowWarning[];
  }> {
    const today = businessToday();
    const warnings = predictApartmentImportWarnings(rows, today);
    const outcomes: ApartmentImportOutcome[] = [];
    for (const row of rows) {
      const anchor = anchorOfRow(row, today)!;
      const { apartment, created: apartmentCreated } =
        await this.resolveApartment(manager, row);
      const { landlord, created: landlordCreated } = await this.resolveLandlord(
        manager,
        row,
      );
      const masterLease = await this.createMasterLease(
        manager,
        row,
        apartment,
        landlord,
        anchor,
      );
      await this.apartmentsService.setCurrentMasterLease(
        apartment.id,
        masterLease.id,
        manager,
      );
      await this.apartmentsService.updateStatusFromMasterLease(
        masterLease,
        manager,
      );
      if ((row.depositAmount ?? 0) > 0)
        await this.createPaidDeposit(
          manager,
          masterLease.id,
          row.depositAmount!,
          row.depositPaidAmount ?? row.depositAmount!,
          operatorId,
        );
      await this.saveBaselineReadings(
        manager,
        row,
        apartment,
        masterLease,
        anchor,
      );
      outcomes.push({
        rowNumber: row.rowNumber,
        apartmentId: apartment.id,
        masterLeaseId: masterLease.id,
        landlordId: landlord.id,
        apartmentCreated,
        landlordCreated,
      });
    }
    return { outcomes, warnings };
  }

  private error(
    row: ApartmentImportRow,
    field: ApartmentImportRowField,
    message: string,
  ): ImportRowError {
    return { rowNumber: row.rowNumber, field, message };
  }

  /** 编号不区分大小写命中（apartments.code 部分唯一索引的查询口径） */
  private findApartmentByCode(manager: EntityManager, code: string) {
    return manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.code) = LOWER(:code)', { code })
      .getOne();
  }

  /**
   * 公寓解析：编号优先命中直接复用；未命中按名称查找——
   * 多命中报错、编号不一致报错、编号为空复用（execute 时回填），不存在须填地址方可新建。
   */
  private async checkApartment(
    manager: EntityManager,
    row: ApartmentImportRow,
    errors: ImportRowError[],
  ): Promise<Apartment | null> {
    if (!row.apartmentName) return null;
    const byCode = row.apartmentCode
      ? await this.findApartmentByCode(manager, row.apartmentCode)
      : null;
    let apartment = byCode;
    if (!apartment) {
      apartment = await this.checkApartmentByName(manager, row, errors);
      if (!apartment) return null;
    }
    const effective = await manager.getRepository(MasterLease).findOne({
      where: {
        apartmentId: apartment.id,
        status: In(OCCUPYING_MASTER_LEASE_STATUSES),
      },
    });
    if (effective)
      errors.push(
        this.error(
          row,
          'apartmentName',
          `公寓「${row.apartmentName}」已有生效拿房合同，不能重复迁入接管`,
        ),
      );
    return apartment;
  }

  /** 编号未命中时的名称解析（check 只读）：复用时校验编号一致性，回填在 execute 落库 */
  private async checkApartmentByName(
    manager: EntityManager,
    row: ApartmentImportRow,
    errors: ImportRowError[],
  ): Promise<Apartment | null> {
    const matches = await manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.name) = LOWER(:name)', { name: row.apartmentName })
      .getMany();
    if (matches.length > 1) {
      errors.push(
        this.error(
          row,
          'apartmentName',
          `公寓「${row.apartmentName}」名称不唯一，请先处理公寓资料`,
        ),
      );
      return null;
    }
    if (!matches.length) {
      if (!row.address)
        errors.push(
          this.error(
            row,
            'address',
            `公寓「${row.apartmentName}」不存在，请填写公寓地址以便创建`,
          ),
        );
      return null;
    }
    const existing = matches[0];
    if (
      row.apartmentCode &&
      existing.code &&
      existing.code.toLowerCase() !== row.apartmentCode.toLowerCase()
    ) {
      errors.push(
        this.error(
          row,
          'apartmentCode',
          `公寓「${row.apartmentName}」已使用编号「${existing.code}」，与填写的「${row.apartmentCode}」不一致`,
        ),
      );
      return null;
    }
    return existing;
  }

  /** 房东按名称匹配；多个同名档案会让接管归属失去唯一锚点，必须先区分 */
  private async checkLandlord(
    manager: EntityManager,
    row: ApartmentImportRow,
    errors: ImportRowError[],
  ): Promise<void> {
    if (!row.landlordName) return;
    const matches = await manager
      .getRepository(Landlord)
      .createQueryBuilder('l')
      .where('LOWER(l.name) = LOWER(:name)', { name: row.landlordName })
      .getMany();
    if (matches.length > 1)
      errors.push(
        this.error(
          row,
          'landlordName',
          `房东「${row.landlordName}」存在多个同名档案，请先在房东资料中区分`,
        ),
      );
  }

  /** 基线读数挂到接管月：与既有读数的物理连续性冲突（读数倒退）在提交前拦截 */
  private async checkBaselineSlots(
    manager: EntityManager,
    row: ApartmentImportRow,
    apartment: Apartment,
    today: string,
    errors: ImportRowError[],
  ): Promise<void> {
    if (resolveUtilityMode(row) !== UtilityBillingMode.METERED) return;
    const anchor = anchorOfRow(row, today);
    if (!anchor) return;
    const baselineMonth = monthOf(anchor);
    for (const [prefix, type, label] of UTILITY_FIELDS) {
      const value = row[`${prefix}Baseline`];
      if (value === undefined) continue;
      const meter = await this.metersService.findApartmentMeter(
        apartment.id,
        type,
        manager,
      );
      if (!meter) continue;
      const readings = manager.getRepository(MeterReading);
      const previous = await readings.findOne({
        where: { meterId: meter.id, month: LessThan(baselineMonth) },
        order: { month: 'DESC', createdAt: 'DESC' },
      });
      const next = await readings.findOne({
        where: { meterId: meter.id, month: MoreThan(baselineMonth) },
        order: { month: 'ASC', createdAt: 'ASC' },
      });
      if (previous && previous.value > value)
        errors.push(
          this.error(
            row,
            `${prefix}Baseline`,
            `总表${label}接管月（${monthKeyOf(baselineMonth)}）之前已有更大读数 ${previous.value}，基线读数不能倒退`,
          ),
        );
      if (next && !next.transition && value > next.value)
        errors.push(
          this.error(
            row,
            `${prefix}Baseline`,
            `总表${label}接管月（${monthKeyOf(baselineMonth)}）之后已有更小读数 ${next.value}，基线读数不能大于后续读数`,
          ),
        );
    }
  }

  /**
   * 公寓查找或创建：编号优先命中复用；未命中按名称——编号为空回填编号后复用，
   * 不存在按名称/地址/编号新建。
   */
  private async resolveApartment(
    manager: EntityManager,
    row: ApartmentImportRow,
  ): Promise<{ apartment: Apartment; created: boolean }> {
    const repo = manager.getRepository(Apartment);
    if (row.apartmentCode) {
      const byCode = await this.findApartmentByCode(manager, row.apartmentCode);
      if (byCode) return { apartment: byCode, created: false };
    }
    const existing = await repo
      .createQueryBuilder('a')
      .where('LOWER(a.name) = LOWER(:name)', { name: row.apartmentName! })
      .getOne();
    if (existing) {
      if (!existing.code) {
        await repo.update(existing.id, { code: row.apartmentCode });
        return {
          apartment: { ...existing, code: row.apartmentCode },
          created: false,
        };
      }
      return { apartment: existing, created: false };
    }
    const apartment = await repo.save({
      name: row.apartmentName!,
      address: row.address!,
      code: row.apartmentCode,
      pricingMode:
        row.pricingMode === '存量水电差价'
          ? PricingMode.UTILITY_MARGIN
          : PricingMode.MANAGEMENT_FEE,
    });
    return { apartment, created: true };
  }

  /** 房东查找或建档：按名称匹配；不存在则建档（缺电话为待补录档案，提示在 warnings 给出） */
  private async resolveLandlord(
    manager: EntityManager,
    row: ApartmentImportRow,
  ): Promise<{ landlord: Landlord; created: boolean }> {
    const existing = await manager
      .getRepository(Landlord)
      .createQueryBuilder('l')
      .where('LOWER(l.name) = LOWER(:name)', { name: row.landlordName! })
      .getOne();
    if (existing) return { landlord: existing, created: false };
    const landlord = await manager.getRepository(Landlord).save({
      name: row.landlordName!,
      phone: row.landlordPhone ?? '',
    });
    return { landlord, created: true };
  }

  /**
   * 拿房合同按在约接管直接生效：已交付、出账游标预置到接管出账起点，
   * billingFromDate 令出账引擎不补接管前应付。起收租日期缺省取合同开始日期。
   */
  private createMasterLease(
    manager: EntityManager,
    row: ApartmentImportRow,
    apartment: Apartment,
    landlord: Landlord,
    anchor: string,
  ): Promise<MasterLease> {
    const startKey = normalizeHistoryDate(row.startDate!)!;
    const endKey = normalizeHistoryDate(row.endDate!)!;
    const rentStartKey =
      (row.rentStartDate ? normalizeHistoryDate(row.rentStartDate) : null) ??
      startKey;
    return manager.getRepository(MasterLease).save({
      apartmentId: apartment.id,
      landlordId: landlord.id,
      rentAmount: row.rentAmount ?? 0,
      rentCycle: resolveRentCycle(row),
      paymentDay:
        row.paymentDay ?? new Date(`${startKey}T00:00:00Z`).getUTCDate(),
      escalations: parseEscalations(row.escalations),
      depositAmount: row.depositAmount ?? 0,
      waterUnitPrice: row.waterUnitPrice ?? 0,
      powerUnitPrice: row.powerUnitPrice ?? 0,
      utilityBillingMode: resolveUtilityMode(row),
      rentStartDate: new Date(`${rentStartKey}T00:00:00Z`),
      startDate: new Date(`${startKey}T00:00:00Z`),
      endDate: new Date(`${endKey}T00:00:00Z`),
      billingFromDate: new Date(`${anchor}T00:00:00Z`),
      nextBillingDate: new Date(`${anchor}T00:00:00Z`),
      deliveredAt: new Date(),
      status: MasterLeaseStatus.ACTIVE,
      note: row.note ?? null,
    });
  }

  /** 按上游押金实际余额建立期初台账，不虚构当日付款。 */
  private async createPaidDeposit(
    manager: EntityManager,
    masterLeaseId: string,
    amount: number,
    paidAmount: number,
    operatorId: string,
  ): Promise<void> {
    const deposit = await this.landlordDepositService.create(
      { masterLeaseId, amount },
      manager,
    );
    if (paidAmount > 0)
      await this.landlordDepositService.recordTransaction(
        {
          landlordDepositId: deposit.id,
          type: LandlordDepositTransactionType.PAY,
          amount: paidAmount,
          method: null,
          operatorId,
          note: '历史迁入期初余额，非当日现金流水',
        },
        manager,
      );
  }

  /** 总表基线读数记在接管月并归属新拿房合同：次期应付的「上期」读数，水电自此接续 */
  private async saveBaselineReadings(
    manager: EntityManager,
    row: ApartmentImportRow,
    apartment: Apartment,
    masterLease: MasterLease,
    anchor: string,
  ): Promise<void> {
    if (resolveUtilityMode(row) !== UtilityBillingMode.METERED) return;
    const baselineMonth = monthOf(anchor);
    for (const [prefix, type] of UTILITY_FIELDS) {
      const value = row[`${prefix}Baseline`];
      if (value === undefined) continue;
      const meter = await this.metersService.findOrCreateApartmentMeter(
        apartment.id,
        type,
        manager,
      );
      await saveMeterReading(manager, {
        meterId: meter.id,
        masterLeaseId: masterLease.id,
        month: baselineMonth,
        value,
        note: '公寓迁入基线读数（接管月起接续水电）',
      });
    }
  }
}
