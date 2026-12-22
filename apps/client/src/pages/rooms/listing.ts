import { type Room, type WorkspaceRoomDto } from '@rental-hub/api-client';
import { roomDisplay } from './status';
import { roomLayout } from './useInventory';

/** 从结构化户型生成旧房间的初始展示值，原始房间编号和设施不参与挂牌修改。 */
export function listing(room: WorkspaceRoomDto, profile: Room) {
  return {
    id: room.roomId,
    no: room.roomNo,
    floor: room.floor,
    ...roomDisplay(room.days[0]),
    layout: roomLayout(profile),
    area: profile.area,
    direction: profile.direction,
    asking: profile.targetRent,
  };
}
