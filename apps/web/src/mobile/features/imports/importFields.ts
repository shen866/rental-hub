export type ImportField = {
  field: string;
  label: string;
  kind: 'text' | 'number' | 'date';
  required?: boolean;
};
export type ImportRow = Record<string, unknown>;

export const importSheets = [
  {
    key: 'apartments',
    title: '公寓台账',
    fields: [
      ['apartmentCode', '公寓编号', 'text', true],
      ['apartmentName', '公寓名称', 'text', true],
      ['address', '公寓地址', 'text'],
      ['landlordName', '房东姓名', 'text', true],
      ['landlordPhone', '房东手机号', 'text'],
      ['startDate', '合同开始日期', 'date', true],
      ['endDate', '合同结束日期', 'date', true],
      ['rentAmount', '整租租金', 'number', true],
      ['rentCycle', '付款周期', 'text'],
      ['rentStartDate', '起收租日期', 'date'],
      ['depositAmount', '付房东押金', 'number'],
      ['utilityBillingMode', '水电结算方式', 'text'],
      ['waterUnitPrice', '总表水费单价', 'number'],
      ['powerUnitPrice', '总表电费单价', 'number'],
      ['waterBaseline', '总表水表读数', 'number'],
      ['powerBaseline', '总表电表读数', 'number'],
      ['note', '备注', 'text'],
    ],
  },
  {
    key: 'leases',
    title: '租约台账',
    fields: [
      ['leaseRef', '租约编号', 'text'],
      ['apartmentCode', '公寓编号', 'text', true],
      ['roomNo', '房间号', 'text', true],
      ['tenantName', '租客姓名', 'text'],
      ['tenantPhone', '租客手机号', 'text'],
      ['startDate', '租约开始日期', 'date', true],
      ['endDate', '租约结束日期', 'date'],
      ['rentAmount', '租金', 'number', true],
      ['managementFee', '管理费', 'number'],
      ['networkFee', '网费', 'number'],
      ['sanitationFee', '卫生费', 'number'],
      ['depositAmount', '押金', 'number'],
      ['keyDepositAmount', '钥匙押金', 'number'],
      ['waterUnitPrice', '水费单价', 'number', true],
      ['powerUnitPrice', '电费单价', 'number', true],
      ['waterBaseline', '水表上期读数', 'number', true],
      ['powerBaseline', '电表上期读数', 'number', true],
      ['note', '备注', 'text'],
    ],
  },
].map((sheet) => ({
  ...sheet,
  fields: sheet.fields.map(
    ([field, label, kind, required]) =>
      ({ field, label, kind, required }) as ImportField,
  ),
}));

export function sheetRows(rows: unknown, sheet: string): ImportRow[] {
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return [];
  const value = (rows as Record<string, unknown>)[sheet];
  return Array.isArray(value) ? (value as ImportRow[]) : [];
}

export function displayValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  if (value == null) return '—';
  return JSON.stringify(value);
}
