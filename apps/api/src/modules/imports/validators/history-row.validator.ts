import { Injectable } from '@nestjs/common';
import { businessToday } from '../../../common/utils/date.util';
import type {
  ImportBatchRow,
  ImportBatchRowField,
  ImportRowError,
} from '../types/history-row.type';

/** 严格日历校验，同时接受中文和斜线日期，不接受隐式溢出日期。 */
export function normalizeHistoryDate(value: string): string | null {
  const match = /^(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})日?$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const [, year, month, day] = match;
  const normalized = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${normalized}T00:00:00Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === normalized
    ? normalized
    : null;
}

/** 金额上限：与录入页保持一致，防止误填导致的离谱账务 */
const MAX_AMOUNT = 99_999_999;

/** 文本字段长度上限：数据库存在性检查由批次服务另行执行 */
const TEXT_LIMITS: Partial<Record<ImportBatchRowField, number>> = {
  leaseRef: 40,
  apartmentName: 100,
  roomNo: 50,
  tenantName: 50,
  tenantPhone: 20,
  note: 500,
};

const AMOUNT_FIELDS = [
  'rentAmount',
  'managementFee',
  'networkFee',
  'sanitationFee',
  'depositAmount',
  'keyDepositAmount',
  'waterUnitPrice',
  'powerUnitPrice',
  'waterBaseline',
  'powerBaseline',
] as const;

/** 行格式校验器：只依赖行数据本身；公寓、编号等数据库约束在批次服务中检查 */
@Injectable()
export class HistoryRowValidator {
  /**
   * 校验全部行的格式与批内一致性（重复编号、重复房间、水电读数与单价成对）。
   * 返回逐字段定位的错误列表；空列表表示格式层面全部可提交。
   */
  validate(
    rows: ImportBatchRow[],
    today: string = businessToday(),
  ): ImportRowError[] {
    const errors: ImportRowError[] = [];
    const seenRefs = new Map<string, number>();
    const seenRooms = new Map<string, number>();
    for (const row of rows) {
      this.validateTexts(row, errors);
      this.validateDuplicates(row, seenRefs, seenRooms, errors);
      this.validateDates(row, today, errors);
      this.validateAmounts(row, errors);
      this.validateUtilityPairing(row, errors);
    }
    return errors;
  }

  /** 文本字段：必填列、非空白、长度受限 */
  private validateTexts(row: ImportBatchRow, errors: ImportRowError[]): void {
    for (const field of ['apartmentName', 'roomNo'] as const)
      if (row[field] === undefined)
        errors.push(
          this.error(
            row.rowNumber,
            field,
            `请填写${field === 'apartmentName' ? '公寓名称' : '房间号'}`,
          ),
        );
    for (const [field, limit] of Object.entries(TEXT_LIMITS) as [
      ImportBatchRowField,
      number,
    ][]) {
      const value = row[field];
      if (value === undefined) continue;
      const text = String(value);
      if (!text.trim())
        errors.push(this.error(row.rowNumber, field, '内容不能为空白字符'));
      else if (text.length > limit)
        errors.push(
          this.error(row.rowNumber, field, `内容过长（最多 ${limit} 字）`),
        );
    }
    if (row.tenantPhone && !/^[0-9+\-\s]{5,20}$/.test(row.tenantPhone))
      errors.push(this.error(row.rowNumber, 'tenantPhone', '手机号格式不正确'));
  }

  /** 批内去重：同一编号或同一房间出现多行会让更新与占用判断失去唯一锚点 */
  private validateDuplicates(
    row: ImportBatchRow,
    seenRefs: Map<string, number>,
    seenRooms: Map<string, number>,
    errors: ImportRowError[],
  ): void {
    if (row.leaseRef) {
      const previous = seenRefs.get(row.leaseRef);
      if (previous !== undefined)
        errors.push(
          this.error(
            row.rowNumber,
            'leaseRef',
            `租约编号「${row.leaseRef}」与第 ${previous} 行重复`,
          ),
        );
      else seenRefs.set(row.leaseRef, row.rowNumber);
    }
    if (row.apartmentName && row.roomNo) {
      const roomKey = `${row.apartmentName.toLowerCase()}|${row.roomNo}`;
      const previous = seenRooms.get(roomKey);
      if (previous !== undefined)
        errors.push(
          this.error(
            row.rowNumber,
            'roomNo',
            `房间 ${row.apartmentName} ${row.roomNo} 与第 ${previous} 行重复，同一房间只能有一行`,
          ),
        );
      else seenRooms.set(roomKey, row.rowNumber);
    }
  }

  /** 日期字段：可解析、开始不晚于今天、结束晚于开始 */
  private validateDates(
    row: ImportBatchRow,
    today: string,
    errors: ImportRowError[],
  ): void {
    for (const field of ['startDate', 'endDate'] as const) {
      const value = row[field];
      if (value !== undefined && !normalizeHistoryDate(value))
        errors.push(
          this.error(
            row.rowNumber,
            field,
            `日期「${value}」无效，请填写 YYYY-MM-DD`,
          ),
        );
    }
    const start = row.startDate ? normalizeHistoryDate(row.startDate) : null;
    if (row.startDate === undefined) {
      errors.push(this.error(row.rowNumber, 'startDate', '请填写租约开始日期'));
      return;
    }
    if (!start) return;
    if (start > today)
      errors.push(
        this.error(
          row.rowNumber,
          'startDate',
          '租约开始日期不能晚于今天，历史迁入只接受已发生的日期',
        ),
      );
    const end = row.endDate ? normalizeHistoryDate(row.endDate) : null;
    if (end && end <= start)
      errors.push(
        this.error(row.rowNumber, 'endDate', '结束日期必须晚于开始日期'),
      );
  }

  /** 金额字段：必填租金 + 全部非负且有限 */
  private validateAmounts(row: ImportBatchRow, errors: ImportRowError[]): void {
    if (row.rentAmount === undefined)
      errors.push(this.error(row.rowNumber, 'rentAmount', '请填写每期租金'));
    for (const field of AMOUNT_FIELDS) {
      const value = row[field];
      if (value === undefined) continue;
      if (!Number.isFinite(value))
        errors.push(
          this.error(row.rowNumber, field, `「${String(value)}」不是有效数字`),
        );
      else if (value < 0)
        errors.push(this.error(row.rowNumber, field, '不能为负数'));
      else if (value > MAX_AMOUNT)
        errors.push(this.error(row.rowNumber, field, `不能超过 ${MAX_AMOUNT}`));
    }
  }

  /** 水电按表计费必须读数与单价成对；都留空表示包含在租金内，不单独出水电费 */
  private validateUtilityPairing(
    row: ImportBatchRow,
    errors: ImportRowError[],
  ): void {
    for (const [price, baseline, label] of [
      ['waterUnitPrice', 'waterBaseline', '水'],
      ['powerUnitPrice', 'powerBaseline', '电'],
    ] as const) {
      const hasPrice = row[price] !== undefined;
      const hasBaseline = row[baseline] !== undefined;
      if (hasPrice && !hasBaseline)
        errors.push(
          this.error(
            row.rowNumber,
            baseline,
            `填写了${label}费单价但未填${label}表上期读数；按表计费需两者都填，不单独收费则都留空`,
          ),
        );
      if (!hasPrice && hasBaseline)
        errors.push(
          this.error(
            row.rowNumber,
            price,
            `填写了${label}表上期读数但未填${label}费单价，请补齐单价`,
          ),
        );
    }
  }

  private error(
    rowNumber: number,
    field: ImportBatchRowField,
    message: string,
  ): ImportRowError {
    return { rowNumber, field, message };
  }
}
