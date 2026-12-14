import { MeterReading } from './entities/meter-reading.entity';
import { saveMeterReading } from './utils/save-meter-reading';
import { monthOf } from '../../common/utils/date.util';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Meter, MeterType } from './entities/meter.entity';

/** 自动生成表计编号中随机段的长度 */
const AUTO_CODE_LENGTH = 6;

/** 为抄表和计费自动解析、创建内部水电表记录。 */
@Injectable()
export class MetersService {
  constructor(private readonly dataSource: DataSource) {}

  /** 按房间 + 类型查分表 */
  findRoomMeter(
    roomId: string,
    type: MeterType,
    manager?: EntityManager,
  ): Promise<Meter | null> {
    return this.meters(manager).findOne({
      where: { roomId, type },
    });
  }

  /** 解析房间分表，不存在则按需创建（ON CONFLICT 兜底并发首建，保证抄表/出账链路不中断） */
  async findOrCreateRoomMeter(
    roomId: string,
    type: MeterType,
    manager?: EntityManager,
    code?: string,
  ): Promise<Meter> {
    const existing = await this.findRoomMeter(roomId, type, manager);
    if (existing) return existing;
    const meters = this.meters(manager);
    await meters
      .createQueryBuilder()
      .insert()
      .into(Meter)
      .values({
        type,
        roomId,
        apartmentId: null,
        code: code ?? this.autoCode(type),
      })
      // 唯一索引冲突（并发首建）时忽略，随后重查必然命中
      .orIgnore()
      .execute();
    return meters.findOneByOrFail({ roomId, type });
  }

  /** 写入租约的初始水电读数（month 为起租日所在月）；未提供的读数跳过 */
  async saveInitialReadings(
    lease: { id: string; startDate: Date; roomId: string },
    waterValue?: number,
    powerValue?: number,
    manager?: EntityManager,
  ): Promise<void> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.saveInitialReadings(lease, waterValue, powerValue, transaction),
      );
    const month = monthOf(lease.startDate);
    const base = {
      leaseId: lease.id,
      month,
    };
    if (waterValue !== undefined) {
      const meter = await this.findOrCreateRoomMeter(
        lease.roomId,
        MeterType.WATER,
        manager,
      );
      await saveMeterReading(manager, {
        ...base,
        meterId: meter.id,
        value: waterValue,
      });
    }
    if (powerValue !== undefined) {
      const meter = await this.findOrCreateRoomMeter(
        lease.roomId,
        MeterType.POWER,
        manager,
      );
      await saveMeterReading(manager, {
        ...base,
        meterId: meter.id,
        value: powerValue,
      });
    }
  }

  async moveInitialReadings(
    manager: EntityManager,
    leaseId: string,
    start: Date,
  ) {
    await manager
      .getRepository(MeterReading)
      .update({ leaseId }, { month: monthOf(start) });
  }
  private meters(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Meter);
  }

  private autoCode(type: MeterType): string {
    const rand = Math.random()
      .toString(36)
      .slice(2, 2 + AUTO_CODE_LENGTH)
      .toUpperCase();
    return `RM-${type}-${rand}`;
  }
}
