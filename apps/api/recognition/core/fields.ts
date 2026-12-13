/** @file 集中定义业务字段、别名和排除条件，供规则匹配和向量匹配共用。 */

import type { FieldKey, SourceField } from './types.ts';

/** 业务字段唯一来源，字段键、别名、类型和语义定义共同用于映射与校验。 */
export const fields = {
  roomNo: {
    kind: 'id',
    aliases: ['房号', '房间号', '房间编号'],
    definition: '房间标识，必须保留前导零',
  },
  tenantName: {
    kind: 'text',
    aliases: ['租客', '租客姓名', '承租人'],
    definition: '承租人的姓名',
  },
  startDate: {
    kind: 'date',
    aliases: ['起租日期', '租约开始日期', '合同开始日期'],
    definition: '合同开始日期',
  },
  rentAmount: {
    kind: 'amount',
    aliases: ['租金', '月租', '房租', '合同月租'],
    definition: '合同约定的租金，不是应收或实收',
  },
  depositAmount: {
    kind: 'amount',
    aliases: ['押金', '房租押金', '租赁押金'],
    definition: '合同约定的房租押金，不是实际余额',
  },
  waterBaseline: {
    kind: 'amount',
    aliases: ['水表上期', '水表上期读数', '上期水表', '起始水表读数'],
    definition: '上期或起始水表读数，不是本期读数',
  },
  powerBaseline: {
    kind: 'amount',
    aliases: ['电表上期', '电表上期读数', '上期电表', '起始电表读数'],
    definition: '上期或起始电表读数，不是本期读数',
  },
  receivableAmount: {
    kind: 'amount',
    aliases: ['应收金额', '本月应收', '应收租金'],
    definition: '应收金额，实验字段，不是合同租金或到账',
    labOnly: true,
  },
  receivedAmount: {
    kind: 'amount',
    aliases: ['实收金额', '本月实收', '实收租金'],
    definition: '实际到账金额，实验字段，不是合同租金或应收',
    labOnly: true,
  },
};

/** 统一标签的字符宽度、大小写和常见标记，保留原始单元格内容。 */
export const norm = (v: unknown) =>
  String(v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v))
    .normalize('NFKC')
    .replace(/[\s:：*]/gu, '')
    .toLowerCase();

export const alias = (s: unknown) =>
  Object.entries(fields).find(([, f]) =>
    f.aliases.some((a) => norm(a) === norm(s)),
  )?.[0] as FieldKey | undefined;

/** 本期读数、押金余额和实际押金不能直接用作期初读数或合同押金。 */
export const guard = (s: unknown) =>
  /水表本期|本期水表|电表本期|本期电表|押金.*余额|实际.*押金/u.test(norm(s));

/** 明确标注应收或实收的标签只能映射到对应金额。 */
export function compatible(key: string, label: string) {
  if (guard(label)) return false;
  const s = norm(label);
  if (/应收/u.test(s)) return key === 'receivableAmount';
  if (/实收|到账/u.test(s)) return key === 'receivedAmount';
  return true;
}

// 排除依据绑定业务用途。未识别的标签继续保留供复核。
const exclusions: [RegExp, string][] = [
  [
    /租金.*(涨幅|折扣|减免|差额|合计|小计)|免租|优惠租金|年度租金|年租金/,
    '租金调整、优惠或非月度口径',
  ],
  [
    /(门禁|钥匙|门卡|宠物|水电|家具|车位|设备|装修|电器|遥控器).*(押金|保证金)/,
    '专项押金不属于房租押金',
  ],
  [
    /电话|手机|证件|身份证|代理人|联系人|共同居住|经办人|出租人姓名/,
    '人员角色或身份属性不符',
  ],
  [
    /(装修|付款|签署|签订|终止|结束|到期).*(日|时间)|合同终止/,
    '日期所属事件不是起租',
  ],
  [
    /水费|电费|水价|电价|[水电]表.*(单价|用量|本月|末次)|(?:本月|当月|本次|结算).*[水电]表/,
    '费用、用量或非期初读数',
  ],
  [
    /欠款|欠缴|滞纳|违约|代收|减免|应收押金|未收|未到账|退款|应退|已退|押金退款|剩余押金/,
    '其他费用或收退状态',
  ],
];

export function exclusion(label: string) {
  if (guard(label)) return '受保护的非目标字段';
  return exclusions.find(([re]) => re.test(norm(label)))?.[1];
}

/** 检查值的形态，拦截被误当作金额的百分比或被误当作姓名的联系方式。 */
export function incompatibleValue(key: FieldKey, f: SourceField) {
  const value = String(f.raw ?? '').trim();
  if (
    fields[key].kind === 'amount' &&
    (/%|％/.test(f.display ?? '') || /%/.test(f.format ?? ''))
  )
    return true;
  if (
    key === 'tenantName' &&
    (/^\+?[\d -]{7,}$/.test(value) ||
      /^\d{17}[\dX]$/i.test(value) ||
      value.includes('@'))
  )
    return true;

  return false;
}
