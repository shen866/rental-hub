import { Injectable } from '@nestjs/common';
import { MasterLeaseQueryService } from '../master-leases';
import { ApartmentsService } from '../apartments';
import { RoomsService } from './rooms.service';
@Injectable()
export class RentalPropertiesService {
  constructor(
    private readonly masters: MasterLeaseQueryService,
    private readonly apartments: ApartmentsService,
    private readonly rooms: RoomsService,
  ) {}
  /** 根据房东查看权限补齐当前承包合同的联系人。 */
  async getApartment(id: string, includeLandlord: boolean) {
    const apartment = await this.apartments.getById(id);
    if (includeLandlord && apartment.currentMasterLeaseId) {
      const lease = await this.masters.landlordContact(
        apartment.currentMasterLeaseId,
      );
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
