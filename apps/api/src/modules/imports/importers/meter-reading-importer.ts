import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Meter, MeterType } from '../../apartments/entities/meter.entity';
import { Room } from '../../apartments/entities/room.entity';
import { MetersService } from '../../apartments';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { saveMeterReading } from '../../bills';
import { HistoryReadingCommand } from '../types/history-row.type';
import { dateKeyOf } from '../validators/history-row.validator';
import { ImportContext, ImportStats } from './import-context.model';

@Injectable()
export class MeterReadingImporter {
  constructor(private readonly metersService: MetersService) {}

  /** 逐条写入抄表记录：分表按需创建，meterId+readingDate 幂等（存在则更新读数/备注） */
  async importReadings(
    manager: EntityManager,
    context: ImportContext,
    readings: HistoryReadingCommand[],
    stats: ImportStats,
  ): Promise<void> {
    for (const reading of readings) {
      const room = this.resolveRoom(context, reading);
      const leaseId = this.findLeaseIdAt(context, room.id, reading.readingDate);
      if (reading.waterValue !== undefined) {
        const meter = await this.resolveMeter(
          manager,
          context,
          room.id,
          MeterType.WATER,
          stats,
        );
        await this.upsertReading(
          manager,
          meter.id,
          leaseId,
          reading.readingDate,
          reading.waterValue,
          reading.note,
          stats,
        );
      }
      if (reading.powerValue !== undefined) {
        const meter = await this.resolveMeter(
          manager,
          context,
          room.id,
          MeterType.POWER,
          stats,
        );
        await this.upsertReading(
          manager,
          meter.id,
          leaseId,
          reading.readingDate,
          reading.powerValue,
          reading.note,
          stats,
        );
      }
    }
  }

  /** 定位抄表行对应房间（租约阶段已创建，必存在） */
  private resolveRoom(
    context: ImportContext,
    reading: HistoryReadingCommand,
  ): Room {
    const apartment = context.apartments.get(
      reading.apartmentName.toLowerCase(),
    )!;
    const room = context.rooms.get(`${apartment.id}|${reading.roomNo}`);
    if (!room) {
      throw new BadRequestException(
        `房间「${reading.apartmentName}/${reading.roomNo}」未在租约台账中出现`,
      );
    }
    return room;
  }

  /**
   * 抄表日期落入的租约（同房间按日期匹配），无则 null。
   * 结束日之后的读数：最新一段租约（keeper）到期自动续租转不定期，续租期读数归属 keeper。
   */
  private findLeaseIdAt(
    context: ImportContext,
    roomId: string,
    readingDate: Date,
  ): string | null {
    const dateKey = dateKeyOf(readingDate);
    const entries = context.entries.filter((e) => e.lease.roomId === roomId);
    const within = entries.find(
      (e) =>
        dateKeyOf(e.command.startDate) <= dateKey &&
        dateKey <= dateKeyOf(e.command.endDate),
    );
    if (within) return within.lease.id;

    const keeper = [...entries].sort(
      (a, b) => a.command.startDate.getTime() - b.command.startDate.getTime(),
    )[entries.length - 1];
    if (!keeper) return null;
    const keeperEnd = dateKeyOf(keeper.command.endDate);
    const keeperStart = dateKeyOf(keeper.command.startDate);
    if (dateKey > keeperEnd && dateKey >= keeperStart) {
      return keeper.lease.id;
    }
    return null;
  }

  /** 解析房间分表，不存在则按需创建 */
  private async resolveMeter(
    manager: EntityManager,
    context: ImportContext,
    roomId: string,
    type: MeterType,
    stats: ImportStats,
  ): Promise<Meter> {
    const key = `${roomId}|${type}`;
    const cached = context.meters.get(key);
    if (cached) return cached;
    const existing = await this.metersService.findRoomMeter(
      roomId,
      type,
      manager,
    );
    const meter =
      existing ??
      (await this.metersService.findOrCreateRoomMeter(roomId, type, manager));
    if (!existing) stats.meters += 1;
    context.meters.set(key, meter);
    return meter;
  }

  /** 抄表记录幂等导入：相同读数复用，冲突拒绝覆盖 */
  private async upsertReading(
    manager: EntityManager,
    meterId: string,
    leaseId: string | null,
    readingDate: Date,
    value: number,
    note: string | undefined,
    stats: ImportStats,
  ): Promise<void> {
    const repo = manager.getRepository(MeterReading);
    const existing = await repo.findOne({ where: { meterId, readingDate } });
    await saveMeterReading(manager, {
      meterId,
      leaseId,
      readingDate,
      value,
      note: note ?? null,
    });
    if (!existing) stats.meterReadings += 1;
  }
}
