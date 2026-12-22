import type { EntityManager } from 'typeorm';
/** 已确认预订在入住日结束前独占房间。 */
export const openBookingsOn = (daySql: string) => `
  SELECT b."roomId", b.id, b."checkInDate"
  FROM bookings b
  WHERE b."roomId" IS NOT NULL
    AND b."closedAt" IS NULL
    AND (b."depositAmount" IS NOT NULL OR b."withoutDeposit")
    AND b."checkInDate" >= ${daySql}
`;

export const openBookingsSql = openBookingsOn(
  "(clock_timestamp() AT TIME ZONE 'Asia/Shanghai')::date",
);

export async function bookedRoomIds(manager: EntityManager, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await manager.query<{ roomId: string }[]>(
    `SELECT "roomId" FROM (${openBookingsSql}) booked WHERE "roomId"=ANY($1::uuid[])`,
    [ids],
  );
  return new Set(rows.map((row) => row.roomId));
}
