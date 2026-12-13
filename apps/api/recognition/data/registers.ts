/** @file 第三轮盲测。按租约、收款和交接单的版式直接写格，独立记录物理边界。 */
import { createHash } from 'node:crypto';
import XLSX from 'xlsx';
import type { Mark, Sample } from './regions.ts';

export const formats = [
  '三级租约表头',
  '交替缺失锚点',
  '收款表尾附注',
  '混向交接单',
  '租约收款连排',
  '纵横交叉登记',
  '交接单接抄表',
  '三联收款簿',
  '双栏分段登记',
  '环形四区',
] as const;

// 各类业务登记使用固定语义的字段。表头文字、值和布局均不访问识别器。
const columns = [
  ['roomNo', '房间编号'],
  ['tenantName', '承租人'],
  ['rentAmount', '房租'],
  ['depositAmount', '租赁押金'],
  ['startDate', '租约开始日期'],
  ['waterBaseline', '水表上期读数'],
  ['powerBaseline', '电表上期读数'],
  ['receivableAmount', '本月应收'],
  ['receivedAmount', '本月实收'],
] as const;

/** 一个列表的独立排版规格。宽度等于字段数，横置时连同标题、合并格和真值一起转置。 */
interface Register {
  /** 表头的字段序号，顺序决定每条记录的值格位置。 */
  keys: number[];
  /** 真实记录数，不包含表头、间隔和注释。 */
  count: number;
  /** 版式控制，只有独立表头才新建物理区。 */
  style?: 'group' | 'sparse' | 'footer' | 'short' | 'wide';
  /** 该局部清单是否以列为记录。 */
  across?: boolean;
}

