/** @file 构造基础回归、布局难例和演示工作簿，并维护人工标注。 */

import type { WorkBook } from 'xlsx';
import XLSX from 'xlsx';
import type { FieldKey, Value } from '../core/types.ts';
import type { Baseline } from './workbooks.ts';

// 每项人工标注依次为记录、标签格、业务键、规范值、来源格。null 键表示 Schema 应排除它。
export const families: Baseline[] = [
  {
    sheet: '调试横账',
    family: '横向合同台账',
    split: 'dev',
    range: 'A1:C3',
    kind: 'detail',
    axis: 'column',
    headerLine: 1,
    rows: [
      ['房号', '008', '009'],
      ['合同月租', 1600, 1600],
      ['电表上期', 0, 15],
    ],
    truth: [
      [2, 'A1', 'roomNo', '008', 'B1'],
      [2, 'A2', 'rentAmount', 1600, 'B2'],
      [2, 'A3', 'powerBaseline', 0, 'B3'],
      [3, 'A1', 'roomNo', '009', 'C1'],
      [3, 'A2', 'rentAmount', 1600, 'C2'],
      [3, 'A3', 'powerBaseline', 15, 'C3'],
    ],
  },
  {
    sheet: '留出月结',
    family: '纵向房间月结单',
    split: 'test',
    range: 'A1:G3',
    kind: 'detail',
    axis: 'row',
    headerLine: 1,
    rows: [
      [
        '房号',
        '合同月租',
        '应收金额',
        '已入账金额',
        '水表上期',
        '本期水表',
        '押金',
      ],
      [1, 2100, 2180, 0, 0, 14, null],
      ['002', 2100, 2190, 2190, 14, 30, 0],
    ],
    formats: { A2: '000' },
    truth: [
      [2, 'A1', 'roomNo', '001', 'A2'],
      [2, 'B1', 'rentAmount', 2100, 'B2'],
      [2, 'C1', 'receivableAmount', 2180, 'C2'],
      [2, 'D1', 'receivedAmount', 0, 'D2'],
      [2, 'E1', 'waterBaseline', 0, 'E2'],
      [2, 'F1', null, 14, 'F2'],
      [2, 'G1', 'depositAmount', null, 'G2'],
      [3, 'A1', 'roomNo', '002', 'A3'],
      [3, 'B1', 'rentAmount', 2100, 'B3'],
      [3, 'C1', 'receivableAmount', 2190, 'C3'],
      [3, 'D1', 'receivedAmount', 2190, 'D3'],
      [3, 'E1', 'waterBaseline', 14, 'E3'],
      [3, 'F1', null, 30, 'F3'],
      [3, 'G1', 'depositAmount', 0, 'G3'],
    ],
  },
  {
    sheet: '留出交接',
    family: '交接卡片',
    split: 'test',
    range: 'A1:D5',
    kind: 'form',
    rows: [
      ['房号', '003'],
      ['合同月租', '水表上期'],
      [2300, 0],
      [null, null, '押金', '￥800'],
      [null, null, 700],
    ],
    truth: [
      ['form', 'A1', 'roomNo', '003', 'B1'],
      ['form', 'A2', 'rentAmount', 2300, 'A3'],
      ['form', 'B2', 'waterBaseline', 0, 'B3'],
      ['form', 'C4', 'depositAmount', 800, 'D4', 'confirm'],
    ],
  },
];

// 同一家族的紧凑变体放在同一分组，验证配对和方向判断。
families.push({
  sheet: '留出紧凑交接',
  family: '交接卡片',
  split: 'test',
  range: 'A1:B5',
  kind: 'form',
  rows: [
    ['房号', '003'],
    ['合同月租', '水表上期'],
    [2300, 0],
    ['押金', '￥800'],
    [700],
  ],
  truth: [
    ['form', 'A1', 'roomNo', '003', 'B1'],
    ['form', 'A2', 'rentAmount', 2300, 'A3'],
    ['form', 'B2', 'waterBaseline', 0, 'B3'],
    ['form', 'A4', 'depositAmount', 800, 'B4', 'confirm'],
  ],
});

/** 按基础用例生成工作表，保留用于检验前导零的单元格格式。 */
export function evaluationBook() {
  const book = XLSX.utils.book_new();
  for (const f of families) {
    const ws = XLSX.utils.aoa_to_sheet(f.rows);
    for (const [ref, format] of Object.entries(f.formats ?? {}))
      (ws[ref] as import('xlsx').CellObject).z = format;
    XLSX.utils.book_append_sheet(book, ws, f.sheet);
  }

  return book;
}

