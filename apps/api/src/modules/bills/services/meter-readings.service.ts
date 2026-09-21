import {
  businessDateStart,
  monthKeyOf,
  parseMonthKey,
} from '../../../common/utils/date.util';
import { findTenancyReadingAtMonthInList } from '../../../common/utils/meter-readings';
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
import {
  MeterReadingResponseDto,
  toMeterReadingResponse,
} from '../dto/meter-reading-response.dto';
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
import { BillCategory } from '../entities/bill-item.entity';
import { MeterReading } from '../entities/meter-reading.entity';

dayjs.extend(utc);

/** 抄表查询条件 */
export type MeterReadingFilters = {
  roomId?: string;
  apartmentId?: string;
  masterLeaseId?: string;
  meterType?: MeterType;
  startMonth?: string;
  endMonth?: string;
};

/** 录入抄表入参（每表计每租约每月一条） */
export type RecordMeterReadingInput = {
  roomId: string;
  /** 读数归属月份（YYYY-MM，可提前录入下月） */
  month: string;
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

  /** 按条件查询抄表记录（扁平化公寓/房间/月份归属，便于直接展示） */
  async list(
    filters: MeterReadingFilters,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<MeterReadingResponseDto>> {
    const result = await paginate(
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
          ...(filters.startMonth || filters.endMonth
            ? {
                month: Between(
                  parseMonthKey(filters.startMonth ?? '1970-01'),
                  parseMonthKey(filters.endMonth ?? '9999-12'),
                ),
              }
            : {}),
        },
        relations: {
          meter: { room: { apartment: true }, apartment: true },
          lease: true,
        },
        order: { month: 'DESC', createdAt: 'DESC' },
      },
      page,
      pageSize,
    );
    return {
      ...result,
      items: result.items.map(toMeterReadingResponse),
    };
  }

  /** 录入读数（水电两条），并自动重试完成该房间的待抄表账单 */
  async record(input: RecordMeterReadingInput) {
    const room = await this.rooms().findOne({
      where: { id: input.roomId },
      relations: { apartment: true },
    });
    if (!room) throw new NotFoundException('房间不存在');

    const month = parseMonthKey(input.month);
    // 读数归属录入时刻生效的租约（可能为空，如房间空闲）
    const lease = await this.leaseQueries.findByRoomOnDate(
      room.id,
      businessDateStart(),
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
      month,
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

    // 抄表后立即推进该租约出账（幂等）：读数补齐后，此前因「未完成抄表」未能出账的
    // 账单从这里自动续出（统一口径下水电随周期账单出账），不等每日定时任务
    if (lease)
      await this.billingEngine.billUpTo(lease.id).catch((error: unknown) => {
        this.logger.warn(`租约 ${lease.id} 抄表后推进出账失败`, error as Error);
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
   * 更正房间分表读数（限改表盘读数/归属月份）：留痕后重算该房间受影响账单，
   * 已收款或已退租结算的账单同样重算并回写状态，不按账单状态阻断。
   */
  async correct(
    readingId: string,
    input: CorrectMeterReadingDto,
    userId: string,
  ): Promise<CorrectMeterReadingResultDto> {
    if (input.value === undefined && input.month === undefined)
      throw new BadRequestException('请至少修改读数或月份');

    const target = await this.meterReadings().findOne({
      where: { id: readingId },
      relations: { meter: true },
    });
    if (!target) throw new NotFoundException('抄表读数不存在');
    if (target.masterLeaseId || !target.meter?.roomId)
      throw new BadRequestException('仅房间分表读数支持更正');
    const roomId = target.meter.roomId;

    return this.dataSource.transaction(async (manager) => {
      await lockRoomMeters(manager, roomId);
      const reading = await correctMeterReading(manager, readingId, {
        value: input.value,
        month: input.month ? parseMonthKey(input.month) : undefined,
        reason: input.reason,
        userId,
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

  /**
   * 判断本月是否已抄：每块按表计费的表都已有归属当月的本租约读数
   * （导入租约含租计费的表自动满足），与下次出账日无关。
   */
  private hasCurrentMonthReadings(
    lease: Lease,
    roomHistory: Map<MeterType, MeterReading[]> | undefined,
    today: Date,
  ): boolean {
    const tenancy = { leaseId: lease.id };
    return (['water', 'power'] as const).every((kind) => {
      if (
        lease.importHandover &&
        lease.importHandover[`${kind}BillingMode`] !== 'METERED'
      )
        return true;
      const type = kind === 'water' ? MeterType.WATER : MeterType.POWER;
      return !!findTenancyReadingAtMonthInList(
        roomHistory?.get(type),
        today,
        tenancy,
      );
    });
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

    // 一次取出全部读数按月份倒序，内存中按房间按表计分组，供最新读数与齐全性判断
    const readings = await this.meterReadings().find({
      where: { meter: { roomId: In(roomIds) } },
      relations: { meter: true },
      order: { month: 'DESC', createdAt: 'DESC' },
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

    const today = dayjs.utc(businessDateStart()).startOf('day');
    const items = leases.map((lease) => {
      const roomHistory = historyByRoom.get(lease.roomId);
      // 最新读数限本租约归属（同月换租客时各租约看各自的链）
      const water =
        roomHistory
          ?.get(MeterType.WATER)
          ?.find((reading) => reading.leaseId === lease.id) ?? null;
      const power =
        roomHistory
          ?.get(MeterType.POWER)
          ?.find((reading) => reading.leaseId === lease.id) ?? null;
      // 待出账日取出账游标：已出账的周期日游标已越过，不会留在近期误导倒计时
      const nextBillingDate = this.billingEngine.getPendingBillingDate(lease);
      const readingsReady = this.hasCurrentMonthReadings(
        lease,
        roomHistory,
        today.toDate(),
      );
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
        startDate: lease.startDate,
        lastWaterMonth: water ? monthKeyOf(water.month) : null,
        lastWaterRecordedAt: water?.createdAt ?? null,
        lastWaterValue: water?.value ?? null,
        lastPowerMonth: power ? monthKeyOf(power.month) : null,
        lastPowerRecordedAt: power?.createdAt ?? null,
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
