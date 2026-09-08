import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import { ApartmentsService } from './apartments.service';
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

  /** 列出房间（含所属公寓） */
  async list(): Promise<Room[]> {
    return this.roomsRepository.find({
      where: [{ importBatchId: IsNull() }, { managedAt: Not(IsNull()) }],
      relations: { apartment: true },
      order: { createdAt: 'DESC' },
    });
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