/** 单张布局回归表的输入和完整预期，覆盖自动填写以及区域或字段级复核。 */
export interface Card {
  /** 唯一工作表名，用于拼接报告中的区域和记录标识。 */
  name: string;
  /** 按行排列的原始输入，null 保留有意布置的空格。 */
  rows: (Value | null)[][];
  /** 按识别顺序列出区域范围及其方向或类型。明细用 row、column，其他用 form、unknown。 */
  regions: [string, string][];
  /** 每项依次为去掉工作表前缀的记录标识、业务键、规范值、来源引用。额外填写也会计错。 */
  auto: [string, FieldKey, Value, string][];
  /** 应交给用户确认的项目。整块未知时按范围核对，单个字段有歧义时还核对完整候选集合。 */
  review?: (
    | {
        /** 预期保持未知的区域范围，按工作表名与范围定位。 */
        range: string;
        /** 报告必须在该区域返回的结构问题代码。 */
        reason: string;
      }
    | {
        /** 省略工作表名前缀的记录标识，包含区域范围与记录位置。 */
        record: string;
        /** 应留给用户确认的业务键，自动填入会使此项召回失败。 */
        key: FieldKey;
        /** 争议标签的格子引用，用于定位准确的来源字段。 */
        label: string;
        /** 预期的配对原因码，需与来源字段的 reason 对应。 */
        reason: string;
        /** 预期的非空候选引用，按字符串升序列出，评分时将实际引用排序后逐项比较。 */
        options: string[];
      }
  )[];
}

// 每张表单独标注区域、所有应填字段，以及需要用户判断的具体对象。
export const cards: Card[] = [
  {
    name: '紧贴账单',
    rows: [
      ['房号', '003'],
      ['合同月租', '水表上期'],
      [2300, 0],
      ['房号', '应收金额', '实收金额'],
      ['003', 2300, 0],
      ['005', 2200, 100],
    ],
    regions: [
      ['A1:B3', 'form'],
      ['A4:C6', 'row'],
    ],
    auto: [
      ['A1:B3:form', 'roomNo', '003', 'B1'],
      ['A1:B3:form', 'rentAmount', 2300, 'A3'],
      ['A1:B3:form', 'waterBaseline', 0, 'B3'],
      ['A4:C6:5', 'roomNo', '003', 'A5'],
      ['A4:C6:5', 'receivableAmount', 2300, 'B5'],
      ['A4:C6:5', 'receivedAmount', 0, 'C5'],
      ['A4:C6:6', 'roomNo', '005', 'A6'],
      ['A4:C6:6', 'receivableAmount', 2200, 'B6'],
      ['A4:C6:6', 'receivedAmount', 100, 'C6'],
    ],
  },
  {
    name: '跨空行台账',
    rows: [['房号', '月租'], ['001', 1800], [], [], ['002', 1800]],
    regions: [['A1:B5', 'row']],
    auto: [
      ['A1:B5:2', 'roomNo', '001', 'A2'],
      ['A1:B5:2', 'rentAmount', 1800, 'B2'],
      ['A1:B5:5', 'roomNo', '002', 'A5'],
      ['A1:B5:5', 'rentAmount', 1800, 'B5'],
    ],
  },
  {
    name: '跨空列台账',
    rows: [
      ['房号', '001', null, null, '002'],
      ['押金', 0, null, null, 100],
    ],
    regions: [['A1:E2', 'column']],
    auto: [
      ['A1:E2:2', 'roomNo', '001', 'B1'],
      ['A1:E2:2', 'depositAmount', 0, 'B2'],
      ['A1:E2:5', 'roomNo', '002', 'E1'],
      ['A1:E2:5', 'depositAmount', 100, 'E2'],
    ],
  },
  {
    name: '右下同为金额',
    rows: [
      ['房号', '006', '押金', 900],
      [null, null, 800],
    ],
    regions: [['A1:D2', 'form']],
    auto: [['A1:D2:form', 'roomNo', '006', 'B1']],
    review: [
      {
        record: 'A1:D2:form',
        key: 'depositAmount',
        label: 'C1',
        reason: 'ambiguous_candidates',
        options: ['C2', 'D1'],
      },
    ],
  },
  {
    name: '仅左侧有值',
    rows: [[900, '押金']],
    regions: [['A1:B1', 'form']],
    auto: [],
    review: [
      {
        record: 'A1:B1:form',
        key: 'depositAmount',
        label: 'B1',
        reason: 'no_clear_adjacent_value',
        options: [],
      },
    ],
  },
  {
    name: '重复表单锚点',
    rows: [['房号', '001', '房号', '002']],
    regions: [['A1:D1', 'unknown']],
    auto: [],
    review: [{ range: 'A1:D1', reason: 'multiple_form_anchors' }],
  },
];

