import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApartmentsService, ListApartmentsQueryDto } from '../apartments';
import { RoomsService } from './rooms.service';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
@Injectable()
export class RentalPropertiesService {
  constructor(
    private readonly db: DataSource,
    private readonly apartments: ApartmentsService,
    private readonly rooms: RoomsService,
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
}
