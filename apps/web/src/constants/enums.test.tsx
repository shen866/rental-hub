import { BILL_CATEGORY, BILL_STATUS, enumLabel, enumOptions } from './enums';

describe('enumLabel', () => {
  it('返回枚举对应的中文标签', () => {
    expect(enumLabel(BILL_STATUS, 'UNPAID')).toBe('未收');
    expect(enumLabel(BILL_CATEGORY, 'RENT')).toBe('租金');
  });

  it('未知值原样返回', () => {
    expect(enumLabel(BILL_STATUS, 'UNKNOWN_STATUS')).toBe('UNKNOWN_STATUS');
  });

  it('null/undefined 渲染为占位符', () => {
    expect(enumLabel(BILL_STATUS, null)).toBe('-');
    expect(enumLabel(BILL_STATUS, undefined)).toBe('-');
  });
});

describe('enumOptions', () => {
  it('生成 antd Select 的 label/value 选项', () => {
    expect(enumOptions(BILL_STATUS)).toEqual([
      { label: '待退款', value: 'REFUND_PENDING' },
      { label: '待核实', value: 'UNVERIFIED' },
      { label: '未收', value: 'UNPAID' },
      { label: '待抄表', value: 'PENDING' },
      { label: '已收', value: 'PAID' },
      { label: '已作废', value: 'VOID' },
      { label: '已核销', value: 'WRITTEN_OFF' },
    ]);
  });
});
