import * as XLSX from 'xlsx';
import { migrationSheets } from '../migration-sheets';
import {
  MAX_IMPORT_ROWS,
  type ImportColumnDescriptor,
} from '../types/history-row.type';

export const INSTRUCTIONS_SHEET_NAME = '填写说明';

export function migrationColumnTitle(column: ImportColumnDescriptor) {
  if (column.requiredForDirection)
    return `* ${column.header}（${column.requiredForDirection}时）`;
  return column.required ? `* ${column.header}` : column.header;
}

/** 首页汇总录入步骤及各表的全部字段，列名和字段提示与业务表共用定义。 */
export function buildInstructionsSheet() {
  const overview = [
    [
      '填写步骤',
      '在后面四张业务表填写数据，从第 2 行开始，每行一条记录。保留工作表名称和表头。',
    ],
    [
      '文件限制',
      `使用 .xlsx 文件，单个文件最多 5 MB，每张业务表最多 ${MAX_IMPORT_ROWS} 行。按公寓拆分时请将关联记录放在同一批次。`,
    ],
    [
      '字段格式',
      '* 表示必填，带“应收时”或“应付时”的字段按收付方向填写。日期使用 YYYY-MM-DD，编号、房间号和手机号按文本填写以保留前导零。',
    ],
    [
      '公寓台账',
      '每行填写一套公寓及其拿房合同。公寓编号在本批内唯一，新建公寓须填地址。合同须已开始且结束日晚于今天，已有生效拿房合同的公寓不能重复接管。',
    ],
    [
      '出租单元',
      '用公寓编号和房间号关联租约。房态填写“已租”时，在本批租约台账中填写对应的在住租约。',
    ],
    [
      '租约台账',
      '只填写仍在住的租约。新增时可指定新建租约编号，留空则自动分配。更新已迁入租约时填写租约编号。',
    ],
    [
      '租约接管',
      '已过结束日的在住租约按不定期接管。租客姓名或手机号缺失时会建立占位档案。押金填接管日实际余额，水电表底可以填 0。',
    ],
    [
      '期初未结账单',
      '每行填写一笔未结费用。应收按租约编号关联，应付按公寓编号关联。已核销金额填接管前已结清的部分，介于 0 与账单金额之间。',
    ],
    [
      '上传与确认',
      '上传后先核对批次，按工作表和行号修正校验问题。确认提交后整批生效。',
    ],
  ];
  const fields = migrationSheets.flatMap(({ title, columns }) =>
    columns.map((column) => [
      title,
      migrationColumnTitle(column),
      column.date ? 'YYYY-MM-DD' : column.numeric ? '数值' : '文本',
      column.note,
    ]),
  );
  const sheet = XLSX.utils.aoa_to_sheet([
    ...overview,
    [],
    ['工作表', '字段名称', '填写格式', '字段说明'],
    ...fields,
  ]);
  sheet['!merges'] = overview.map((_, r) => ({
    s: { r, c: 1 },
    e: { r, c: 3 },
  }));
  sheet['!cols'] = [{ wch: 17 }, { wch: 33 }, { wch: 15 }, { wch: 82 }];
  return sheet;
}
