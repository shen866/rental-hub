import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Between, DataSource, In } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { paginate } from '../../../common/utils/paginate';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments/meters.service';
import { Room } from '../../apartments/entities/room.entity';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { BillingEngineService } from './billing-engine.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillCategory } from '../entities/bill-item.entity';
import { MeterReading } from '../entities/meter-reading.entity';

dayjs.extend(utc);

/** 日期筛选缺省下界（未指定开始日期时取足够早的日期） */
const MIN_DATE = '1970-01-01';
/** 日期筛选缺省上界（未指定结束日期时取足够晚的日期） */
const MAX_DATE = '9999-12-31';

/** 抄表查询条件 */
export type MeterReadingFilters = {
  roomId?: string;
  apartmentId?: string;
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
                  dayjs.utc(filters.startDate ?? MIN_DATE).toDate(),
                  dayjs.utc(filters.endDate ?? MAX_DATE).toDate(),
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

    const { waterReading, powerReading } = await this.saveRoomReadings(
      room.id,
      lease?.id ?? null,
      input,
      readingDate,
    );
    const retry = await this.retryPendingUtilityBills(room.id);

    return { waterReading, powerReading, lease, room, ...retry };
  }

  /** 保存房间水/电两条读数（读数统一挂在分表 Meter 上） */
  private async saveRoomReadings(
    roomId: string,
    leaseId: string | null,
    input: RecordMeterReadingInput,
    readingDate: Date,
  ): Promise<{ waterReading: MeterReading; powerReading: MeterReading }> {
    const waterMeter = await this.metersService.findOrCreateRoomMeter(
      roomId,
      MeterType.WATER,
    );
    const powerMeter = await this.metersService.findOrCreateRoomMeter(
      roomId,
      MeterType.POWER,
    );
    const baseReading = { leaseId, readingDate, note: input.note ?? null };
    const saveOne = (meterId: string, value: number) =>
      this.meterReadings().save(
        this.meterReadings().create({ ...baseReading, meterId, value }),
      );
    return {
      waterReading: await saveOne(waterMeter.id, input.waterValue),
      powerReading: await saveOne(powerMeter.id, input.powerValue),
    };
  }

  /** 重试该房间水电金额为 0 的未结清账单，返回账单数与重试完成的账单 id */
  private async retryPendingUtilityBills(roomId: string) {
    const pendingBills = await this.bills().find({
      where: {
        lease: { roomId },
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
      pendingBillCount: pendingBills.length,
      completedBillIds: retried
        .filter((bill): bill is Bill => !!bill)
        .map((bill) => bill.id),
    };
  }

  /** 有待抄表房间的列表（ACTIVE 租约房间及各房间最新水电读数 + 下次出账日预告） */
  async listRooms() {
    const leases = await this.leaseQueries.findActive({
      room: { apartment: true },
    });
    const roomIds = [...new Set(leases.map((lease) => lease.roomId))];
    if (roomIds.length === 0) return [];
    const latestByRoom = await this.latestReadingsByRoom(roomIds);

    const today = dayjs.utc().startOf('day');
    const previewEnd = today.add(UPCOMING_BILLING_PREVIEW_DAYS, 'day');
    return Promise.all(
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
  }

  /** 按房间分组取每个房间水/电表的最新一条读数 */
  private async latestReadingsByRoom(
    roomIds: string[],
  ): Promise<Map<string, Map<MeterType, MeterReading>>> {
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
    return latestByRoom;
  }
}
