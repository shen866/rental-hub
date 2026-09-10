import { MeterTransitionDto } from '../dto/meter-transition.dto';
import {
  MeterReadingBatchItemResultDto,
  RecordMeterReadingsBatchDto,
} from '../dto/record-meter-readings-batch.dto';
import { ListMeterReadingRoomsQueryDto } from '../dto/list-meter-reading-rooms-query.dto';
import { MeterReadingRoomDto } from '../dto/meter-reading-room.dto';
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
  startDate?: string;
  endDate?: string;
};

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

/** 抄表预告窗口：出账日前 3 天（设计-出账日对齐与抄表预告 v0.1） */
const UPCOMING_BILLING_PREVIEW_DAYS = 3;

/** 抄表服务：录入读数、查询、待抄表房间列表（读数统一挂在分表 Meter 上） */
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

  /** 分页列出待抄表房间（ACTIVE 租约房间及各房间最新水电读数 + 下次出账日预告） */
  async listRooms(
    query: ListMeterReadingRoomsQueryDto,
  ): Promise<PaginatedResult<MeterReadingRoomDto>> {
    const { items: leases, total } =
      await this.leaseQueries.findActivePaginated(query);
    const roomIds = [...new Set(leases.map((lease) => lease.roomId))];
    if (roomIds.length === 0) return { items: [], total };

    // 一次取出后按时间倒序，逐房间逐表取第一条即为最新读数
    const readings = await this.meterReadings().find({
      where: { meter: { roomId: In(roomIds) } },
      relations: { meter: true },
      order: { readingDate: 'DESC' },
    });
    const latestByRoom = new Map<string, Map<MeterType, MeterReading>>();
    for (const reading of readings) {
      const roomId = reading.meter?.roomId;
      if (!roomId) continue;
      const byType =
        latestByRoom.get(roomId) ?? new Map<MeterType, MeterReading>();
      if (!byType.has(reading.meter.type))
        byType.set(reading.meter.type, reading);
      latestByRoom.set(roomId, byType);
    }

    const today = dayjs.utc().startOf('day');
    const previewEnd = today.add(UPCOMING_BILLING_PREVIEW_DAYS, 'day');
    const items = await Promise.all(
      leases.map(async (lease) => {
        const roomReadings = latestByRoom.get(lease.roomId);
        const water = roomReadings?.get(MeterType.WATER);
        const power = roomReadings?.get(MeterType.POWER);
        const nextBillingDate = this.billingEngine.getNextBillingDate(
          lease,
          today.toDate(),
        );
        const upcoming =
          !!nextBillingDate &&
          !dayjs.utc(nextBillingDate).isAfter(previewEnd, 'day');
        // 仅预告窗口内的房间才查读数齐全性（每期多次读表查询，避免全量开销）
        const readingsReady = upcoming
          ? await this.billingEngine.hasCompleteReadingsForBillingDate(
              lease,
              nextBillingDate,
            )
          : false;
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
          upcoming,
          readingsReady,
        };
      }),
    );
    return { items, total };
  }
}
