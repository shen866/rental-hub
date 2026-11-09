import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { CreateMeterDto } from './dto/create-meter.dto';
import { ListMetersQueryDto } from './dto/list-meters-query.dto';
import { ApartmentsService } from './apartments.service';
import { Apartment } from './entities/apartment.entity';
import { Meter, MeterScope, MeterType } from './entities/meter.entity';
import { Room } from './entities/room.entity';

/**
 * 表计管理：分表（挂房间）与总表（挂公寓）统一 CRUD；
 * 同时为账单/应付引擎提供「按归属 + 类型解析或按需创建表计」的入口。
 */
/** 自动生成表计编号中随机段的长度 */
const AUTO_CODE_LENGTH = 6;

@Injectable()
export class MetersService {
  constructor(
    @InjectRepository(Meter)
    private readonly metersRepository: Repository<Meter>,
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
    @InjectRepository(Apartment)
    private readonly apartmentsRepository: Repository<Apartment>,
    private readonly apartmentsService: ApartmentsService,
    private readonly dataSource: DataSource,
  ) {}

  private meters(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Meter);
  }

  /** 分页列出公寓下全部表计（总表 + 各房间分表） */
  async listByApartment(
    apartmentId: string,
    query: ListMetersQueryDto,
  ): Promise<PaginatedResult<Meter>> {
    const apartment = await this.apartmentsRepository.findOne({
      where: { id: apartmentId },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    const scope = query.scope
      ? { scope: query.scope }
      : { scope: In([MeterScope.APARTMENT, MeterScope.ROOM]) };
    return paginate(
      this.metersRepository,
      {
        where: [
          { ...scope, apartmentId },
          { ...scope, room: { apartmentId } },
        ],
        relations: { room: true },
        order: { createdAt: 'ASC' },
      },
      query.page,
      query.pageSize,
    );
  }

  /** 创建表计：指定房间即分表挂房间，否则作为总表挂公寓 */
  async create(apartmentId: string, dto: CreateMeterDto): Promise<Meter> {
    const apartment = await this.apartmentsRepository.findOne({
      where: { id: apartmentId },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    await this.apartmentsService.assertApartmentEditable(apartmentId);
    const scope =
      dto.scope ?? (dto.roomId ? MeterScope.ROOM : MeterScope.APARTMENT);

    let roomId: string | null = null;
    if (scope === MeterScope.ROOM) {
      if (!dto.roomId) throw new BadRequestException('分表必须指定房间');
      const room = await this.roomsRepository.findOne({
        where: { id: dto.roomId, apartmentId },
      });
      if (!room) throw new NotFoundException('房间不存在或不属于该公寓');
      if (await this.findRoomMeter(room.id, dto.type))
        throw new BadRequestException('该房间已存在此类型的表计');
      roomId = room.id;
    } else if (await this.findApartmentMeter(apartmentId, dto.type)) {
      throw new BadRequestException('该公寓已存在此类型的表计');
    }

    return this.metersRepository.save(
      this.metersRepository.create({
        scope,
        type: dto.type,
        roomId,
        apartmentId: scope === MeterScope.APARTMENT ? apartmentId : null,
        code: dto.code ?? this.autoCode(scope, dto.type),
        initialValue: dto.initialValue ?? 0,
      }),
    );
  }

  /** 删除表计（软删） */
  async remove(apartmentId: string, meterId: string): Promise<void> {
    const meter = await this.metersRepository.findOne({
      where: [
        { id: meterId, apartmentId },
        { id: meterId, room: { apartmentId } },
      ],
    });
    if (!meter) throw new NotFoundException('表计不存在');
    await this.apartmentsService.assertApartmentEditable(apartmentId);
    await this.metersRepository.softDelete(meter.id);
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
        code: this.autoCode(MeterScope.ROOM, type),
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
