import { Injectable } from '@nestjs/common';
import { businessToday } from '../../../common/utils/date.util';
import { RentCycle } from '../../leases/entities/lease.entity';
import { UtilityBillingMode } from '../../master-leases/entities/master-lease.entity';
import type {
  ApartmentImportRow,
  ApartmentImportRowField,
} from '../types/apartment-row.type';
import type { ImportRowError } from '../types/history-row.type';
import { normalizeHistoryDate } from './history-row.validator';

/** 付款周期取值：中文标签与枚举值都接受（与签约表单口径一致） */
export const APARTMENT_IMPORT_RENT_CYCLES: Record<string, RentCycle> = {
  月付: RentCycle.MONTHLY,
  季付: RentCycle.QUARTERLY,
  年付: RentCycle.YEARLY,
  MONTHLY: RentCycle.MONTHLY,
  QUARTERLY: RentCycle.QUARTERLY,
  YEARLY: RentCycle.YEARLY,
};

/** 水电结算方式取值：中文标签与枚举值都接受（缺省房东直缴，与签约表单一致） */
export const APARTMENT_IMPORT_UTILITY_MODES: Record<
  string,
  UtilityBillingMode
> = {
  抄表结算: UtilityBillingMode.METERED,
  房东直缴: UtilityBillingMode.LANDLORD_BILL,
  METERED: UtilityBillingMode.METERED,
  LANDLORD_BILL: UtilityBillingMode.LANDLORD_BILL,
};

/** 金额上限：与录入页保持一致，防止误填导致的离谱账务 */
const MAX_AMOUNT = 99_999_999;

/** 文本字段长度上限：数据库存在性检查由导入器另行执行 */
const TEXT_LIMITS: Partial<Record<ApartmentImportRowField, number>> = {
  apartmentCode: 50,
  apartmentName: 100,
  address: 200,
  landlordName: 50,
  landlordPhone: 20,
  note: 500,
};

const AMOUNT_FIELDS = [
  'rentAmount',
  'depositAmount',
  'waterUnitPrice',
  'powerUnitPrice',
  'waterBaseline',
  'powerBaseline',
] as const;

/** 公寓迁入行格式校验器：只依赖行数据本身；公寓排他、房东匹配等数据库约束在导入器中检查 */
@Injectable()
export class ApartmentImportRowValidator {
  /**
   * 校验全部行的格式与批内一致性（编号批内唯一、公寓名称去重、单价与结算方式配对）。
   * 返回逐字段定位的错误列表；空列表表示格式层面全部可提交。
   */
  validate(
    rows: ApartmentImportRow[],
    today: string = businessToday(),
  ): ImportRowError[] {
    const errors: ImportRowError[] = [];
    const seenCodes = new Map<string, number>();
    const seenNames = new Map<string, number>();
    for (const row of rows) {
      this.validateTexts(row, errors);
      this.validateDuplicates(row, seenCodes, seenNames, errors);
      this.validateDates(row, today, errors);
      this.validateAmounts(row, errors);
      this.validateEnums(row, errors);
      this.validateUtilityPairing(row, errors);
    }
    return errors;
  }

