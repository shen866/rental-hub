import {
  MAX_ROOM_NUMBER,
  type ExistingRoom,
  type RoomCell,
  type RoomMatrix,
} from './room-drafts';

/** 按实际楼层识别房号中的编号；原始房号始终保留用于回显。 */
function locateRoom(room: ExistingRoom) {
  if (typeof room.floor !== 'number' || !Number.isInteger(room.floor))
    return undefined;
  const match = /^(.*?)(\d+)$/.exec(room.roomNo);
  if (!match) return undefined;
  let prefix = match[1];
  const digits = match[2];
  const floorDigits = String(Math.abs(room.floor));
  const includesFloor =
    digits.startsWith(floorDigits) && digits.length > floorDigits.length;
  if (room.floor < 0 && includesFloor && prefix.endsWith('-'))
    prefix = prefix.slice(0, -1);
  const column = Number(
    includesFloor ? digits.slice(floorDigits.length) : digits,
  );
  if (!Number.isSafeInteger(column) || column > MAX_ROOM_NUMBER)
    return undefined;
  return { floor: room.floor, column, prefix };
}

/** 将已有房间放入只读矩阵，无法定位的房间另行完整回显。 */
export function createRoomMatrix(rooms: ExistingRoom[]): RoomMatrix {
  const cells = new Map<string, RoomCell>();
  const prefixes = new Set<string>();
  const unmappedRooms: ExistingRoom[] = [];
  for (const room of rooms) {
    const position = locateRoom(room);
    if (!position) {
      unmappedRooms.push(room);
      continue;
    }
    prefixes.add(position.prefix);
    const key = `${position.floor}:${position.column}`;
    const cell = cells.get(key) ?? {
      floor: position.floor,
      column: position.column,
      existingRooms: [],
    };
    cell.existingRooms?.push(room);
    cells.set(key, cell);
  }
  return {
    cells: [...cells.values()].sort(
      (a, b) => a.floor - b.floor || a.column - b.column,
    ),
    prefix: prefixes.size === 1 ? [...prefixes][0] : '',
    unmappedRooms,
  };
}
