import { businessToday } from '../../../common/utils/date.util';
import {
  readingTaskStatusRank,
  resolveReadingTaskStatus,
} from '../../../common/utils/reading-task-status';
import { MeterTransitionDto } from '../dto/meter-transition.dto';
import { CorrectMeterReadingDto } from '../dto/correct-meter-reading.dto';
import { CorrectMeterReadingResultDto } from '../dto/correct-meter-reading-result.dto';
import {
  MeterReadingBatchItemResultDto,
  RecordMeterReadingsBatchDto,
} from '../dto/record-meter-readings-batch.dto';
import { ListMeterReadingRoomsQueryDto } from '../dto/list-meter-reading-rooms-query.dto';
import { MeterReadingRoomDto } from '../dto/meter-reading-room.dto';
import { lockRoomMeters } from '../utils/lock-meter-bills';
import { correctMeterReading } from '../utils/correct-meter-reading';
import { saveMeterReading } from '../utils/save-meter-reading';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Between, DataSource, In } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { paginate } from '../../../common/utils/paginate';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { Room } from '../../apartments/entities/room.entity';
import { Lease } from '../../leases/entities/lease.entity';
import { LeaseQueryService } from '../../leases';
import { BillingEngineService } from './billing-engine.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillCategory, BillItem } from '../entities/bill-item.entity';
import { MeterReading } from '../entities/meter-reading.entity';

dayjs.extend(utc);

/** 抄表查询条件 */
export type MeterReadingFilters = {
  roomId?: string;
  apartmentId?: string;
  masterLeaseId?: string;
  meterType?: MeterType;
  startDate?: string;
  endDate?: string;
};

/** 导入租约水电接续基准(每表):上次结算到的读数日期,null 表示尚未确认起算点 */
export type ImportedReadingBaselines = {
  water: Date | null;
  power: Date | null;
};

/** 水电接续账单条目名(与出账引擎生成的水费/电费条目同名) */
const UTILITY_ITEM_NAMES = ['水费', '电费'] as const;

/** 录入抄表入参（同房间同日期水电各一条） */
export type RecordMeterReadingInput = {
  roomId: string;
  readingDate: string;
  waterValue: number;
  powerValue: number;
  note?: string;
  waterTransition?: MeterTransitionDto;
  powerTransition?: MeterTransitionDto;
};

/** 抄表服务：录入读数、查询、可抄表房间任务列表（读数统一挂在分表 Meter 上） */
@Injectable()
export class MeterReadingsService {
  private readonly logger = new Logger(MeterReadingsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly billingEngine: BillingEngineService,
    private readonly leaseQueries: LeaseQueryService,
    private readonly metersService: MetersService,
  ) {}

  private meterReadings() {
    return this.dataSource.getRepository(MeterReading);
  }

  private rooms() {
    return this.dataSource.getRepository(Room);
  }

  private bills() {
    return this.dataSource.getRepository(Bill);
  }

  private billItems() {
    return this.dataSource.getRepository(BillItem);
  }