  /** 文本字段：必填列、非空白、长度受限 */
  private validateTexts(
    row: ApartmentImportRow,
    errors: ImportRowError[],
  ): void {
    for (const field of [
      'apartmentCode',
      'apartmentName',
      'landlordName',
    ] as const)
      if (row[field] === undefined)
        errors.push(
          this.error(
            row.rowNumber,
            field,
            `请填写${
              field === 'apartmentCode'
                ? '公寓编号'
                : field === 'apartmentName'
                  ? '公寓名称'
                  : '房东姓名'
            }`,
          ),
        );
    for (const [field, limit] of Object.entries(TEXT_LIMITS) as [
      ApartmentImportRowField,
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
    if (row.landlordPhone && !/^[0-9+\-\s]{5,20}$/.test(row.landlordPhone))
      errors.push(
        this.error(row.rowNumber, 'landlordPhone', '手机号格式不正确'),
      );
  }

  /** 批内去重：编号是唯一锚点；名称重复同样会让接管判断失去锚点 */
  private validateDuplicates(
    row: ApartmentImportRow,
    seenCodes: Map<string, number>,
    seenNames: Map<string, number>,
    errors: ImportRowError[],
  ): void {
    if (row.apartmentCode) {
      const key = row.apartmentCode.toLowerCase();
      const previous = seenCodes.get(key);
      if (previous !== undefined)
        errors.push(
          this.error(
            row.rowNumber,
            'apartmentCode',
            `公寓编号「${row.apartmentCode}」与第 ${previous} 行重复，同一编号只能有一行`,
          ),
        );
      else seenCodes.set(key, row.rowNumber);
    }
    if (row.apartmentName) {
      const key = row.apartmentName.toLowerCase();
      const previous = seenNames.get(key);
      if (previous !== undefined)
        errors.push(
          this.error(
            row.rowNumber,
            'apartmentName',
            `公寓「${row.apartmentName}」与第 ${previous} 行重复，同一公寓只能有一行`,
          ),
        );
      else seenNames.set(key, row.rowNumber);
    }
  }

  /** 日期字段：可解析、开始不晚于今天、结束晚于今天（在约才接管） */
  private validateDates(
    row: ApartmentImportRow,
    today: string,
    errors: ImportRowError[],
  ): void {
    for (const field of ['startDate', 'endDate', 'rentStartDate'] as const) {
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
    if (row.startDate === undefined)
      errors.push(this.error(row.rowNumber, 'startDate', '请填写合同开始日期'));
    else if (start && start > today)
      errors.push(
        this.error(
          row.rowNumber,
          'startDate',
          '合同开始日期不能晚于今天，中途接管只接受已生效的合同',
        ),
      );
    const end = row.endDate ? normalizeHistoryDate(row.endDate) : null;
    if (row.endDate === undefined) {
      errors.push(this.error(row.rowNumber, 'endDate', '请填写合同结束日期'));
      return;
    }
    if (!end) return;
    if (end <= today)
      errors.push(
        this.error(
          row.rowNumber,
          'endDate',
          '合同结束日期必须晚于今天，已到期的合同请走拿房签约流程',
        ),
      );
    if (start && end <= start)
      errors.push(
        this.error(row.rowNumber, 'endDate', '结束日期必须晚于开始日期'),
      );
  }

  /** 金额字段：必填租金 + 全部非负且有限 */
  private validateAmounts(
    row: ApartmentImportRow,
    errors: ImportRowError[],
  ): void {
    if (row.rentAmount === undefined)
      errors.push(
        this.error(row.rowNumber, 'rentAmount', '请填写每期整租租金'),
      );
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

  /** 枚举字段：付款周期与水电结算方式须为可识别取值 */
  private validateEnums(
    row: ApartmentImportRow,
    errors: ImportRowError[],
  ): void {
    if (
      row.rentCycle !== undefined &&
      !APARTMENT_IMPORT_RENT_CYCLES[row.rentCycle]
    )
      errors.push(
        this.error(
          row.rowNumber,
          'rentCycle',
          `付款周期「${row.rentCycle}」无法识别，请填写 月付/季付/年付`,
        ),
      );
    if (
      row.utilityBillingMode !== undefined &&
      !APARTMENT_IMPORT_UTILITY_MODES[row.utilityBillingMode]
    )
      errors.push(
        this.error(
          row.rowNumber,
          'utilityBillingMode',
          `水电结算方式「${row.utilityBillingMode}」无法识别，请填写 抄表结算/房东直缴`,
        ),
      );
  }

  /**
   * 抄表结算必须填写总表水电单价与总表读数：读数是接管月的水电计费基线，
   * 缺失会在抄表任务中显示「缺初始读数」；房东直缴无需抄表，不接受总表读数。
   */
  private validateUtilityPairing(
    row: ApartmentImportRow,
    errors: ImportRowError[],
  ): void {
    const mode = row.utilityBillingMode
      ? APARTMENT_IMPORT_UTILITY_MODES[row.utilityBillingMode]
      : UtilityBillingMode.LANDLORD_BILL;
    const hasBaseline =
      row.waterBaseline !== undefined || row.powerBaseline !== undefined;
    if (mode === UtilityBillingMode.METERED) {
      for (const [field, label] of [
        ['waterUnitPrice', '水费单价'],
        ['powerUnitPrice', '电费单价'],
        ['waterBaseline', '水表读数'],
        ['powerBaseline', '电表读数'],
      ] as const)
        if (row[field] === undefined)
          errors.push(
            this.error(
              row.rowNumber,
              field,
              `抄表结算必须填写总表${label}，缺少读数将在抄表任务中显示缺初始读数；房东直缴则结算方式留空或填 房东直缴`,
            ),
          );
    } else if (hasBaseline) {
      errors.push(
        this.error(
          row.rowNumber,
          row.waterBaseline !== undefined ? 'waterBaseline' : 'powerBaseline',
          '房东直缴无需填写总表读数，水电按房东账单实报实销',
        ),
      );
    }
  }

  private error(
    rowNumber: number,
    field: ApartmentImportRowField,
    message: string,
  ): ImportRowError {
    return { rowNumber, field, message };
  }
}
