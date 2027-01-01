import { read } from '@rental-hub/frontend/read';
/** 按表单的单位解析房间资料，保留显式填写的零。 */
export function roomData(fields: FormData) {
  const number = (key: string) =>
    fields.get(key) ? Number(fields.get(key)) : null;
  return {
    area: number('area'),
    targetRent: number('targetRent'),
    bedroomCount: number('bedroomCount'),
    bathroomCount: number('bathroomCount'),
    livingRoomCount: number('livingRoomCount'),
    furnishings: parseFurnishings(read(fields, 'furnishings')),
  };
}

export function parseFurnishings(text: string) {
  return [
    ...new Set(
      text
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}
