/** @file M2 专用合成工作簿。从落格操作生成范围和来源真值，不调用切区或字段匹配代码。 */

import XLSX from 'xlsx';
import type { Range } from 'xlsx';
import type { FieldKey, Value } from '../core/types.ts';

/** 按整族划分，同一布局的旋转、平移、措辞和数值变体不会跨组。 */
export type Split = 'train' | 'validation' | 'regression';

/** 每项标注只关联一个来源标签和该记录的取值位置。 */
export interface Mark {
  /** 业务记录的合成标识，同一行或同一表单共用。 */
  record: string;
  /** 原标签的 A1 引用。 */
  label: string;
  /** 一个期望值格，争议项保留全部允许用户选择的位置。 */
  refs: string[];
  /** 预期业务键，null 表示明确排除。 */
  key: FieldKey | null;
  /** 合成原值，争议项不指定唯一答案。 */
  value: Value | null;
  /** 判断自动填入、保留空白、明确排除与用户确认的依据。 */
  action: 'auto' | 'blank' | 'exclude' | 'confirm';
}

/** 一张表的测试身份和真值，均不进入模型特征。 */
export interface Sample {
  /** 布局家族标识，用于分组统计和配对重采样。 */
  family: string;
  /** 族内变体编号，决定转置、偏移、措辞与数据。 */
  variant: number;
  /** 文件中的原始字节，两组分别从同一份字节解析。 */
  bytes: Buffer;
  /** 真实区域外接矩形，按实际区块数量标注。 */
  boxes: Range[];
  /** 以来源坐标为准的字段真值。 */
  marks: Mark[];
}

export const seed = 20261211;
const scenarios = [
  '连续台账',
  '跨空行续表',
  '分栏台账',
  '分栏表单',
  '紧贴双表',
  '标题双表',
  '并排表单',
  '表单接台账',
  '争议押金',
  '错位双表',
];
const columns = [
  ['roomNo', '房号', '房间编号'],
  ['rentAmount', '合同月租', '月租'],
  ['tenantName', '租客', '承租人'],
  ['waterBaseline', '水表上期', '起始水表读数'],
  ['powerBaseline', '电表上期', '起始电表读数'],
  ['startDate', '起租日期', '合同开始日期'],
  [null, '本期水表', '水表本期'],
  ['depositAmount', '押金', '租赁押金'],
] as const;

/** 可复现的布局参数。族内每本工作簿仅改变渲染方式及原始事实。 */
export interface Family {
  /** 场景编号，只用于生成数据。 */
  kind: number;
  /** 此族的主表宽度或主要标签数。 */
  width: number;
  /** 此族的明细长度或第二块布局参数。 */
  height: number;
  /** 版本内稳定的族名，禁止用作预测输入。 */
  family: string;
}

/** 先确定结构再扩展 20 个变体。12 种宽度和记录数的组合按 8/2/2 留出。 */
export function* families(split: Split): Generator<Family> {
  for (const [kind, scenario] of scenarios.entries()) {
    for (const width of [3, 4, 5, 6]) {
      for (const height of [2, 3, 4]) {
        // 纯占用矩阵转置后，紧贴双表可能与整张台账相同，两张卡也可能与分栏表单相同。
        // 将这些组合绑定在同组，具体组别只依赖结构，无需查看提取器的得分。
        const shape = width * 10 + height;
        const regression =
          kind === 4 ? [42, 52] : kind === 6 ? [34, 64] : [63, 64];
        const validation = kind === 6 ? [32, 53] : [44, 53];
        const group = regression.includes(shape)
          ? 'regression'
          : validation.includes(shape)
            ? 'validation'
            : 'train';
        if (group === split)
          yield {
            kind,
            width,
            height,
            family: scenario + '-' + width + 'x' + height,
          };
      }
    }
  }
}

