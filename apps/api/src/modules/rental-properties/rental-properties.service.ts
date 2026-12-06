import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApartmentsService, ListApartmentsQueryDto } from '../apartments';
import { RoomsService } from './rooms.service';
import { RoomLifecycleService } from './room-lifecycle.service';
import { RoomStatus } from '../apartments/entities/room.entity';
import { Lease } from '../leases/entities/lease.entity';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
@Injectable()
export class RentalPropertiesService {
  constructor(
    private readonly db: DataSource,
    private readonly apartments: ApartmentsService,
    private readonly rooms: RoomsService,
    private readonly roomLifecycle: RoomLifecycleService,
  ) {}
  /** 一次读出本页公寓内的预订标记，保留分页顺序。 */
  async listApartments(query: ListApartmentsQueryDto) {
    const page = await this.apartments.list(query);
    const rooms = await this.rooms.withBookingFlags(
      page.items.flatMap((a) => a.rooms ?? []),
    );
    const byId = new Map(rooms.map((r) => [r.id, r]));
    return {
      ...page,
      items: page.items.map((a) => ({
        ...a,
        rooms: a.rooms.map((r) => byId.get(r.id)!),
      })),
    };
  }
  /** 根据房东查看权限补齐当前承包合同的联系人。 */
  async getApartment(id: string, includeLandlord: boolean) {
    const apartment = await this.apartments.getById(id);
    if (includeLandlord && apartment.currentMasterLeaseId) {
      const lease = await this.db.manager.findOne(MasterLease, {
        where: { id: apartment.currentMasterLeaseId },
        relations: { landlord: true },
        select: { id: true, landlord: { id: true, name: true, phone: true } },
      });
      if (lease?.landlord)
        apartment.landlordContact = {
          id: lease.landlord.id,
          name: lease.landlord.name,
          phone: lease.landlord.phone,
        };
    }
    apartment.rooms = await this.rooms.withBookingFlags(apartment.rooms);
    return apartment;
  }
  /** 仍有租约占用的公寓须先办理退租。 */
  async removeApartment(id: string) {
    const apartment = await this.apartments.getById(id);
    if (apartment.currentMasterLeaseId)
      throw new BadRequestException('公寓仍有关联的当前承包合同，不能归档');
    const activeLeases = await this.db.getRepository(Lease).count({
      where: {
        room: { apartmentId: id },
        occupiesRoom: true,
      },
    });
    if (activeLeases > 0) {
      throw new BadRequestException('公寓内存在生效中的租约，无法删除');
    }
    await this.apartments.archive(id);
  }
  /** 删除未使用单元后重算分摊；有待首款或生效租约时禁止删除。 */
  async removeRoom(roomId: string): Promise<void> {
    const room = await this.rooms.getById(roomId);
    await this.apartments.assertApartmentEditable(room.apartmentId);
    await this.db.transaction(async (manager) => {
      const current = await this.roomLifecycle.lockRoom(manager, roomId);
      const activeLeases = await manager.getRepository(Lease).count({
        where: { roomId, occupiesRoom: true },
      });
      if (activeLeases > 0 || current.status === RoomStatus.PENDING_MOVE_OUT)
        throw new BadRequestException('该房间存在待首款或生效租约，无法删除');
      await this.roomLifecycle.assertNoPaidBooking(manager, roomId);
      await this.rooms.archive(manager, roomId);
      await this.roomLifecycle.recalculateCostShares(manager, room.apartmentId);
    });
  }
}
