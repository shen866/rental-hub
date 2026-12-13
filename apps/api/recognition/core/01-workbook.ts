/** @file 阶段①。将 SheetJS 工作簿转换为可按坐标查询的工作表，保留原始值和显示格式。 */

import type { Range, WorkBook } from 'xlsx';
import type { Sheet, Cell } from './types.ts';
import { createRequire } from 'node:module';

export const XLSX: typeof import('xlsx') = createRequire(import.meta.url)(
  'xlsx',
) as typeof import('xlsx');

const MAX_CELLS = 100000;
export const MAX_AREA = 200000;

// 数值 0 和布尔值 false 均为有效内容，不能按真假值判断空白。
export const occupied = (c: Pick<Cell, 'raw'>) =>
  c && c.raw !== null && c.raw !== '';
const addr1 = (r: number, c: number) => XLSX.utils.encode_cell({ r, c });

/** 将合并范围内的坐标指向左上角，原值与显示值分别保留。 */
export function readWorkbook(book: WorkBook): Sheet[] {
  return book.SheetNames.map((name) => {
    const ws = book.Sheets[name],
      cells = new Map<string, Cell>(),
      merges = new Map<string, Range>();

    let area = 0;

    // 先建合并范围索引，再读取实际单元格，避免把一块合并内容重复计入区域。
    for (const box of ws['!merges'] ?? []) {
      area += (box.e.r - box.s.r + 1) * (box.e.c - box.s.c + 1);
      if (area > MAX_AREA) throw new Error('合并区域过大：' + name);
      for (let r = box.s.r; r <= box.e.r; r++)
        for (let c = box.s.c; c <= box.e.c; c++) merges.set(addr1(r, c), box);
    }

    for (const [k, entry] of Object.entries(ws)) {
      const v = entry as import('xlsx').CellObject;
      if (k.startsWith('!')) continue;
      if (cells.size >= MAX_CELLS) throw new Error('工作表单元格过多：' + name);
      const box = merges.get(k) ?? XLSX.utils.decode_range(k);
      if (XLSX.utils.encode_cell(box.s) !== k) continue;
      cells.set(k, {
        sheet: name,
        address: k,
        box,
        ref: XLSX.utils.encode_range(box),
        raw: v.v ?? null,
        display: v.w ?? String(v.v ?? ''),
        format: v.z == null ? null : String(v.z),
        type: v.t ?? null,
        formula: v.f ?? null,
        hidden: Boolean(
          ws['!rows']?.[box.s.r]?.hidden || ws['!cols']?.[box.s.c]?.hidden,
        ),
        style: v.s ? JSON.stringify(v.s) : undefined,
      });
    }

    return {
      name,
      cells,
      date1904: Boolean(book.Workbook?.WBProps?.date1904),
      /** 按零基行列索引回查合并锚点，未存储的空格也返回坐标和范围，供候选扫描定位。 */
      lookup(r: number, c: number) {
        const a = addr1(r, c),
          box = merges.get(a) ?? XLSX.utils.decode_range(a),
          key = XLSX.utils.encode_cell(box.s);

        return (
          cells.get(key) ?? {
            sheet: name,
            address: key,
            box,
            ref: XLSX.utils.encode_range(box),
            raw: null,
            display: '',
            format: null,
            type: null,
            formula: null,
          }
        );
      },
    };
  });
}

/** 保留数字格式、样式和空白格，供后续判断房号、隐藏来源及边界。 */
export const readFile = (file: string) =>
  readWorkbook(
    XLSX.readFile(file, { cellNF: true, cellStyles: true, sheetStubs: true }),
  );
