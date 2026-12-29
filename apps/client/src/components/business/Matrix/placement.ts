type RoomPosition = { floor: number | null; no: string };
const numbers = new Intl.Collator('zh-CN', { numeric: true });
export function compareRooms(a: RoomPosition, b: RoomPosition) {
  return (
    (b.floor ?? -Infinity) - (a.floor ?? -Infinity) ||
    numbers.compare(a.no, b.no)
  );
}
/** 同层有相同尾号时改按整行顺序排格，避免两个房间占用同一列。 */
export function roomColumns<T extends RoomPosition>(rooms: T[]) {
  const columns = new Map<T, string>();
  for (const row of Map.groupBy(rooms, (r) => r.floor).values()) {
    const keys = row.map((r) => r.no.slice(-2));
    const aligned = new Set(keys).size === row.length;
    row.forEach((room, index) =>
      columns.set(
        room,
        aligned ? keys[index] : String(index + 1).padStart(2, '0'),
      ),
    );
  }
  return columns;
}