/** 将布局难例追加到同一工作簿，便于按工作表名称对照标注。 */
export function addLayoutSheets(book: WorkBook) {
  for (const c of cards)
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(c.rows), c.name);
}

const book_new = XLSX.utils.book_new.bind(XLSX.utils);
const book_append_sheet = XLSX.utils.book_append_sheet.bind(XLSX.utils);
const aoa_to_sheet = XLSX.utils.aoa_to_sheet.bind(XLSX.utils);
const decode_range = XLSX.utils.decode_range.bind(XLSX.utils);
const RANGE = decode_range;

/** 构造演示用的横表、纵表、表单和合同与账单共存的工作表。 */
export function fixtureBook() {
  const b = book_new();
  const vertical = aoa_to_sheet([
    [
      '房号',
      '租客姓名',
      '租约开始日期',
      '月租',
      '水表上期',
      '电表上期',
      '水表本期',
    ],
    ['001', '样例甲', '2027-01-01', 2200, 0, 18, 99],
    ['002', '样例乙', '2027-02-01', 2200, 23, 28, 100],
    ['合计', '', '', 4400],
  ]);

  const mixed = aoa_to_sheet([
    ['合同示例'],
    ['房号', null, '003'],
    ['租约开始日期', null, '2027-02-03'],
    ['租客姓名', null, '样例丙'],
    ['月租', null, '水表本期'],
    [2300, null, 99],
    ['水表上期', 0],
    ['电表上期', 5],
    [],
    [],
    ['房号', '本月应收', '实收金额'],
    ['003', 2300, 0],
  ]);
  mixed['!merges'] = [
    RANGE('A1:C1'),
    RANGE('A2:B2'),
    RANGE('A3:B3'),
    RANGE('A4:B4'),
    RANGE('A5:B5'),
    RANGE('A6:B6'),
  ];

  const horizontal = aoa_to_sheet([
    ['房号', '004', '005'],
    ['租约开始日期', '2027-03-01', '2027-04-01'],
    ['合同月租', 2500, 2500],
    ['水表上期读数', 11, 12],
    ['电表上期读数', 21, 22],
    ['房租押金', 2500, 2500],
  ]);

  const mystery = aoa_to_sheet([['备注'], ['仅供实验，不是合同']]);

  for (const [sheet, name] of [
    [vertical, '纵版租约'],
    [mixed, '合同加账单'],
    [horizontal, '横版租约'],
    [mystery, '未知区域'],
  ] as const)
    book_append_sheet(b, sheet, name);

  return b;
}

/** 演示真值依次为记录标识、业务字段、预期值和来源坐标。 */
export const gold: [string, FieldKey, Value, string][] = [
  ['纵版租约!A1:G4:2', 'roomNo', '001', 'A2'],
  ['纵版租约!A1:G4:2', 'rentAmount', 2200, 'D2'],
  ['纵版租约!A1:G4:2', 'waterBaseline', 0, 'E2'],
  ['纵版租约!A1:G4:3', 'rentAmount', 2200, 'D3'],
  ['合同加账单!A1:C8:form', 'roomNo', '003', 'C2'],
  ['合同加账单!A1:C8:form', 'rentAmount', 2300, 'A6:B6'],
  ['合同加账单!A1:C8:form', 'waterBaseline', 0, 'B7'],
  ['合同加账单!A11:C12:12', 'receivableAmount', 2300, 'B12'],
  ['合同加账单!A11:C12:12', 'receivedAmount', 0, 'C12'],
  ['横版租约!A1:C6:2', 'rentAmount', 2500, 'B3'],
  ['横版租约!A1:C6:3', 'rentAmount', 2500, 'C3'],
];
