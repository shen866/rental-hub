import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Meter, MeterScope, MeterType } from './entities/meter.entity';

/** 自动生成表计编号中随机段的长度 */
const AUTO_CODE_LENGTH = 6;

/** 为抄表和计费自动解析、创建内部水电表记录。 */
@Injectable()
export class MetersService {
  constructor(private readonly dataSource: DataSource) {}

  private meters(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Meter);
  }

  /** 按房间 + 类型查分表 */
  findRoomMeter(
    roomId: string,
    type: MeterType,
    manager?: EntityManager,
  ): Promise<Meter | null> {
    return this.meters(manager).findOne({
      where: { scope: MeterScope.ROOM, roomId, type },
    });
  }

  /** 按公寓 + 类型查总表 */
  findApartmentMeter(
    apartmentId: string,
    type: MeterType,
    manager?: EntityManager,
  ): Promise<Meter | null> {
    return this.meters(manager).findOne({
      where: { scope: MeterScope.APARTMENT, apartmentId, type },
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
        scope: MeterScope.ROOM,
        type,
        roomId,
        apartmentId: null,
        code: code ?? this.autoCode(MeterScope.ROOM, type),
        initialValue: 0,
      })
      // 唯一索引冲突（并发首建）时忽略，随后重查必然命中
      .orIgnore()
      .execute();
    return meters.findOneByOrFail({ scope: MeterScope.ROOM, roomId, type });
  }

  /** 解析公寓总表，不存在则按需创建 */
  async findOrCreateApartmentMeter(
    apartmentId: string,
    type: MeterType,
    manager?: EntityManager,
  ): Promise<Meter> {
    const existing = await this.findApartmentMeter(apartmentId, type, manager);
    if (existing) return existing;
    const meters = this.meters(manager);
    await meters
      .createQueryBuilder()
      .insert()
      .into(Meter)
      .values({
        scope: MeterScope.APARTMENT,
        type,
        roomId: null,
        apartmentId,
        code: this.autoCode(MeterScope.APARTMENT, type),
        initialValue: 0,
      })
      .orIgnore()
      .execute();
    return meters.findOneByOrFail({
      scope: MeterScope.APARTMENT,
      apartmentId,
      type,
    });
  }

  private autoCode(scope: MeterScope, type: MeterType): string {
    const rand = Math.random()
      .toString(36)
      .slice(2, 2 + AUTO_CODE_LENGTH)
      .toUpperCase();
    return `${scope === MeterScope.ROOM ? 'RM' : 'APT'}-${type}-${rand}`;
  }
}
