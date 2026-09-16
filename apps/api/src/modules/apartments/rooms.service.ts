import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, IsNull, Not, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate, resolvePagination } from '../../common/utils/paginate';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import { ApartmentsService } from './apartments.service';
import {
  ListRoomOptionsQueryDto,
  RoomOptionDto,
} from './dto/list-room-options-query.dto';
import { ListRoomsQueryDto } from './dto/list-rooms-query.dto';
import { Room, RoomStatus } from './entities/room.entity';

/** 房间管理 */
@Injectable()
export class RoomsService {
  constructor(
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    private readonly apartmentsService: ApartmentsService,
  ) {}

  /** 分页列出房间（含所属公寓） */
  async list(query: ListRoomsQueryDto): Promise<PaginatedResult<Room>> {
    const where: FindOptionsWhere<Room>[] = [
      { importBatchId: IsNull() },
      { managedAt: Not(IsNull()) },
    ].map((visibility) => ({
      ...visibility,
      ...(query.apartmentId ? { apartmentId: query.apartmentId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.keyword ? { roomNo: ILike(`%${query.keyword}%`) } : {}),
    }));
    return paginate(
      this.roomsRepository,
      { where, relations: { apartment: true }, order: { createdAt: 'DESC' } },
      query.page,
      query.pageSize,
    );
  }

  /** 房间字典（下拉框/筛选器用，含所属公寓，分页） */
  async listOptions(
    query: ListRoomOptionsQueryDto,
  ): Promise<PaginatedResult<RoomOptionDto>> {
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    const qb = this.roomsRepository
      .createQueryBuilder('room')
      .innerJoinAndSelect('room.apartment', 'apartment')
      // 可见房间：非导入创建，或导入后已确认纳入管理（等价于「导入未确认」的取反）
      .where('(room."importBatchId" IS NULL OR room."managedAt" IS NOT NULL)')
      // join+分页时 TypeORM 会把 ORDER BY 表达式映射进 distinct 子查询，此处必须用属性名，原生列名会生成非法 SQL
      .orderBy('room.createdAt', 'DESC');
    if (query.apartmentId) {
      qb.andWhere('room."apartmentId" = :apartmentId', {
        apartmentId: query.apartmentId,
      });
    }
    if (query.status) {
      qb.andWhere('room.status = :status', { status: query.status });
    }
    if (query.keyword) {
      qb.andWhere('room."roomNo" ILIKE :roomNo', {
        roomNo: `%${query.keyword}%`,
      });
    }
    const [rooms, total] = await qb.skip(skip).take(take).getManyAndCount();
    return {
      total,
      items: rooms.map((room) => ({
        id: room.id,
        roomNo: room.roomNo,
        status: room.status,
        apartmentId: room.apartmentId,
        apartmentName: room.apartment?.name ?? '',
        floor: room.floor ?? null,
        area: room.area ?? null,
        targetRent: room.targetRent ?? null,
      })),
    };
  }

  /** 按 ID 获取房间 */
  async getById(roomId: string): Promise<Room> {
    const room = await this.roomsRepository.findOne({
      where: [
        { id: roomId, importBatchId: IsNull() },
        { id: roomId, managedAt: Not(IsNull()) },
      ],
      relations: { apartment: true },
    });
    if (!room) throw new NotFoundException('房间不存在');
    return room;
  }

  /** 批量创建房间：输入内按房间号去重，已存在的房间号跳过 */
  async batchCreate(
    apartmentId: string,
    rooms: Array<Partial<Room>>,
  ): Promise<Room[]> {
    await this.apartmentsService.assertApartmentEditable(apartmentId);

    const deduped = rooms.filter(
      (room, index) =>
        rooms.findIndex((item) => item.roomNo === room.roomNo) === index,
    );
    const existing = await this.roomsRepository.find({
      where: {
        apartmentId,
        roomNo: In(deduped.map((room) => room.roomNo as string)),
      },
    });
    const existingNos = new Set(existing.map((room) => room.roomNo));
    const toCreate = deduped.filter(
      (room) => !existingNos.has(room.roomNo as string),
    );
    if (toCreate.length === 0) return [];

    return this.roomsRepository.save(
      this.roomsRepository.create(
        toCreate.map((room) => ({ ...room, apartmentId })),
      ),
    );
  }

  /** 更新房间；已租房间不能直接改为空置（需走退租流程） */
  async update(roomId: string, data: Partial<Room>): Promise<void> {
    const room = await this.getById(roomId);
    await this.apartmentsService.assertApartmentEditable(room.apartmentId);
    if (
      room.status === RoomStatus.OCCUPIED &&
      data.status === RoomStatus.VACANT
    ) {
      throw new BadRequestException('已租房间不能直接改为空置，请先办理退租');
    }
    if (data.roomNo && data.roomNo !== room.roomNo) {
      const duplicates = await this.roomsRepository.count({
        where: { apartmentId: room.apartmentId, roomNo: data.roomNo },
      });
      if (duplicates > 0) throw new ConflictException('房间号已存在');
    }
    await this.roomsRepository.update(roomId, data);
  }

  /** 删除房间（软删）；存在生效租约时拒绝 */
  async remove(roomId: string): Promise<void> {
    const room = await this.getById(roomId);
    await this.apartmentsService.assertApartmentEditable(room.apartmentId);
    const activeLeases = await this.leasesRepository.count({
      where: { roomId, status: LeaseStatus.ACTIVE },
    });
    if (activeLeases > 0) {
      throw new BadRequestException('该房间存在生效中的租约，无法删除');
    }
    await this.roomsRepository.softDelete(roomId);
  }
}
