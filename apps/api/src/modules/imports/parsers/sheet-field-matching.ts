import { APARTMENT_IMPORT_COLUMNS } from '../sheets/apartment-import-columns';
import {
  IMPORT_COLUMNS,
  legacyLeaseColumns,
} from '../sheets/lease-import-columns';
import {
  LEGACY_ROOMS_SHEET_NAME,
  ROOM_IMPORT_COLUMNS,
  OPENING_BILL_IMPORT_COLUMNS,
} from '../sheets/operation-import-columns';
import { migrationSheets } from '../sheets/migration-sheets';
const apartmentCode = {
  field: 'apartmentCode',
  header: '公寓编号',
  required: false,
};
const aliases: Record<string, string[]> = {
  房间号: [
    '房号',
    '房间编号',
    '出租房号',
    '房间号码',
    '出租间编号',
    '几号房',
    '哪间房',
  ],
  公寓编号: ['公寓编码', '公寓代码', '项目编号'],
  公寓名称: ['公寓名', '项目名称', '物业名称', '公寓项目名称'],
  公寓地址: [
    '物业地址',
    '项目地址',
    '房屋坐落',
    '房屋地址',
    '房子在哪',
    '房子地址',
  ],
  房东姓名: [
    '业主姓名',
    '房东',
    '业主',
    '出租人姓名',
    '产权人姓名',
    '房东名字',
    '房主',
    '房主姓名',
  ],
  房东手机号: [
    '业主电话',
    '房东电话',
    '房东手机',
    '业主手机号',
    '出租人联系电话',
    '房东手机号码',
    '房主电话',
    '房东的电话',
  ],
  合同开始日期: ['拿房起始日', '拿房日期', '拿房合同起始日', '合同生效日'],
  合同结束日期: [
    '拿房到期日',
    '拿房合同到期日',
    '合同到期日期',
    '合同终止日期',
    '拿房合同哪天到期',
  ],
  实际接管日: ['实际接管日期', '实际接手日期', '哪天接手的'],
  整租租金: [
    '拿房租金',
    '房租',
    '租金',
    '月租金',
    '月租',
    '整租月租金',
    '拿房月租金',
    '每月给房东多少钱',
  ],
  付款周期: [
    '租金支付周期',
    '付租周期',
    '交租周期',
    '多久交一次房租',
    '几个月交一次租',
  ],
  每期付款日: ['每期交租日', '每期付租日', '几号交租', '每月几号交房租'],
  账单已结清月份: ['已结清至月份', '最后结清月份', '账结到几月'],
  起收租日期: ['开始收租日期', '起收租日'],
  递增规则JSON: ['租金递增规则JSON', '租金递增方案JSON'],
  付房东押金: ['房东合同押金', '应付房东押金', '要给房东多少押金'],
  房东押金实际余额: [
    '已付房东押金余额',
    '房东押金余额',
    '押金还有多少在房东那',
  ],
  租客通用水费单价: ['默认水费单价', '租客默认水价'],
  租客通用电费单价: ['默认电费单价', '租客默认电价'],
  '租客通用管理费（元/月）': ['默认月管理费', '租客默认月管理费'],
  '租客通用卫生费（元/月）': ['默认月卫生费', '租客默认月卫生费'],
  '租客通用网费（元/月）': ['默认月网费', '租客默认月网费'],
  租客姓名: [
    '租户姓名',
    '承租人',
    '租客',
    '租户',
    '承租人姓名',
    '房客姓名',
    '房客',
    '租客名字',
    '谁租的',
  ],
  租客手机号: [
    '承租人电话',
    '租户电话',
    '租客电话',
    '租户手机号',
    '房客手机号',
    '承租人联系电话',
    '房客电话',
    '租客手机',
    '房客的电话',
  ],
  租约开始日期: [
    '起租日',
    '租赁起始日',
    '租赁开始日期',
    '起租日期',
    '租期开始日',
    '从哪天起租',
    '哪天开始租的',
  ],
  租约结束日期: [
    '租约到期日',
    '租赁结束日期',
    '租期截止日',
    '租赁到期日',
    '租到哪天',
  ],
  到期自动续租: ['是否自动续租', '到期是否续租', '到期自动续不续'],
  租金: [
    '月租金',
    '月租',
    '房租',
    '租客月租金',
    '合同月租金',
    '一个月房租',
    '每月房租',
    '房租一个月多少钱',
  ],
  房租押金: ['租房押金', '租赁押金', '租约押金', '房租押了多少'],
  当前钥匙押金: ['钥匙押金', '钥匙保证金', '钥匙押了多少钱'],
  持有钥匙数: [
    '持有钥匙数量',
    '租客持钥匙数',
    '手上几把钥匙',
    '租客拿了几把钥匙',
  ],
  水费单价: [
    '水价',
    '每吨水费',
    '水费单价(元/吨)',
    '水多少钱一吨',
    '一吨水多少钱',
  ],
  水表上期读数: [
    '水表底数',
    '水表初始读数',
    '上期水表读数',
    '水表起始读数',
    '上次水表数',
    '上次水表抄数',
  ],
  电费单价: [
    '电价',
    '每度电费',
    '电费单价(元/度)',
    '电多少钱一度',
    '一度电多少钱',
  ],
  电表上期读数: [
    '电表底数',
    '电表初始读数',
    '上期电表读数',
    '电表起始读数',
    '上次电表数',
    '上次电表抄数',
  ],
  '管理费（元/月）': ['月管理费', '每月管理费'],
  '卫生费（元/月）': ['月卫生费', '每月卫生费'],
  '网费（元/月）': ['月网费', '每月网络费', '一个月网费'],
  当前房态: ['房态', '房间状态', '出租状态', '房间出租状态'],
  卧室数: ['卧室数量', '卧室间数', '几室', '几个卧室'],
  卫生间数: ['卫生间数量', '卫浴间数', '几卫', '几个厕所'],
  起居室数: ['客厅数', '客厅数量', '起居室数量', '几厅', '几个客厅'],
  自动交接日: ['自动交接日期', '自动办理交接日'],
  本次空置开始日: ['空置起始日', '空置开始日期', '从哪天空的', '空房起始日'],
  来源费用名称: ['原费用名称', '合同费用名称'],
  费用类型: ['费用类别', '费用项目', '账单类型', '费项类别'],
  收付方向: ['收支方向', '应收应付方向', '账单收付方向', '收钱还是付钱'],
  费用账期: ['账期', '账单所属月份', '账单账期', '算哪个月的', '几月份的账'],
  账单金额: ['账单总额', '本期账单金额', '这单多少钱', '这笔账多少钱'],
  已结清金额: ['已结算金额', '已结清账款金额', '已经结了多少钱'],
  付款截止日: [
    '账单到期日',
    '最迟付款日期',
    '付款截止日期',
    '最晚哪天交',
    '最迟哪天付',
  ],
};
export const targets = migrationSheets.map((sheet) => ({
  ...sheet,
  columns: [...sheet.columns, apartmentCode],
}));
export const semanticCatalog = targets.map((target) => ({
  target: target.key,
  columns: target.columns.map((column) => ({
    key: column.field,
    names: [column.header, ...(aliases[column.header] ?? [])],
  })),
}));
export const fieldLabels = new Set(
  targets.flatMap(({ columns }) =>
    columns.flatMap(({ header }) => [
      normalizeHeader(header),
      ...(aliases[header] ?? []),
    ]),
  ),
);
export const legacyBillingMonth = '已出账至月份';