  /** 按条件查询抄表记录 */
  list(
    filters: MeterReadingFilters,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<MeterReading>> {
    return paginate(
      this.meterReadings(),
      {
        where: {
          ...(filters.masterLeaseId
            ? { masterLeaseId: filters.masterLeaseId }
            : {}),
          ...(filters.roomId || filters.apartmentId || filters.meterType
            ? {
                meter: {
                  ...(filters.roomId ? { roomId: filters.roomId } : {}),
                  ...(filters.apartmentId
                    ? { room: { apartmentId: filters.apartmentId } }
                    : {}),
                  ...(filters.meterType ? { type: filters.meterType } : {}),
                },
              }
            : {}),
          ...(filters.startDate || filters.endDate
            ? {
                readingDate: Between(
                  dayjs.utc(filters.startDate ?? '1970-01-01').toDate(),
                  dayjs.utc(filters.endDate ?? '9999-12-31').toDate(),
                ),
              }
            : {}),
        },
        relations: { meter: { room: true }, lease: true },
        order: { readingDate: 'DESC' },
      },
      page,
      pageSize,
    );
  }

  /** 录入读数（水电两条），并自动重试完成该房间的待抄表账单 */
  async record(input: RecordMeterReadingInput) {
    const room = await this.rooms().findOne({
      where: { id: input.roomId },
      relations: { apartment: true },
    });
    if (!room) throw new NotFoundException('房间不存在');

    const readingDate = dayjs.utc(input.readingDate).startOf('day').toDate();
    // 读数归属抄表日期内生效的租约（可能为空，如入住前初始读数）
    const lease = await this.leaseQueries.findByRoomOnDate(
      room.id,
      readingDate,
    );

    const waterMeter = await this.metersService.findOrCreateRoomMeter(
      room.id,
      MeterType.WATER,
    );
    const powerMeter = await this.metersService.findOrCreateRoomMeter(
      room.id,
      MeterType.POWER,
    );

    const baseReading = {
      leaseId: lease?.id ?? null,
      readingDate,
      note: input.note ?? null,
    };
    const { waterReading, powerReading } = await this.dataSource.transaction(
      async (manager) => {
        const waterReading = await saveMeterReading(
          manager,
          { ...baseReading, meterId: waterMeter.id, value: input.waterValue },
          input.waterTransition,
        );
        const powerReading = await saveMeterReading(
          manager,
          { ...baseReading, meterId: powerMeter.id, value: input.powerValue },
          input.powerTransition,
        );
        return { waterReading, powerReading };
      },
    );

    // 重试该房间水电金额为 0 的未结清账单
    const pendingBills = await this.bills().find({
      where: {
        lease: { roomId: room.id },
        status: In([BillStatus.UNPAID, BillStatus.PENDING]),
        items: { category: BillCategory.UTILITY, amount: 0 },
      },
    });
    const retried = await Promise.all(
      pendingBills.map((bill) =>
        this.billingEngine.retryBillBilling(bill.id).catch((error: unknown) => {
          this.logger.warn(`重试账单 ${bill.id} 出账失败`, error as Error);
          return null;
        }),
      ),
    );

    // 导入租约水电按读数接续出账：抄表后立即推进一次（幂等），不等每日定时任务
    if (lease?.importHandover)
      await this.billingEngine.billUpTo(lease.id).catch((error: unknown) => {
        this.logger.warn(
          `导入租约 ${lease.id} 抄表后接续出账失败`,
          error as Error,
        );
      });

    return {
      waterReading,
      powerReading,
      lease,
      room,
      pendingBillCount: pendingBills.length,
      completedBillIds: retried
        .filter((bill): bill is Bill => !!bill)
        .map((bill) => bill.id),
    };
  }

  /**
   * 更正房间分表读数（限改表盘读数/抄表日期）：留痕后重算该房间受影响账单，
   * 已收款或已退租结算的账单同样重算并回写状态，不按账单状态阻断。
   */
  async correct(
    readingId: string,
    input: CorrectMeterReadingDto,
    userId: string,
  ): Promise<CorrectMeterReadingResultDto> {
    if (input.value === undefined && input.readingDate === undefined)
      throw new BadRequestException('请至少修改读数或抄表日期');

    const target = await this.meterReadings().findOne({
      where: { id: readingId },
      relations: { meter: true },
    });
    if (!target) throw new NotFoundException('抄表读数不存在');
    if (target.masterLeaseId || !target.meter?.roomId)
      throw new BadRequestException('仅房间分表读数支持更正');
    const roomId = target.meter.roomId;
    const readingDate = input.readingDate
      ? dayjs.utc(input.readingDate).startOf('day').toDate()
      : target.readingDate;
    // 更正日期后读数可能落到另一份租约的账期内，按新日期重新归属
    const lease = await this.leaseQueries.findByRoomOnDate(roomId, readingDate);

    return this.dataSource.transaction(async (manager) => {
      await lockRoomMeters(manager, roomId);
      const reading = await correctMeterReading(manager, readingId, {
        value: input.value,
        readingDate: input.readingDate ? readingDate : undefined,
        reason: input.reason,
        userId,
        leaseId: lease?.id ?? null,
      });
      const recalculatedBillIds =
        await this.billingEngine.recalculateRoomUtilityBills(roomId, manager, {
          reason: input.reason,
          userId,
        });
      return { reading, recalculatedBillIds };
    });
  }

  /**
   * 批量录入读数：逐房间独立提交（复用 record 的事务与账单重试），
   * 单个房间的业务校验失败只标记该条，不影响其他房间。
   */
  async recordBatch(
    input: RecordMeterReadingsBatchDto,
  ): Promise<MeterReadingBatchItemResultDto[]> {
    const results: MeterReadingBatchItemResultDto[] = [];
    for (const item of input.readings) {
      try {
        await this.record(item);
        results.push({ roomId: item.roomId, success: true });
      } catch (error) {
        if (!(
          error instanceof BadRequestException ||
          error instanceof NotFoundException
        ))
          throw error;
        results.push({
          roomId: item.roomId,
          success: false,
          error: error.message,
        });
      }
    }
    return results;
  }

  /**
   * 统计租约归属的读数条数（批量）：签约后条数为 0 即缺初始读数。
   */
  private async countReadingsByLease(
    leaseIds: string[],
  ): Promise<Map<string, number>> {
    if (leaseIds.length === 0) return new Map();
    const rows = await this.meterReadings()
      .createQueryBuilder('reading')
      .select('reading.leaseId', 'leaseId')
      .addSelect('COUNT(*)', 'count')
      .where('reading.leaseId IN (:...leaseIds)', { leaseIds })
      .groupBy('reading.leaseId')
      .getRawMany<{ leaseId: string; count: string }>();
    return new Map(rows.map((row) => [row.leaseId, Number(row.count)]));
  }

  /** 判断某表是否存在晚于结算基准的新读数（读数列表按抄表日期倒序，首条即最新） */
  private hasReadingAfter(
    roomHistory: Map<MeterType, MeterReading[]> | undefined,
    type: MeterType,
    baselineDate: Date,
  ): boolean {
    const latest = roomHistory?.get(type)?.[0];
    return (
      !!latest &&
      dayjs.utc(latest.readingDate).isAfter(dayjs.utc(baselineDate), 'day')
    );
  }

  /**
   * 判断下次出账的读数是否已抄齐：水、电各自最新读数需晚于上期出账日
   * （此前用量已随历史账单结算）。抄表日在出账日前后的少量出入不参与判定，
   * 期间差额由后续出账与退租结算兜底；首期（出账日即起租日）视为已抄齐。
   */
  private isRoomReadyForBillingDate(
    lease: Lease,
    nextBillingDate: Date,
    roomHistory: Map<MeterType, MeterReading[]> | undefined,
  ): boolean {
    if (dayjs.utc(nextBillingDate).isSame(dayjs.utc(lease.startDate), 'day'))
      return true;
    const periodStart = this.billingEngine.calculateBillingPeriods(
      lease,
      nextBillingDate,
    ).postpaid.start;
    return (
      this.hasReadingAfter(roomHistory, MeterType.WATER, periodStart) &&
      this.hasReadingAfter(roomHistory, MeterType.POWER, periodStart)
    );
  }

  /**
   * 判断导入租约的读数是否已抄齐：仅校验按表计费的表，各表最新读数需晚于
   * 水电接续上次结算到的读数（迁入起算读数或上次接续账单终点）。
   */
  private isImportedRoomReadyForBillingDate(
    lease: Lease,
    roomHistory: Map<MeterType, MeterReading[]> | undefined,
    baselines: ImportedReadingBaselines | undefined,
  ): boolean {
    const handover = lease.importHandover!;
    return (['water', 'power'] as const).every((kind) => {
      if (handover[`${kind}BillingMode`] !== 'METERED') return true;
      const type = kind === 'water' ? MeterType.WATER : MeterType.POWER;
      const baselineDate = baselines?.[kind];
      return (
        !!baselineDate && this.hasReadingAfter(roomHistory, type, baselineDate)
      );
    });
  }

  /**
   * 汇总导入租约水电接续基准：上次接续账单终点优先（此后用量已结算），
   * 未出过账回落到迁入起算读数，两者皆缺为 null（保守判待抄表）。
   */
  private async resolveImportedReadingBaselines(
    leases: Lease[],
  ): Promise<Map<string, ImportedReadingBaselines>> {
    const imported = leases.filter((lease) => lease.importHandover);
    if (imported.length === 0) return new Map();
    const [baselineDates, billedEnds] = await Promise.all([
      this.findImportedBaselineDates(imported),
      this.findImportedUtilityBillEnds(imported.map((lease) => lease.id)),
    ]);
    const result = new Map<string, ImportedReadingBaselines>();
    for (const lease of imported) {
      const baseline = baselineDates.get(lease.id);
      const billed = billedEnds.get(lease.id);
      result.set(lease.id, {
        water: billed?.water ?? baseline?.water ?? null,
        power: billed?.power ?? baseline?.power ?? null,
      });
    }
    return result;
  }

  /** 批量取迁入起算读数日期（按 handover 登记的读数 id） */
  private async findImportedBaselineDates(
    leases: Lease[],
  ): Promise<Map<string, ImportedReadingBaselines>> {
    const readingIds = leases
      .flatMap((lease) => [
        lease.importHandover?.waterReadingId,
        lease.importHandover?.powerReadingId,
      ])
      .filter((id): id is string => !!id);
    const dateById = new Map<string, Date>();
    if (readingIds.length > 0) {
      const readings = await this.meterReadings().find({
        where: { id: In(readingIds) },
      });
      for (const reading of readings)
        dateById.set(reading.id, reading.readingDate);
    }
    const result = new Map<string, ImportedReadingBaselines>();
    for (const lease of leases) {
      const handover = lease.importHandover!;
      result.set(lease.id, {
        water: handover.waterReadingId
          ? (dateById.get(handover.waterReadingId) ?? null)
          : null,
        power: handover.powerReadingId
          ? (dateById.get(handover.powerReadingId) ?? null)
          : null,
      });
    }
    return result;
  }

  /** 批量取导入租约已出的水电接续账单终点（每租约每表最新 periodEnd） */
  private async findImportedUtilityBillEnds(
    leaseIds: string[],
  ): Promise<Map<string, ImportedReadingBaselines>> {
    const rows = await this.billItems()
      .createQueryBuilder('item')
      .select('bill.leaseId', 'leaseId')
      .addSelect('item.name', 'name')
      .addSelect('MAX(item.periodEnd)', 'periodEnd')
      .innerJoin('item.bill', 'bill')
      .where('bill.leaseId IN (:...leaseIds)', { leaseIds })
      .andWhere('item.category = :category', { category: BillCategory.UTILITY })
      .andWhere('item.name IN (:...names)', { names: UTILITY_ITEM_NAMES })
      .andWhere('bill.status != :void', { void: BillStatus.VOID })
      .groupBy('bill.leaseId')
      .addGroupBy('item.name')
      .getRawMany<{
        leaseId: string;
        name: string;
        periodEnd: Date | string;
      }>();
    const result = new Map<string, ImportedReadingBaselines>();
    for (const row of rows) {
      const kind = row.name === '水费' ? 'water' : 'power';
      const current = result.get(row.leaseId) ?? { water: null, power: null };
      current[kind] = new Date(row.periodEnd);
      result.set(row.leaseId, current);
    }
    return result;
  }

  /**
   * 分页列出可抄表房间任务（ACTIVE 租约房间 + 最新水电读数 + 抄表任务状态），
   * 按抄表紧急程度排序：缺初始读数 > 任务逾期 > 待抄表（近出账日在前）> 本月已抄。
   */
  async listRooms(
    query: ListMeterReadingRoomsQueryDto,
  ): Promise<PaginatedResult<MeterReadingRoomDto>> {
    const { items: leases, total } =
      await this.leaseQueries.findActivePaginated(query);
    const roomIds = [...new Set(leases.map((lease) => lease.roomId))];
    if (roomIds.length === 0) return { items: [], total };

    // 一次取出全部读数按日期倒序，内存中按房间按表计分组，供最新读数与齐全性判断
    const readings = await this.meterReadings().find({
      where: { meter: { roomId: In(roomIds) } },
      relations: { meter: true },
      order: { readingDate: 'DESC' },
    });
    const historyByRoom = new Map<string, Map<MeterType, MeterReading[]>>();
    for (const reading of readings) {
      const roomId = reading.meter?.roomId;
      if (!roomId) continue;
      const byType =
        historyByRoom.get(roomId) ?? new Map<MeterType, MeterReading[]>();
      const list = byType.get(reading.meter.type) ?? [];
      list.push(reading);
      byType.set(reading.meter.type, list);
      historyByRoom.set(roomId, byType);
    }

    const leaseReadingCounts = await this.countReadingsByLease(
      leases.map((lease) => lease.id),
    );
    const importedBaselines =
      await this.resolveImportedReadingBaselines(leases);

    const today = dayjs.utc(businessToday()).startOf('day');
    const items = leases.map((lease) => {
      const roomHistory = historyByRoom.get(lease.roomId);
      const water = roomHistory?.get(MeterType.WATER)?.[0];
      const power = roomHistory?.get(MeterType.POWER)?.[0];
      const nextBillingDate = this.billingEngine.getNextBillingDate(
        lease,
        today.toDate(),
      );
      const readingsReady =
        !!nextBillingDate &&
        (lease.importHandover
          ? this.isImportedRoomReadyForBillingDate(
              lease,
              roomHistory,
              importedBaselines.get(lease.id),
            )
          : this.isRoomReadyForBillingDate(
              lease,
              nextBillingDate,
              roomHistory,
            ));
      const missingInitial =
        !dayjs.utc(lease.startDate).isAfter(today, 'day') &&
        (leaseReadingCounts.get(lease.id) ?? 0) === 0;
      const overdue =
        !!nextBillingDate &&
        !readingsReady &&
        dayjs.utc(nextBillingDate).isBefore(today, 'day');
      return {
        leaseId: lease.id,
        tenantId: lease.tenantId,
        roomId: lease.roomId,
        roomNo: lease.room.roomNo,
        apartmentId: lease.room.apartmentId,
        apartmentName: lease.room.apartment.name,
        lastWaterReadingDate: water?.readingDate ?? null,
        lastWaterValue: water?.value ?? null,
        lastPowerReadingDate: power?.readingDate ?? null,
        lastPowerValue: power?.value ?? null,
        nextBillingDate,
        readingsReady,
        readingStatus: resolveReadingTaskStatus({
          missingInitial,
          overdue,
          ready: readingsReady,
        }),
      };
    });

    items.sort((a, b) => {
      const byStatus =
        readingTaskStatusRank(a.readingStatus) -
        readingTaskStatusRank(b.readingStatus);
      if (byStatus !== 0) return byStatus;
      // 同状态按出账日升序（无出账日排最后），其余保持原顺序
      if (a.nextBillingDate && b.nextBillingDate)
        return dayjs.utc(a.nextBillingDate).diff(dayjs.utc(b.nextBillingDate));
      return a.nextBillingDate ? -1 : b.nextBillingDate ? 1 : 0;
    });
    return { items, total };
  }
}
