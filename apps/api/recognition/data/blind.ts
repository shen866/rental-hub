/** @file 千表盲测。独立绘制楼栋台账、分页清单及组合卡片，运行时只依赖 XLSX。 */
import XLSX from 'xlsx';
import type { Mark, Sample } from './regions.ts';

export const layouts = [
  '同栏异楼',
  '分页换称',
  '分组表头',
  '页中说明',
  '错层三表',
  '长短并栏',
  '跨栏留白',
  '阶梯卡片',
  '卡片附清单',
  '双向拼表',
] as const;

// 固定词表和业务事实，不从被测字段字典取值。不同房间刻意共享部分金额。
const dictionary = [
  ['roomNo', '房间号', '房号'],
  ['tenantName', '承租人', '租客姓名'],
  ['rentAmount', '合同月租', '月租'],
  ['depositAmount', '租赁押金', '房租押金'],
  ['startDate', '合同开始日期', '租约开始日期'],
  ['powerBaseline', '上期电表', '电表上期读数'],
  ['waterBaseline', '上期水表', '水表上期读数'],
] as const;

/** 索引唯一决定一张表。重试只用于剔除结构重复，与模型输出无关。 */
export function compose(
  family: (typeof layouts)[number],
  variant: number,
): Sample {
  let state =
    (layouts.indexOf(family) + 1) * 1000003 +
    Math.imul(variant, 2654435761) +
    20261211;
  const draw = (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * limit);
  };
  const transpose = variant % 2 === 1;
  const point = (r: number, c: number) =>
    transpose ? { r: c, c: r } : { r, c };
  const rows: (string | number)[][] = [];
  const merges: Sample['boxes'] = [];
  const boxes: Sample['boxes'] = [];
  const marks: Mark[] = [];
  let serial = 0;

  // 在逻辑画布中布局，写入时一次转换方向。边界由排版参数确定。
  function put(r: number, c: number, value: string | number | null) {
    const p = point(r, c);
    const row = (rows[p.r] ??= []);
    if (row[p.c] !== undefined) throw Error('布局重叠');
    if (value !== null) row[p.c] = value;
    return XLSX.utils.encode_cell(p);
  }
  function banner(r: number, c: number, width: number, title: string) {
    put(r, c, title);
    merges.push({ s: point(r, c), e: point(r, c + width - 1) });
  }
  function fact(index: number, label: string, r: number, c: number) {
    const value = [
      String(serial).padStart(3, '0'),
      '租户' + serial,
      2200 + (serial % 3) * 100,
      serial % 5 === 0 ? null : (serial % 2) * 2300,
      '2026-05-12',
      serial * 11,
      serial % 4,
    ][index];
    const ref = put(r, c, value);
    marks.push({
      record: String(serial),
      label,
      key: dictionary[index][0],
      refs: [ref],
      value,
      action: value === null ? 'blank' : 'auto',
    });
  }

  /** 以页为单位绘制。有独立表头的续页另标区域，单独的说明行仍属于原区域。 */
  function ledger(
    top: number,
    left: number,
    width: number,
    title: string,
    mode = '',
    sideways = false,
  ) {
    const height = 3 + draw(8);
    const gap = mode === '跨栏留白' ? 1 + draw(3) : 0;
    const split = 2 + draw(width - 3);
    const span = width + gap;
    let line = top;
    let blockStart = top;
    const pos = (i: number, j: number) =>
      sideways
        ? ([top + j, left + i - top] as const)
        : ([i, left + j] as const);
    if (!sideways) banner(line++, left, span, title);
    if (mode === '分组表头') {
      banner(line, left, 2, '房源与住户');
      banner(line++, left + 2, width - 2, '合同信息');
    }
    function header(alias: number) {
      const labels = dictionary
        .slice(0, width)
        .map((item, j) =>
          put(...pos(line, j + (j >= split ? gap : 0)), item[alias]),
        );
      line++;
      return labels;
    }
    let labels = header(1);
    const page = 1 + draw(height - 1);
    for (let i = 0; i < height; i++) {
      if (i === page && mode === '分组表头') line += 1 + draw(3);
      if (i === page && (mode === '分页换称' || mode === '页中说明')) {
        // 前一页截止于最后一条记录，页间空白不归属任何一页。转置时同步转换两端。
        if (mode === '分页换称')
          boxes.push({
            s: point(blockStart, left),
            e: point(line - 1, left + span - 1),
          });
        line += draw(3);
        if (mode === '分页换称') blockStart = line;
        banner(
          line++,
          left,
          span,
          mode === '分页换称'
            ? title + '（续页）'
            : '以下仍属本楼，金额单位为元',
        );
        if (mode === '分页换称') labels = header(2);
      }
      serial++;
      labels.forEach((label, j) =>
        fact(j, label, ...pos(line, j + (j >= split ? gap : 0))),
      );
      line++;
    }
    const [end, right] = pos(line - 1, span - 1);
    boxes.push({ s: point(blockStart, left), e: point(end, right) });
    return { end, right };
  }

  /** 卡片同一行两组键值，组间距离和标题宽度独立于台账。 */
  function card(top: number, left: number) {
    const stride = 2 + draw(4);
    banner(top, left, stride + 2, '租约登记单');
    serial++;
    for (let j = 0; j < 6; j++) {
      const r = top + 1 + Math.floor(j / 2);
      const c = left + (j % 2) * stride;
      fact(j, put(r, c, dictionary[j][2]), r, c + 1);
    }
    boxes.push({ s: point(top, left), e: point(top + 3, left + stride + 1) });
  }

  const width = 5 + draw(3);
  if (family === '阶梯卡片' || family === '卡片附清单') {
    card(0, 0);
    const row = 4 + draw(4);
    if (family === '阶梯卡片') {
      card(row, 1 + draw(5));
      card(row + 4 + draw(3), draw(6));
    } else ledger(row, draw(5), width, '附表 · 其他房源');
  } else {
    const first = ledger(0, 0, width, '青松楼租约', family);
    if (family === '同栏异楼' || family === '错层三表') {
      const next = ledger(
        first.end + 1 + draw(3),
        draw(4),
        width,
        '白杨楼租约',
      );
      if (family === '错层三表')
        ledger(next.end + 1 + draw(2), draw(5), 5 + draw(3), '银杏楼租约');
    }
    if (family === '长短并栏' || family === '双向拼表')
      ledger(
        1 + draw(4),
        first.right + 1 + draw(4),
        5 + draw(3),
        '白杨楼租约',
        '',
        family === '双向拼表',
      );
  }

  const sheet = XLSX.utils.aoa_to_sheet(Array.from(rows, (row) => row ?? []));
  sheet['!merges'] = merges;
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, '合成登记');
  const bytes = XLSX.write(book, {
    type: 'buffer',
    bookType: 'xlsx',
  }) as Buffer;
  return { family, variant, bytes, marks, boxes };
}
