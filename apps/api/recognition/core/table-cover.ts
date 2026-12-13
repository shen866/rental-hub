import type { Area, Axis, Cell, FieldKey } from './types.ts';
import { alias, guard } from './fields.ts';
import { plausible } from './06-validation.ts';
import { occupied } from './01-workbook.ts';

type Lookup = (r: number, c: number) => Cell | undefined;

/** 从连续且互异的原始表头读取密集列表。遇到另一标签、缺格或类型不合即停止。 */
function rectangle(start: Cell, axis: Axis, lookup: Lookup) {
  const { r, c } = start.box.s;
  const at = (i: number, j: number) =>
    axis === 'row' ? lookup(r + i, c + j) : lookup(r + j, c + i);
  if (alias(at(0, -1)?.display)) return;
  const keys: FieldKey[] = [],
    xs: Cell[] = [];
  for (let j = 0; ; j++) {
    const cell = at(0, j),
      key = alias(cell?.display);
    if (!cell || !key) break;
    if (keys.includes(key)) break;
    keys.push(key);
    xs.push(cell);
  }
  const room = keys.indexOf('roomNo'),
    tenant = keys.indexOf('tenantName');
  if (room < 0 || tenant < 0 || keys.length < 3) return;
  const rooms: string[] = [];
  for (let i = 1; ; i++) {
    const line = keys.map((_, j) => at(i, j));
    if (
      !line.every((v): v is Cell => !!v) ||
      line.some(
        (v, j) =>
          alias(v.display) ||
          guard(v.display) ||
          /合计|小计|总计|备注|说明|[：:]$/.test(v.display) ||
          !plausible(keys[j], v),
      )
    )
      break;
    if (!line[room].display.trim() || !line[tenant].display.trim()) return;
    rooms.push(line[room].display.trim());
    xs.push(...line);
  }
  if (rooms.length < 2) return;
  return { area: { box: { s: start.box.s, e: xs.at(-1)!.box.e }, xs }, rooms };
}

/** 仅当每个有效格都属于唯一矩形、每条记录有独立房号和租客、各区不共享房号时返回完整分区。 */
export function independentTables(area: Area): Area[] | undefined {
  if (
    area.xs.length > 2000 ||
    area.xs.some((v) => v.formula || v.hidden || v.ref.includes(':'))
  )
    return;
  const cells = area.xs.filter(occupied);
  const index = new Map(cells.map((v) => [v.box.s.r + ',' + v.box.s.c, v]));
  const lookup: Lookup = (r, c) => index.get(r + ',' + c);
  const used = new Set<Cell>(),
    identities = new Set<string>(),
    tables: Area[] = [];
  for (const cell of cells) {
    if (!alias(cell.display)) continue;
    for (const axis of ['row', 'column'] as const) {
      const table = rectangle(cell, axis, lookup);
      if (!table) continue;
      if (table.area.xs.some((v) => used.has(v))) return;
      for (const id of table.rooms) {
        if (identities.has(id)) return;
        identities.add(id);
      }
      for (const v of table.area.xs) used.add(v);
      tables.push(table.area);
    }
  }
  if (tables.length > 1 && used.size === cells.length) return tables;
}
