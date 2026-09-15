import { errorCategoryOf } from './error-category';

describe('错误类型推导', () => {
  it('日期列 → 日期', () => {
    expect(errorCategoryOf('请输入有效日期，如 2026-09-07', 'startDate')).toBe(
      '日期',
    );
    expect(errorCategoryOf('退租日期不能是未来日期', 'terminatedDate')).toBe(
      '日期',
    );
  });
  it('数值列 → 金额', () => {
    expect(
      errorCategoryOf(
        '须为非负数字，最多两位小数且小于 100 亿元',
        'totalAmount',
      ),
    ).toBe('金额');
    expect(errorCategoryOf('费用明细合计与原应收不一致', 'totalAmount')).toBe(
      '金额',
    );
  });
  it('枚举类字段 → 选项', () => {
    expect(errorCategoryOf('请选择固定期限、不定期或待核实', 'termType')).toBe(
      '选项',
    );
    expect(errorCategoryOf('请选择在住、已退租或待核实', 'occupancy')).toBe(
      '选项',
    );
    expect(errorCategoryOf('请选择月付、季付或年付', 'rentCycle')).toBe('选项');
    expect(
      errorCategoryOf(
        '请选择按表计费、固定费用或包含在租金内',
        'waterBillingMode',
      ),
    ).toBe('选项');
  });
  it('消息含「必填」→ 必填缺失', () => {
    expect(errorCategoryOf('必填，请补充原始资料', 'leaseRef')).toBe(
      '必填缺失',
    );
  });
  it('消息含编号/关联/不存在/不匹配/冲突 → 关联', () => {
    expect(
      errorCategoryOf('编号「B001」已有不同内容，请核对原批次，不能覆盖'),
    ).toBe('关联');
    expect(errorCategoryOf('房间「101」不存在，请先补入租约或创建房间')).toBe(
      '关联',
    );
    expect(
      errorCategoryOf(
        '关联数据存在错误，本行暂不导入。请先处理：历史账单 第2行',
      ),
    ).toBe('关联');
  });
  it('其余 → 其他', () => {
    expect(errorCategoryOf('内容过长（最多 1000 字）', 'note')).toBe('其他');
    expect(
      errorCategoryOf(
        '已收加减免不能超过原应收；退款、核销或超收请单独核对',
        'paidAmount',
      ),
    ).toBe('金额');
  });
});
