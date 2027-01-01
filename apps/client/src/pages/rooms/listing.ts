import type { Room, WorkspaceRoomDto } from '@rental-hub/api-client';
import { roomDisplay } from './status';
import { roomLayout } from './roomFacts';

/** 从结构化户型生成旧房间的初始展示值，单间专属字段由房间编辑页处理。 */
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
