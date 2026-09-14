import { Injectable } from '@nestjs/common';
import { businessToday } from '../../../common/utils/date.util';
import {
  BILL_COLUMNS,
  LEASE_COLUMNS,
  READING_COLUMNS,
  type ColumnDescriptor,
} from '../parsers/history-excel.parser';
import {
  type HistoryParseResult,
  type HistoryValidationError,
} from '../types/history-row.type';
export type { HistoryValidationError } from '../types/history-row.type';

/** 严格日历校验，同时接受中文和斜线日期，不接受隐式溢出日期。 */
export function normalizeHistoryDate(value: string): string | null {
  const match = /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?$/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match;
  const normalized = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${normalized}T00:00:00Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === normalized
    ? normalized
    : null;
}
export const dateKeyOf = (date: Date | string) =>
  typeof date === 'string'
    ? date.slice(0, 10)
    : date.toISOString().slice(0, 10);
export const roomKeyOf = (apartment: string, room: string) =>
  `${apartment.toLowerCase()}|${room}`;

@Injectable()
export class HistoryRowValidator {
  /** 保留未知字段，不补期限、不补价格、不推断租约状态；today 用于拒绝尚未发生的事实。 */
  validate(parsed: HistoryParseResult, today: string = businessToday()) {
    const data = structuredClone(parsed);
    const errors: HistoryValidationError[] = [];
    const warnings: HistoryValidationError[] = [];
    this.validateColumns(data.leases, LEASE_COLUMNS, '租约台账', errors);
    this.validateColumns(data.bills, BILL_COLUMNS, '历史账单', errors);
    this.validateColumns(data.readings, READING_COLUMNS, '抄表记录', errors);
    for (const row of data.leases) this.validateLease(row, errors, today);
    for (const row of data.bills)
      this.validateBill(row, errors, warnings, today);
    for (const row of data.readings) {
      const location = `抄表记录 第${row.rowNumber}行`;
      if (row.waterValue === undefined && row.powerValue === undefined)
        errors.push({ row: location, message: '水表和电表读数至少填写一项' });
      if (row.readingDate && row.readingDate > today)
        errors.push({
          row: location,
          column: '抄表日期',
          message: '抄表日期不能是未来日期',
        });
    }
    return { data, errors, warnings };
  }

  /** 统一校验必填、精度与日期，并保留具体行列位置。 */
  private validateColumns(
    rows: { rowNumber: number }[],
    columns: ColumnDescriptor[],
    sheet: string,
    errors: HistoryValidationError[],
  ) {
    for (const source of rows) {
      const row = source as unknown as Record<string, unknown>;
      for (const column of columns) {
        const value = row[column.field];
        const missing = value === undefined || value === null || value === '';
        let message: string | undefined;
        if (missing && column.required) message = '必填，请补充原始资料';
        if (
          !missing &&
          column.numeric &&
          (typeof value !== 'number' ||
            !Number.isFinite(value) ||
            value < 0 ||
            value >= 1e10 ||
            Math.abs(value * 100 - Math.round(value * 100)) > 0.0001)
        )
          message = '须为非负数字，最多两位小数且小于 100 亿元';
        if (!missing && column.date) {
          const date = normalizeHistoryDate(
            typeof value === 'string'
              ? value
              : typeof value === 'number'
                ? value.toString()
                : '',
          );
          if (date) row[column.field] = date;
          else message = '请输入有效日期，如 2026-09-07';
        }
        if (typeof value === 'string' && value.length > 1000)
          message = '内容过长（最多 1000 字）';
        if (message)
          errors.push({
            row: `${sheet} 第${source.rowNumber}行`,
            column: column.header,
            message,
          });
      }
    }
  }

