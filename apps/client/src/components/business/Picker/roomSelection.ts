import type { WorkspaceRoomDto } from '@rental-hub/api-client';

export function floorName(floor: string) {
  return floor === '未分层' ? floor : floor + ' 层';
}

export function roomCaption(
  apartment: string,
  room: Pick<WorkspaceRoomDto, 'floor' | 'roomNo'>,
) {
  return [
    apartment,
    floorName(String(room.floor ?? '未分层')),
    room.roomNo,
  ].join(' · ');
}

/** 按真实楼层从高到低，未分层固定放在最后。 */
export function compareFloors(a: string, b: string) {
  if (a === b) return 0;
  if (a === '未分层') return 1;
  if (b === '未分层') return -1;
  return Number(b) - Number(a);
}
