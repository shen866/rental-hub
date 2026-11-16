import type { Room } from './generated/models';

export const MAX_ROOM_COUNT = 2_147_483_647;

export const roomCountFields = [
  { name: 'bedroomCount', label: '卧室数' },
  { name: 'livingRoomCount', label: '起居室数' },
  { name: 'bathroomCount', label: '卫生间数' },
] as const;

export type RoomCountField = (typeof roomCountFields)[number]['name'];

function formatCount(count: number) {
  return '零一两三四五六七八九'[count] ?? String(count);
}

/** 按卧室和起居室组合命名，补充已知的卫生间数。 */
export function formatRoomLayout({
  bedroomCount,
  livingRoomCount,
  bathroomCount,
}: Pick<Room, RoomCountField>) {
  const rooms =
    bedroomCount != null && livingRoomCount != null
      ? formatRoomCombination(bedroomCount, livingRoomCount)
      : bedroomCount != null
        ? `${formatCount(bedroomCount)}居室`
        : livingRoomCount != null
          ? `${formatCount(livingRoomCount)}厅`
          : '';
  const bathrooms =
    bathroomCount != null ? `${formatCount(bathroomCount)}卫` : '';
  return [rooms, bathrooms].filter(Boolean).join('') || '户型待补充';
}

function formatRoomCombination(bedrooms: number, livingRooms: number) {
  if (livingRooms === 0 && bedrooms === 0) return '开间';
  if (livingRooms === 0 && bedrooms === 1) return '单间';
  return `${formatCount(bedrooms)}室${formatCount(livingRooms)}厅`;
}
