type Building = { apartmentId: string; name: string };
/** 只格式化调用方给出的楼栋，参照列表用于识别同名项。 */
export function apartmentNames(items: readonly Building[]) {
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const { name } of items) {
    if (names.has(name)) duplicates.add(name);
    names.add(name);
  }
  return ({ apartmentId, name }: Building) =>
    duplicates.has(name) ? name + ' · ' + apartmentId.slice(-6) : name;
}