/** 输入仅由家族和序号决定。每个样本的选择流互不依赖。 */
export function register(
  family: (typeof formats)[number],
  variant: number,
): Sample {
  let index = 0;
  const draw = (n: number) =>
    createHash('sha256')
      .update(family + '/' + variant + '/' + index++)
      .digest()
      .readUInt32LE(0) % n;
  const rows: (string | number)[][] = [];
  const merges: Sample['boxes'] = [];
  const boxes: Sample['boxes'] = [];
  const marks: Mark[] = [];
  let serial = 0;
  const transpose = variant % 2 === 1;
  const point = (r: number, c: number) =>
    transpose ? { r: c, c: r } : { r, c };

  // 只从本次落格范围记录矩形。合并格写一次，覆盖的每个位置都检查冲突。
  const reserved = new Set<string>();
  function write(
    r: number,
    c: number,
    v: string | number | null,
    h = 1,
    w = 1,
  ) {
    const s = point(r, c),
      e = point(r + h - 1, c + w - 1);
    for (let y = s.r; y <= e.r; y++)
      for (let x = s.c; x <= e.c; x++) {
        const ref = y + '/' + x;
        if (reserved.has(ref)) throw Error('源格重复 ' + ref);
        reserved.add(ref);
      }
    if (v !== null) (rows[s.r] ??= [])[s.c] = v;
    if (h * w > 1) merges.push({ s, e });
    return XLSX.utils.encode_cell(s);
  }

  function addValue(
    k: number,
    label: string,
    r: number,
    c: number,
    blank = false,
  ) {
    const rent = 1600 + (serial % 4) * 100;
    const value = blank
      ? null
      : [
          String(serial).padStart(3, '0'),
          '住客' + serial,
          rent,
          rent * 2,
          '2026-07-01',
          serial * 9,
          serial * 17,
          rent + 50,
          serial % 3 ? rent + 50 : 0,
        ][k];
    const ref = write(r, c, value);
    marks.push({
      record: String(serial),
      label,
      refs: [ref],
      value,
      key: columns[k][0],
      action: blank ? 'blank' : 'auto',
    });
  }

  function bounds(r: number, c: number, height: number, width: number) {
    const s = point(r, c),
      e = point(r + height - 1, c + width - 1);
    if (
      boxes.some(
        (b) => b.s.r <= e.r && s.r <= b.e.r && b.s.c <= e.c && s.c <= b.e.c,
      )
    )
      throw Error('真值区相交');
    boxes.push({ s, e });
    return { bottom: r + height, right: c + width };
  }

  function list(
    r: number,
    c: number,
    { keys, count, style, across }: Register,
  ) {
    const width = keys.length;
    const position = (i: number, j: number) =>
      across ? ([r + j, c + i] as const) : ([r + i, c + j] as const);
    const title = (i: number, j: number, span: number, text: string) =>
      write(...position(i, j), text, across ? span : 1, across ? 1 : span);
    let line = 0;
    if (style === 'group' || style === 'wide')
      title(line++, 0, width, '房屋登记明细');
    if (style === 'group') {
      title(line, 0, 2, '房客资料');
      title(line, 2, width - 2, '合同及交接');
      line++;
    }
    if (style === 'short')
      title(line++, 0, 2 + draw(width - 2), '本月收缴明细');
    const labels = keys.map((k, j) =>
      write(...position(line, j), columns[k][1]),
    );
    line++;
    const pause = 1 + draw(count - 1);
    for (let i = 0; i < count; i++) {
      if (style === 'sparse' && i === pause) line += 1 + draw(2);
      serial++;
      const absent = style === 'sparse' ? draw(3) : -1;
      keys.forEach((k, j) => {
        const blank =
          (k < 2 && absent === k) ||
          (k >= 2 &&
            (style === 'group' || style === 'footer') &&
            draw(6) === 0);
        addValue(k, labels[j], ...position(line, j), blank);
      });
      line++;
    }
    if (style === 'footer') {
      line += draw(2);
      title(line++, 0, width, '备注：收款以财务凭据为准');
    }
    return bounds(r, c, across ? width : line, across ? line : width);
  }

  /** 交接单第一组横向填值，第二组从标签下方取值。两组共用标题和记录。 */
  function handover(r: number, c: number) {
    serial++;
    const n = 2 + draw(3);
    const gap = 1 + draw(3);
    const width = 2 + gap + draw(3);
    write(r, c, '房源交接单', 1, width);
    for (let j = 0; j < n; j++) {
      const k = [0, 1, 2, 3][j];
      const y = r + 1 + j;
      addValue(k, write(y, c, columns[k][1]), y, c + 1 + draw(2));
    }
    const y = r + n + 1 + draw(2);
    const x = c + draw(2);
    addValue(5, write(y, x, columns[5][1]), y + 1, x);
    addValue(6, write(y, c + width - 1, columns[6][1]), y + 1, c + width - 1);
    return bounds(r, c, y + 2 - r, width);
  }

  const lease = [0, 1, 4, 2, 3, 5, 6];
  const bill = [0, 7, 8, 1];
  const count = () => 3 + draw(7);
  switch (family) {
    case '三级租约表头':
      list(0, 0, {
        keys: lease.slice(0, 5 + draw(3)),
        count: count(),
        style: 'group',
      });
      break;
    case '交替缺失锚点':
      list(0, 0, {
        keys: lease.slice(0, 4 + draw(4)),
        count: count() + 3,
        style: 'sparse',
      });
      break;
    case '收款表尾附注':
      list(0, 0, { keys: bill, count: count() + 4, style: 'footer' });
      break;
    case '混向交接单':
      handover(0, 0);
      break;
    case '租约收款连排': {
      const a = list(0, 0, {
        keys: lease.slice(0, 5 + draw(3)),
        count: count(),
      });
      list(a.bottom + draw(2), draw(4), {
        keys: bill,
        count: count(),
        style: 'short',
      });
      break;
    }
    case '纵横交叉登记': {
      const a = list(0, 0, { keys: [0, 5, 6], count: count(), style: 'wide' });
      list(draw(4), a.right + draw(3), {
        keys: bill,
        count: count(),
        across: true,
        style: 'short',
      });
      break;
    }
    case '交接单接抄表': {
      const a = handover(0, 0);
      list(a.bottom + draw(3), draw(3), {
        keys: [1, 5, 6],
        count: count(),
        across: true,
      });
      break;
    }
    case '三联收款簿': {
      let c = 0;
      for (let i = 0; i < 3; i++) {
        const a = list(draw(3), c, { keys: [i % 2, 7, 8], count: count() });
        c = a.right + draw(3);
      }
      break;
    }
    case '双栏分段登记': {
      const a = list(0, 0, {
        keys: lease.slice(0, 5),
        count: count(),
        style: 'wide',
      });
      const b = list(0, a.right + draw(2), {
        keys: bill,
        count: count(),
        style: 'short',
      });
      list(a.bottom + draw(2), 0, { keys: [0, 5, 6], count: count() });
      list(b.bottom + draw(2), a.right, {
        keys: [1, 2, 3],
        count: count(),
        across: true,
      });
      break;
    }
    case '环形四区': {
      // 四个方向的登记簿围绕中间空白，任一贯穿整表的直线都会穿过某块。
      const w = 3 + draw(4),
        h = 3 + draw(4);
      const x = 2 + draw(5),
        y = 2 + draw(5);
      list(0, 0, { keys: lease.slice(0, h), count: w + x - 1, across: true });
      list(0, w + x, { keys: lease.slice(0, w), count: h + y - 1 });
      list(h + y, w, {
        keys: lease.slice(0, h),
        count: w + x - 1,
        across: true,
      });
      list(h, 0, { keys: lease.slice(0, w), count: h + y - 1 });
      break;
    }
  }
  const ws = XLSX.utils.aoa_to_sheet(Array.from(rows, (row) => row ?? []));
  ws['!merges'] = merges;
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, ws, '合成登记');
  return {
    family,
    variant,
    boxes,
    marks,
    bytes: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
  };
}
