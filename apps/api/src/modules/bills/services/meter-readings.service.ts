import { Injectable, NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Between, DataSource, In } from 'typeorm';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments/meters.service';
import { Room } from '../../apartments/entities/room.entity';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { BillingEngineService } from './billing-engine.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillCategory } from '../entities/bill-item.entity';
import { MeterReading } from '../entities/meter-reading.entity';

dayjs.extend(utc);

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

/** 抄表服务：录入读数、查询、待抄表房间列表（读数统一挂在分表 Meter 上） */
@Injectable()
export class MeterReadingsService {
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
  list(orgId: string, filters: MeterReadingFilters) {
    return this.meterReadings().find({
      where: {
        organizationId: orgId,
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
    });
  }

  /** 录入读数（水电两条），并自动重试完成该房间的待抄表账单 */
  async record(orgId: string, input: RecordMeterReadingInput) {
    const room = await this.rooms().findOne({
      where: { id: input.roomId },
      relations: { apartment: true },
    });
    if (!room || room.apartment.organizationId !== orgId)
      throw new NotFoundException('房间不存在');

    const readingDate = dayjs.utc(input.readingDate).startOf('day').toDate();
    // 读数归属抄表日期内生效的租约（可能为空，如入住前初始读数）
    const lease = await this.leaseQueries.findByRoomOnDate(
      orgId,
      room.id,
      readingDate,
    );

    const waterMeter = await this.metersService.findOrCreateRoomMeter(
      orgId,
      room.id,
      MeterType.WATER,
    );
    const powerMeter = await this.metersService.findOrCreateRoomMeter(
      orgId,
      room.id,
      MeterType.POWER,
    );

    const baseReading = {
      organizationId: orgId,
      leaseId: lease?.id ?? null,
      readingDate,
      note: input.note ?? null,
    };
    const waterReading = await this.meterReadings().save(
      this.meterReadings().create({
        ...baseReading,
        meterId: waterMeter.id,
        value: input.waterValue,
      }),
    );
    const powerReading = await this.meterReadings().save(
      this.meterReadings().create({
        ...baseReading,
        meterId: powerMeter.id,
        value: input.powerValue,
      }),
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
        this.billingEngine.retryBillBilling(orgId, bill.id).catch(() => null),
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

  /** 有待抄表房间的列表（ACTIVE 租约房间及各房间最新水电读数） */
  async listRooms(orgId: string) {
    const leases = await this.leaseQueries.findActive(orgId, {
      room: { apartment: true },
    });
    const roomIds = [...new Set(leases.map((lease) => lease.roomId))];
    if (roomIds.length === 0) return [];

    // 一次取出后按时间倒序，逐房间逐表取第一条即为最新读数
    const readings = await this.meterReadings().find({
      where: { organizationId: orgId, meter: { roomId: In(roomIds) } },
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

    return leases.map((lease) => {
      const roomReadings = latestByRoom.get(lease.roomId);
      const water = roomReadings?.get(MeterType.WATER);
      const power = roomReadings?.get(MeterType.POWER);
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
      };
    });
  }
}