/** 每次只构造一本，转置和偏移同时应用于输入、合并格与真值。 */
export function render(spec: Family, variant: number): Sample {
  const { kind, width, height, family } = spec;
  const transpose = variant % 2 === 1;
  const gap = 2 + (variant % 3);
  const rows: (Value | null)[][] = [];
  const marks: Mark[] = [];
  const boxes: Range[] = [];
  const merges: Range[] = [];
  const point = (r: number, c: number) => ({
    r: (transpose ? c : r) + (variant % 3),
    c: (transpose ? r : c) + (Math.floor(variant / 3) % 3),
  });
  const address = (r: number, c: number) => XLSX.utils.encode_cell(point(r, c));
  const put = (r: number, c: number, value: Value | null) => {
    const p = point(r, c);
    const row = (rows[p.r] ??= []);
    if (row[p.c] !== undefined) throw Error('合成单元格重叠');
    row[p.c] = value;
    return address(r, c);
  };
  const box = (r: number, c: number, endR: number, endC: number) => ({
    s: point(r, c),
    e: point(endR, endC),
  });
  const label = (i: number) =>
    columns[i][1 + (Math.floor(variant / 2 + i) % 2)]!;
  const value = (i: number, row: number): Value =>
    [
      String(1 + row).padStart(3, '0'),
      1600 + (variant % 4) * 100,
      '合成租客' + row,
      row % 2 ? 0 : 12,
      38,
      '2026-12-01',
      57,
      800,
    ][i];

  function ledger(top: number, left: number, title = false) {
    const block = boxes.length;
    const header = top + Number(title);
    const col = (i: number) => left + i + (kind === 2 && i >= 2 ? gap : 0);
    const line = (n: number) =>
      header + 1 + n + (kind === 1 && n > 0 ? gap : 0);
    if (title) {
      put(top, left, '合成登记明细');
      merges.push(box(top, left, top, col(width - 1)));
    }

    for (let i = 0; i < width; i++) {
      // 同样的空白带既可能是分栏，也可能隔开只有租客锚点的第二份台账。
      // 后者不会在连通域检查中提前分离，能给切线分类器提供有空白的正例。
      const tenantOnly = title && variant % 4 >= 2;
      const field = tenantOnly && i === 0 ? 2 : tenantOnly && i === 2 ? 7 : i;
      const name = put(header, col(i), label(field));
      for (let n = 0; n < height; n++) {
        const blank = i === 1 && n === 1 && variant % 5 === 0;
        const raw = blank ? null : value(field, block * 10 + n);
        const ref = put(line(n), col(i), raw);
        marks.push({
          record: block + '/' + n,
          label: name,
          refs: [ref],
          key: columns[field][0],
          value: raw,
          action: blank ? 'blank' : 'auto',
        });
      }
    }

    boxes.push(box(top, left, line(height - 1), col(width - 1)));
  }

  function card(top: number, left: number, count: number, offset = 0) {
    const block = boxes.length;
    const disputed = kind === 8;
    let end = left;
    for (let n = 0; n < count; n++) {
      const ambiguity = disputed && n === count - 1;
      const i = ambiguity ? 7 : n + offset;
      const c = left + 2 * n + (kind === 3 && n >= height - 1 ? gap : 0);
      const name = put(top, c, label(i));
      const raw = value(i, block * 10);
      const refs = [put(top, c + 1, raw)];
      if (ambiguity) refs.push(put(top + 1, c, 600));
      marks.push({
        record: block + '/form',
        label: name,
        refs,
        key: columns[i][0],
        value: ambiguity ? null : raw,
        action: ambiguity
          ? 'confirm'
          : columns[i][0] === null
            ? 'exclude'
            : 'auto',
      });
      end = c + 1;
    }
    boxes.push(box(top, left, top + Number(disputed), end));
  }

  // 争议卡上方另放一张独立台账，保证每个家族的实质结构可区分。
  switch (kind) {
    case 3:
      card(0, 0, width + 1);
      break;
    case 6:
      card(0, 0, width);
      card(0, 2 * width + gap, height, variant % 4 >= 2 ? 1 : 0);
      break;
    case 7:
      card(0, 0, height);
      ledger(1, 0);
      break;
    case 8:
      ledger(0, 0);
      card(height + 1 + gap, 0, width + 1);
      break;
    default:
      ledger(0, 0);
      if (kind === 4) ledger(height + 1, 0);
      if (kind === 5) ledger(height + 1 + gap, 0, true);
      if (kind === 9) ledger(height + 2, width - 1, true);
  }

  const sheet = XLSX.utils.aoa_to_sheet(Array.from(rows, (row) => row ?? []));
  sheet['!merges'] = merges;
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, '合成登记');
  const bytes = XLSX.write(book, {
    type: 'buffer',
    bookType: 'xlsx',
  }) as Buffer;
  return { family, variant, bytes, boxes, marks };
}
