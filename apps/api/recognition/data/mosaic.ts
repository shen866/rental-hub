/** @file 第二轮物理盲测。先排版独立的小表和卡片，再把局部坐标投到整张工作表。 */
import XLSX from 'xlsx';
import type { Mark, Sample } from './regions.ts';

export const scenes = [
  '稀疏值台账',
  '行列双留白',
  '分组列带',
  '无标题换栏',
  '单格题签',
  '品字三表',
  '左右嵌排',
  '四格台账',
  '长表旁挂卡',
  '卡片矩阵',
] as const;

/** 局部矩形含标题和表头。不从全表内容或预测结果反推边界。 */
interface Tile {
  /** 占用的总行数，含内部留白。 */
  height: number;
  /** 占用的总列数，含内部留白。 */
  width: number;
  /** 按给定左上角写入单元格与字段来源。 */
  paint: (top: number, left: number) => void;
}

const fields = [
  ['roomNo', '房号'],
  ['tenantName', '租客姓名'],
  ['depositAmount', '押金'],
  ['rentAmount', '合同月租'],
  ['waterBaseline', '上期水表'],
  ['powerBaseline', '上期电表'],
  ['startDate', '起租日期'],
] as const;

/** 只依赖场景编号和样本序号的 xorshift 流。各布局共用同一坐标变换。 */
export function mosaic(
  family: (typeof scenes)[number],
  variant: number,
): Sample {
  let seed =
    Math.imul(1 + scenes.indexOf(family), 0x45d9f3b) ^
    Math.imul(variant + 1, 0x27d4eb2d);
  function pick(n: number) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) % n;
  }
  const marks: Mark[] = [];
  const boxes: Sample['boxes'] = [];
  const sheet: XLSX.WorkSheet = { '!merges': [] };
  const transpose = variant % 2 === 1;
  const at = (r: number, c: number) => (transpose ? { r: c, c: r } : { r, c });
  const encode = XLSX.utils.encode_cell.bind(XLSX.utils);
  let serial = 0;

  function write(
    r: number,
    c: number,
    value: string | number | null,
    span = 1,
  ) {
    const s = at(r, c);
    const ref = encode(s);
    if (sheet[ref]) throw Error('单元格重复写入 ' + ref);
    if (value !== null)
      sheet[ref] = { t: typeof value === 'number' ? 'n' : 's', v: value };
    if (span > 1) sheet['!merges']!.push({ s, e: at(r, c + span - 1) });
    return ref;
  }

  function value(
    i: number,
    label: string,
    r: number,
    c: number,
    empty = false,
  ) {
    const v = empty
      ? null
      : [
          String(serial).padStart(3, '0'),
          '住户' + serial,
          (serial % 3) * 500,
          1800 + (serial % 4) * 100,
          25 + serial,
          serial * 6,
          '2026-09-01',
        ][i];
    marks.push({
      record: 'R' + serial,
      key: fields[i][0],
      label,
      refs: [write(r, c, v)],
      value: v,
      action: empty ? 'blank' : 'auto',
    });
  }

  /** 列宽、字段顺序和内部空白由局部表独立选择。空白不建立第二个表头。 */
  function table(
    style: 'plain' | 'caption' | 'groups' | 'space' | 'sparse' = 'plain',
    count = 2 + pick(6),
    size = 4 + pick(4),
  ): Tile {
    const order = Array.from({ length: size }, (_, i) => i);
    for (let i = size - 1; i > 0; i--) {
      const j = pick(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    const split = 2 + pick(size - 3);
    const space = style === 'space' ? 1 + pick(3) : 0;
    const line = 1 + pick(count - 1);
    const skip = style === 'space' ? 1 + pick(3) : 0;
    const extra = Number(style === 'caption' || style === 'groups');
    return {
      width: size + space,
      height: count + 1 + extra + skip,
      paint(top, left) {
        const col = (k: number) => left + k + (k < split ? 0 : space);
        if (style === 'caption')
          write(top, left, '第' + boxes.length + '栋签约明细');
        if (style === 'groups') {
          write(top, left, '登记项甲', split);
          write(top, left + split, '登记项乙', size - split);
        }
        const labels = order.map((i, k) =>
          write(top + extra, col(k), fields[i][1]),
        );
        for (let j = 0; j < count; j++) {
          serial++;
          const row = top + extra + 1 + j + (j < line ? 0 : skip);
          for (const [k, i] of order.entries()) {
            const empty =
              i >= 2 &&
              (style === 'sparse' || style === 'groups') &&
              pick(4) === 0;
            value(i, labels[k], row, col(k), empty);
          }
        }
      },
    };
  }

  /** 单列标签和右侧值构成一张完整卡，值之间可有不同的水平留白。 */
  function card(): Tile {
    const height = 3 + pick(5);
    const width = 2 + pick(2);
    return {
      height,
      width,
      paint(top, left) {
        serial++;
        for (let i = 0; i < height; i++)
          value(
            i,
            write(top + i, left, fields[i][1]),
            top + i,
            left + width - 1,
          );
      },
    };
  }

  // 先放置矩形，再填内容。禁止重叠，允许相邻矩形直接接触。
  function place(tile: Tile, top: number, left: number) {
    const s = at(top, left);
    const e = at(top + tile.height - 1, left + tile.width - 1);
    if (
      boxes.some(
        (b) => s.r <= b.e.r && e.r >= b.s.r && s.c <= b.e.c && e.c >= b.s.c,
      )
    )
      throw Error('物理块重叠');
    boxes.push({ s, e });
    tile.paint(top, left);
  }

  switch (family) {
    case '稀疏值台账':
      place(table('sparse', 6 + pick(8), 6 + pick(2)), 0, 0);
      break;
    case '行列双留白':
      place(table('space', 5 + pick(7)), 0, 0);
      break;
    case '分组列带':
      place(table('groups', 4 + pick(6), 5 + pick(3)), 0, 0);
      break;
    case '无标题换栏':
    case '单格题签': {
      const style = family === '单格题签' ? 'caption' : 'plain';
      const first = table(style);
      place(first, 0, 0);
      place(table(style), first.height + pick(2), 1 + pick(first.width - 1));
      break;
    }
    case '品字三表': {
      const a = table('caption'),
        b = table(),
        c = table();
      place(a, 0, 1 + pick(3));
      place(b, a.height + pick(3), 0);
      place(c, a.height + pick(3), b.width + pick(3));
      break;
    }
    case '左右嵌排':
    case '长表旁挂卡': {
      const make = family === '左右嵌排' ? table : card;
      const upper = make(),
        lower = make();
      const main = table('plain', upper.height + lower.height + pick(4));
      place(main, 0, 0);
      place(upper, 0, main.width + pick(3));
      place(lower, upper.height + pick(3), main.width + pick(3));
      break;
    }
    case '四格台账':
    case '卡片矩阵': {
      const make = family === '四格台账' ? table : card;
      const a = make(),
        b = make(),
        c = make(),
        d = make();
      const bottom = Math.max(a.height, b.height) + pick(3);
      place(a, 0, 0);
      place(b, 0, a.width + pick(3));
      place(c, bottom, 0);
      place(d, bottom + pick(2), c.width + pick(3));
      break;
    }
  }

  sheet['!ref'] = XLSX.utils.encode_range({
    s: at(0, 0),
    e: {
      r: Math.max(...boxes.map((b) => b.e.r)),
      c: Math.max(...boxes.map((b) => b.e.c)),
    },
  });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, '合成登记');
  return {
    family,
    variant,
    boxes,
    marks,
    bytes: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
  };
}
