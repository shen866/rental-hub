import { Tenant } from '../entities/tenant.entity';

/** 租客当前占用的房间摘要 */
export class TenantCurrentRoomDto {
  id: string;
  roomNo: string;
  apartmentName: string;
}

/** 租客列表档案及当前居住房间 */
export class TenantListItemDto extends Tenant {
  currentRooms: TenantCurrentRoomDto[];
}
