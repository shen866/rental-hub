/** @file 生成字段语义测试，覆盖近义表达和字面相似但应排除的表达。 */

import type { WorkBook } from 'xlsx';
import type { FieldKey, Value } from '../core/types.ts';
import type { Probe } from './workbooks.ts';
import XLSX from 'xlsx';

// 每张表以两个固定表头支撑区域识别，仅给第三列的独立映射任务计分。
const probeRows: [string, string, FieldKey | null, Value?][] = [
  ['租客合同', '每月租金', 'rentAmount'],
  ['租赁合同', '月租金', 'rentAmount'],
  ['签约清单', '房屋租金', 'rentAmount'],
  ['租客合同', '租房押金', 'depositAmount'],
  ['签约清单', '保证金', 'depositAmount'],
  ['租客合同', '合同起始日期', 'startDate', '2026-11-01'],
  ['租赁登记', '起租日', 'startDate', '2026-12-01'],
  ['租赁登记', '承租人姓名', 'tenantName', '样例甲'],
  ['抄表记录', '上月水表读数', 'waterBaseline', 0],
  ['抄表记录', '上次电表读数', 'powerBaseline', 36],
  ['交房登记', '初始水表读数', 'waterBaseline', 12],
  ['交房登记', '电表初始读数', 'powerBaseline', 5],
  ['收款清单', '实际到账', 'receivedAmount'],
  ['账单明细', '已收金额', 'receivedAmount'],
  ['收款清单', '实收款项', 'receivedAmount'],
  ['账单明细', '应收款项', 'receivableAmount'],
  ['月结清单', '应收总金额', 'receivableAmount'],
  ['收款清单', '实际收款金额', 'receivedAmount'],
  ['房东合同', '每月租金', null],
  ['业主合同', '月租金', null],
  ['房东登记', '出租人姓名', null, '样例乙'],
  ['退房清单', '剩余押金', null],
  ['退房清单', '应退押金', null],
  ['合同台账', '合同结束日期', null, '2026-12-31'],
  ['抄表记录', '本期电表读数', null],
  ['抄表记录', '本月水表读数', null],
  ['收款清单', '欠缴金额', null],
  ['收款清单', '退款金额', null],
  ['往来清单', '金额', null],
  ['费用清单', '租金合计', null],
  ['合同台账', '押金余额', null],
  ['房屋登记', '联系人姓名', null, '样例丙'],
];

export const probes: Probe[] = probeRows.map(
  ([title, label, key, value = 2100], i) => ({
    sheet: title + '-' + (i + 1),
    label,
    key,
    value,
  }),
);

/** 用两个固定字段稳定列表方向，把待测标签放到第三列。 */
export function addProbes(book: WorkBook) {
  for (const { sheet, label, value } of probes) {
    const [anchor, sample] = label.includes('日')
      ? ['租客', '样例甲']
      : ['起租日期', '2026-10-01'];
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['房号', anchor, label],
        ['001', sample, value],
      ]),
      sheet,
    );
  }
}

// 单独保留两类新布局，整组参与验证。表单标签带冒号以便既有扫描器识别。
const validationRows: [
  'column' | 'form',
  string,
  string,
  FieldKey | null,
  Value,
][] = [
  ['column', '入住明细', '租户姓名', 'tenantName', '样例丁'],
  ['column', '入住明细', '每月房租', 'rentAmount', 1980],
  ['column', '交付抄表', '水表期初读数', 'waterBaseline', 0],
  ['column', '交付抄表', '当月电表读数', null, 56],
  ['column', '到期清单', '租约到期日期', null, '2027-06-01'],
  ['column', '账单核销', '未到账金额', null, 200],
  ['column', '业主清册', '每月房租', null, 1880],
  ['column', '房源统计', '房租小计', null, 3300],
  ['form', '收款回执', '已到账金额', 'receivedAmount', 1960],
  ['form', '签约凭证', '租赁保证金', 'depositAmount', 1600],
  ['form', '签约凭证', '租约起始日期', 'startDate', '2026-11-01'],
  ['form', '入住凭证', '上次水表读数', 'waterBaseline', 19],
  ['form', '收款回执', '应退金额', null, 130],
  ['form', '收款回执', '押金退款', null, 800],
  ['form', '入住凭证', '本次水表读数', null, 26],
  ['form', '签约凭证', '紧急联系人姓名', null, '样例戊'],
];

export const validation: Probe[] = validationRows.map(
  ([layout, title, label, key, value], i) => ({
    sheet: title + '验证' + (i + 1),
    layout,
    label,
    key,
    value,
  }),
);

/** 按验证布局放置目标标签和值，让相同的评分方法覆盖表单和横表。 */
export function addValidation(book: WorkBook) {
  for (const { layout, sheet, label, value } of validation) {
    const rows =
      layout === 'form'
        ? [['房号', '007', label + '：', value]]
        : [
            ['房号', '007'],
            ['押金', 1000],
            [label, value],
          ];
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), sheet);
  }
}