export function normalizeHeader(value: string) {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/^\*\s*/, '')
    .replace(/\(应[收付]时\)$/, '')
    .replace(/\s+/g, '');
}

const templateColumns = {
  apartments: APARTMENT_IMPORT_COLUMNS,
  leases: IMPORT_COLUMNS,
  rooms: ROOM_IMPORT_COLUMNS,
  openingBills: OPENING_BILL_IMPORT_COLUMNS,
};

export function isTemplateSheet(
  name: string,
  target: (typeof targets)[number],
) {
  return (
    name.trim() === target.title ||
    (target.key === 'rooms' && name.trim() === LEGACY_ROOMS_SHEET_NAME) ||
    (target.key === 'openingBills' && name.trim() === '期初未结账单')
  );
}

/** 系统导出的标识仅能在原目标表的同名列上回读。 */
export function templateColumn(
  name: string,
  label: string,
  target: (typeof targets)[number],
) {
  if (!isTemplateSheet(name, target)) return;
  const legacy =
    target.key === 'leases'
      ? (
          { 押金: '房租押金', 钥匙押金: '当前钥匙押金' } as Record<
            string,
            string
          >
        )[label]
      : undefined;
  if (target.key === 'leases') {
    const column = [...IMPORT_COLUMNS, ...legacyLeaseColumns].find(
      (col) => normalizeHeader(col.header) === (legacy ?? label),
    );
    if (column || !label || label === legacyBillingMonth) return column;
    const name = label.replace(/^月费[:：]/, '');
    return { field: 'monthlyFee:' + name, header: '月费：' + name };
  }
  return templateColumns[target.key].find(
    (c) => normalizeHeader(c.header) === (legacy ?? label),
  );
}

/** 匹配只使用字段标题及已知别名；重复指向同一目标的来源列均留待核对。 */
export function suggestFields(
  name: string,
  headers: string[],
  target: (typeof targets)[number],
) {
  const matches = headers.map((header) => {
    const label = normalizeHeader(header);
    const templateField = templateColumn(name, label, target)?.field;
    if (templateField && !templateField.startsWith('monthlyFee:'))
      return templateField;
    return (
      target.columns.find(
        ({ header: title }) =>
          normalizeHeader(title) === label || aliases[title]?.includes(label),
      )?.field ??
      templateField ??
      ''
    );
  });
  // 公寓详情同时列出泛称和整租租金时，采用明确标注的整租金额。
  if (target.key === 'apartments') {
    const exactRent = headers.map(
      (header) => normalizeHeader(header) === '整租租金',
    );
    if (exactRent.includes(true)) {
      matches.forEach((field, i) => {
        if (field === 'rentAmount' && !exactRent[i]) matches[i] = '';
      });
    }
  }
  return matches.map((field) =>
    matches.indexOf(field) === matches.lastIndexOf(field) ? field : '',
  );
}
