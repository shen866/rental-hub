export const MAX_ROOM_COUNT = 2_147_483_647;

export type RoomCounts = {
  bedroomCount?: number | null;
  bathroomCount?: number | null;
  livingRoomCount?: number | null;
};

const chineseDigits = '零一二三四五六七八九';
const countPattern = '[0-9零一二两三四五六七八九十]+';
const roomCountPattern = new RegExp(
  `(${countPattern})(卧室|居室|室户|室|房|起居室|客厅|厅|卫生间|卫)`,
  'g',
);
const roomKinds = {
  卧室: 'bedroomCount',
  居室: 'bedroomCount',
  室户: 'bedroomCount',
  室: 'bedroomCount',
  房: 'bedroomCount',
  起居室: 'livingRoomCount',
  客厅: 'livingRoomCount',
  厅: 'livingRoomCount',
  卫生间: 'bathroomCount',
  卫: 'bathroomCount',
} as const;

function parseRoomCount(text: string) {
  const digits = text.replaceAll('两', '二');
  if (/^\d+$/.test(digits)) return Number(digits);
  if (/^[零一二三四五六七八九]$/.test(digits))
    return chineseDigits.indexOf(digits);
  if (!/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(digits))
    return NaN;
  const [tens, units] = digits.split('十');
  return (
    (tens ? chineseDigits.indexOf(tens) : 1) * 10 +
    (units ? chineseDigits.indexOf(units) : 0)
  );
}

/** 将旧库及旧导入模板中的户型转换为数量，省略未注明的房间。 */
export function parseLegacyRoomLayout(layout?: string): RoomCounts {
  const text = layout?.normalize('NFKC').replace(/\s+/g, '') ?? '';
  if (text === '单间') return { bedroomCount: 1, livingRoomCount: 0 };
  if (text === '开间') return { bedroomCount: 0, livingRoomCount: 0 };

  const counts: RoomCounts = {};
  let consumed = 0;
  for (const match of text.matchAll(roomCountPattern)) {
    if (match.index !== consumed) return {};
    const field = roomKinds[match[2] as keyof typeof roomKinds];
    const count = parseRoomCount(match[1]);
    if (
      counts[field] !== undefined ||
      !Number.isInteger(count) ||
      count > MAX_ROOM_COUNT
    )
      return {};
    counts[field] = count;
    consumed += match[0].length;
  }
  return consumed === text.length ? counts : {};
}