  /** 合同期限与实际占用分离，重叠交给上下文检查，绝不裁剪原合同。 */
  private validateLease(
    row: HistoryParseResult['leases'][number],
    errors: HistoryValidationError[],
    today: string,
  ) {
    const add = (column: string, message: string) =>
      errors.push({ row: `租约台账 第${row.rowNumber}行`, column, message });
    if (!['固定期限', '不定期', '待核实'].includes(row.termType ?? ''))
      add('期限类型', '请选择固定期限、不定期或待核实');
    if (!['在住', '已退租', '待核实'].includes(row.occupancy ?? ''))
      add(
        '居住情况',
        '请选择在住、已退租或待核实；续约接替请填写前约实际交接退租日期',
      );
    if (row.termType === '固定期限' && !row.endDate)
      add('租约结束日期', '固定期限需提供结束日期');
    if (row.termType === '不定期' && row.endDate)
      add('期限类型', '不定期不能同时填写固定结束日期');
    if (row.endDate && row.startDate && row.endDate < row.startDate)
      add('租约结束日期', '不能早于起租日期');
    if (row.startDate && row.startDate > today)
      add('租约开始日期', '起租日期在未来；尚未起租的合同请走正常签约');
    if (row.occupancy === '已退租' && !row.terminatedDate)
      add('实际退租日期', '已退租需提供实际退租日期');
    if (
      row.terminatedDate &&
      (row.occupancy !== '已退租' || row.terminatedDate < (row.startDate ?? ''))
    )
      add('实际退租日期', '退租日期与居住情况或起租日期不一致');
    if (row.terminatedDate && row.terminatedDate > today)
      add('实际退租日期', '退租日期不能是未来日期');
    for (const [prefix, label] of [
      ['water', '水'],
      ['power', '电'],
    ] as const) {
      const mode = row[`${prefix}BillingMode`];
      if (mode && !['按表计费', '固定费用', '包含在租金内'].includes(mode))
        add(`${label}费计费方式`, '请选择按表计费、固定费用或包含在租金内');
      if (mode === '固定费用' && row[`${prefix}FixedAmount`] === undefined)
        add(`每期固定${label}费`, '请填写每租金账期固定金额');
      if (mode === '按表计费' && !row[`${prefix}BaselineDate`])
        add(
          `${label}表已结算基准日期`,
          '请明确最后已结算读数日期，并在抄表记录中填写对应读数',
        );
    }
    if (row.rentCycle && !['月付', '季付', '年付'].includes(row.rentCycle))
      add('付款周期', '请选择月付、季付或年付；租金按每期填写');
    for (const prefix of ['deposit', 'keyDeposit'] as const) {
      const paid = row[`${prefix}Paid`];
      const refunded = row[`${prefix}Refunded`] ?? 0;
      const deducted = row[`${prefix}Deducted`] ?? 0;
      if ((refunded || deducted) && paid === undefined)
        add('押金已收', '填写退还或抵扣金额时必须明确已收金额');
      if (
        paid !== undefined &&
        Math.round((refunded + deducted) * 100) > Math.round(paid * 100)
      )
        add('押金已退', '已退与已抵扣合计不能超过已收');
      if (paid !== undefined && row[`${prefix}Amount`] === undefined)
        add('押金', '录入押金余额时请同时确认约定金额（可为 0）');
    }
  }

  /** 原应收、减免和累计已收独立校验，空白收款保留未知状态；未来费用期间仅提示。 */
  private validateBill(
    row: HistoryParseResult['bills'][number],
    errors: HistoryValidationError[],
    warnings: HistoryValidationError[],
    today: string,
  ) {
    const add = (column: string, message: string) =>
      errors.push({ row: `历史账单 第${row.rowNumber}行`, column, message });
    if (row.periodStart && row.periodEnd && row.periodEnd < row.periodStart)
      add('费用结束日期', '不能早于费用开始日期');
    if (row.periodEnd && row.periodEnd > today)
      warnings.push({
        row: `历史账单 第${row.rowNumber}行`,
        column: '费用结束日期',
        message: '该账单费用期间在未来，请核对是否填错年份',
      });
    const amounts = [
      row.rentAmount,
      row.waterAmount,
      row.powerAmount,
      row.feeAmount,
      row.otherAmount,
    ];
    if (
      amounts.some((value) => value !== undefined) &&
      Math.round(
        amounts.reduce<number>((sum, value) => sum + (value ?? 0), 0) * 100,
      ) !== Math.round((row.totalAmount ?? 0) * 100)
    )
      add('原应收合计', '费用明细合计与原应收不一致');
    if (
      Math.round(((row.paidAmount ?? 0) + (row.reductionAmount ?? 0)) * 100) >
      Math.round((row.totalAmount ?? 0) * 100)
    )
      add('累计已收', '已收加减免不能超过原应收；退款、核销或超收请单独核对');
    if (row.reductionAmount && !row.note) add('备注', '有减免时请记录原因');
  }
}
