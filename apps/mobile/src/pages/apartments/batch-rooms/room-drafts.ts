import type { BatchRoomItemDto, Room } from '@rental-hub/api-client';

export const MAX_BATCH_ROOMS = 200;
export const MAX_FLOOR = 999;
export const MAX_ROOM_NUMBER = 9999;
export const ROOM_NUMBER_WIDTH = 2;
export type RoomDetails = Pick<
  BatchRoomItemDto,
  'layout' | 'area' | 'targetRent'
>;
export type ExistingRoom = Pick<
  Room,
  'id' | 'roomNo' | 'floor' | 'layout' | 'area' | 'targetRent'
>;
export type MatrixRoomTarget =
  { kind: 'draft'; cell: RoomCell } | { kind: 'existing'; room: ExistingRoom };
export type RoomCell = RoomDetails & {
  floor: number;
  column: number;
  existingRooms?: ExistingRoom[];
};
export type RoomMatrix = {
  cells: RoomCell[];
  prefix: string;
  unmappedRooms: ExistingRoom[];
};

/** 从实际房间提取有序行列，保留稀疏矩阵中的空白位置。 */
export function getMatrixAxes(matrix: RoomMatrix) {
  return {
    floors: [
      ...new Set([
        ...matrix.cells.map((cell) => cell.floor),
        ...matrix.unmappedRooms.flatMap((room) =>
          typeof room.floor === 'number' ? [room.floor] : [],
        ),
      ]),
    ].sort((a, b) => a - b),
    columns: [...new Set(matrix.cells.map((cell) => cell.column))].sort(
      (a, b) => a - b,
    ),
  };
}

export function formatRoomNumber(
  matrix: RoomMatrix,
  floor: number,
  column: number,
) {
  return `${matrix.prefix.trim()}${floor}${String(column).padStart(ROOM_NUMBER_WIDTH, '0')}`;
}

export function toRoomDrafts(matrix: RoomMatrix): BatchRoomItemDto[] {
  return matrix.cells
    .filter((cell) => !cell.existingRooms?.length)
    .map(({ floor, column, layout, area, targetRent }) => ({
      ...(layout !== undefined ? { layout } : {}),
      ...(area !== undefined ? { area } : {}),
      ...(targetRent !== undefined ? { targetRent } : {}),
      roomNo: formatRoomNumber(matrix, floor, column),
      floor,
    }));
}

/** 累加选中的楼层与编号组合，保留原房间并避免重复。 */
export function addMatrixRooms(
  matrix: RoomMatrix,
  floors: number[],
  columns: number[],
): RoomMatrix {
  const cells = new Map(
    matrix.cells.map((cell) => [`${cell.floor}:${cell.column}`, cell]),
  );
  for (const floor of floors) {
    for (const column of columns)
      if (!cells.has(`${floor}:${column}`))
        cells.set(`${floor}:${column}`, { floor, column });
  }
  return {
    ...matrix,
    cells: [...cells.values()].sort(
      (a, b) => a.floor - b.floor || a.column - b.column,
    ),
  };
}

/** 删除指定行列中的新增房间，始终保留已有房间。 */
export function removeMatrixDrafts(
  matrix: RoomMatrix,
  axis: 'floor' | 'column',
  value: number,
): RoomMatrix {
  return {
    ...matrix,
    cells: matrix.cells.filter(
      (cell) => cell.existingRooms?.length || cell[axis] !== value,
    ),
  };
}

/** 汇总应用楼层内已有的编号，供数字多选器禁用。 */
export function getUnavailableNumbers(matrix: RoomMatrix, floors: number[]) {
  const selected = new Set(floors);
  return [
    ...new Set(
      matrix.cells
        .filter((cell) => selected.has(cell.floor))
        .map((cell) => cell.column),
    ),
  ];
}

/** 验证实际房间数量与编号边界，空白格不计入创建数量。 */
export function getMatrixError(matrix: RoomMatrix) {
  const drafts = matrix.cells.filter((cell) => !cell.existingRooms?.length);
  if (drafts.length > MAX_BATCH_ROOMS)
    return `每批最多创建 ${MAX_BATCH_ROOMS} 间房间`;
  if (
    drafts.some(
      ({ floor }) => !Number.isInteger(floor) || Math.abs(floor) > MAX_FLOOR,
    )
  )
    return `楼层须为 -${MAX_FLOOR} 至 ${MAX_FLOOR} 的整数`;
  if (
    drafts.some(
      ({ column }) =>
        !Number.isInteger(column) || column < 0 || column > MAX_ROOM_NUMBER,
    )
  )
    return `编号须为 0 至 ${MAX_ROOM_NUMBER} 的整数`;
  return undefined;
}

/** 在提交前检查空矩阵、房号长度、批内重号和公寓已有房号。 */
export function getRoomsError(
  rooms: BatchRoomItemDto[],
  existingRoomNos: string[],
) {
  if (!rooms.length) return '请先添加楼层和编号';
  if (rooms.length > MAX_BATCH_ROOMS)
    return `每次最多创建 ${MAX_BATCH_ROOMS} 间，请分批创建`;
  const seen = new Set<string>();
  const existing = new Set(existingRoomNos);
  for (const room of rooms) {
    if (room.roomNo.length > 30) return '房间号不能超过 30 个字符';
    if (seen.has(room.roomNo)) return `房间号 ${room.roomNo} 重复，请调整编号`;
    if (existing.has(room.roomNo))
      return `房间 ${room.roomNo} 已存在，请调整楼层或编号`;
    seen.add(room.roomNo);
  }
  return undefined;
}
