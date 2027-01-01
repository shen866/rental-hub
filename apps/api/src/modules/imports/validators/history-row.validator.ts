import { standardFeeRates } from '../billing/apartment-lease-defaults';
import {
  readServiceAgreements,
  readCheckoutPlan,
  readTransferPlan,
} from '../parsers/formal-lease-snapshot';
import { validBillingMonth } from '../billing/billing-month';
import { importChoices } from '../sheets/import-choices';
import {
  cycleMonths,
  monthlyFeesSchema,
  readAdditionalFees,
} from '../billing/lease-fees';
import { IMPORT_RENT_CYCLES } from '../billing/rent-cycle';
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
const TEXT_LIMITS = {
  leaseRef: 40,
  newLeaseRef: 40,
  apartmentCode: 50,
  roomNo: 50,
  tenantName: 50,
  tenantPhone: 20,
} satisfies Partial<Record<ImportBatchRowField, number>>;

const AMOUNT_FIELDS = [
  'rentAmount',
  ...standardFeeRates.map(({ monthly }) => monthly),
  'managementFee',
  'networkFee',
  'sanitationFee',
  'depositAmount',
  'keyDepositAmount',
  'keyDepositPaidAmount',
  'waterUnitPrice',
  'powerUnitPrice',
  'waterBaseline',
  'powerBaseline',
] as const;

/** 行格式校验器：只依赖行数据本身；公寓、编号等数据库约束在批次服务中检查 */
@Injectable()
export class HistoryRowValidator {
  /**
   * 校验全部行的格式与批内一致性（重复编号、重复房间、水电单价与上期读数必填）。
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
      this.validateUtilities(row, errors);
    }
    return errors;
  }

  /** 文本字段：必填列、非空白、长度受限 */
  private validateTexts(row: ImportBatchRow, errors: ImportRowError[]): void {
    if (row.serviceAgreements && !readServiceAgreements(row.serviceAgreements))
      errors.push(
        this.error(
          row.rowNumber,
          'serviceAgreements',
          '请核对月费名称、金额、有效期、覆盖日期和出账进度',
        ),
      );
    if (
      row.sourceTenantId &&
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.sourceTenantId)
    )
      errors.push(
        this.error(row.rowNumber, 'sourceTenantId', '来源租客标识须为 UUID'),
      );
    if (
      row.settledStatus &&
      (row.handoverState !== '换房待交接' ||
        !['TERMINATED', 'TERMINATED_EARLY'].includes(row.settledStatus))
    )
      errors.push(
        this.error(
          row.rowNumber,
          'settledStatus',
          '已结算状态只适用于待交接旧约',
        ),
      );
    if (
      row.handoverState &&
      !['待入住', '计划退租', '换房待交接'].includes(row.handoverState)
    )
      errors.push(this.error(row.rowNumber, 'handoverState', '交接状态无效'));
    if (row.transferPlan) {
      const plan = readTransferPlan(row.transferPlan);
      if (
        !plan ||
        row.leaseRef ||
        row.checkoutPlan ||
        row.handoverState ||
        plan.targetRoomNo === row.roomNo
      )
        errors.push(
          this.error(
            row.rowNumber,
            'transferPlan',
            '换房预约须包含不同的目标房号、有效交接日期和表底，不能与其他交接状态并存',
          ),
        );
    }
    if (
      (row.handoverState === '计划退租') !== !!row.checkoutPlan ||
      (row.checkoutPlan && !readCheckoutPlan(row.checkoutPlan))
    )
      errors.push(
        this.error(row.rowNumber, 'checkoutPlan', '计划退租须提供有效退租意向'),
      );
    if (
      row.monthlyFees &&
      (!monthlyFeesSchema.safeParse(row.monthlyFees).success ||
        row.monthlyFees.some(
          (fee) => fee.amount * cycleMonths(row.rentCycle) > MAX_AMOUNT,
        ))
    ) {
      errors.push(
        this.error(
          row.rowNumber,
          'monthlyFees',
          '自定义月费须有唯一名称和非负金额，折算后每期金额不得超过 99999999 元',
        ),
      );
    }
    if (row.additionalFees && !readAdditionalFees(row.additionalFees))
      errors.push(
        this.error(
          row.rowNumber,
          'additionalFees',
          '请填写包含费用名称 name 与非负金额 amount 的 JSON 数组',
        ),
      );
    if (row.autoRenew && !importChoices.autoRenew.includes(row.autoRenew))
      errors.push(this.error(row.rowNumber, 'autoRenew', '请填写是或否'));
    if (
      row.leaseRef &&
      (row.monthlyFees?.length ||
        row.additionalFees ||
        row.serviceAgreements ||
        row.handoverState ||
        row.checkoutPlan ||
        row.autoRenew ||
        row.nextBillingDate ||
        row.networkPrepaidThrough ||
        row.networkStopDate)
    )
      errors.push(
        this.error(
          row.rowNumber,
          'leaseRef',
          '更新已迁入租约时请清空其他周期费用、自动续租及下次出账日，相关条款在租约管理中办理',
        ),
      );
    if (row.rentCycle && !Object.hasOwn(IMPORT_RENT_CYCLES, row.rentCycle))
      errors.push(this.error(row.rowNumber, 'rentCycle', '请填写月付'));
    if (row.newLeaseRef && row.leaseRef)
      errors.push(
        this.error(row.rowNumber, 'newLeaseRef', '新增和更新编号只能填写一个'),
      );
    if (!row.roomNo)
      errors.push(this.error(row.rowNumber, 'roomNo', '请填写房间号'));
    for (const [field, limit] of Object.entries(TEXT_LIMITS) as [
      keyof typeof TEXT_LIMITS,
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
    const ref = row.newLeaseRef || row.leaseRef;
    if (ref) {
      const previous = seenRefs.get(ref);
      if (previous !== undefined)
        errors.push(
          this.error(
            row.rowNumber,
            row.newLeaseRef ? 'newLeaseRef' : 'leaseRef',
            `租约编号「${ref}」与第 ${previous} 行重复`,
          ),
        );
      else seenRefs.set(ref, row.rowNumber);
    }
    if (row.apartmentCode && row.roomNo) {
      const roomKey = `${row.apartmentCode.toLowerCase()}|${row.roomNo}`;
      const previous = seenRooms.get(roomKey);
      if (previous !== undefined)
        errors.push(
          this.error(
            row.rowNumber,
            'roomNo',
            `房间 ${row.apartmentCode} ${row.roomNo} 与第 ${previous} 行重复，同一房间只能有一行`,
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
    for (const field of [
      'startDate',
      'endDate',
      'nextBillingDate',
      'networkPrepaidThrough',
      'networkStopDate',
    ] as const) {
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
    if (
      'billedThroughMonth' in row &&
      row.billedThroughMonth &&
      !row.settledThroughMonth
    )
      errors.push(
        this.error(
          row.rowNumber,
          'settledThroughMonth',
          '请核对旧草稿，填写实际已结清月份或「尚未结清」',
        ),
      );
    if (row.settledThroughMonth && !validBillingMonth(row.settledThroughMonth))
      errors.push(
        this.error(
          row.rowNumber,
          'settledThroughMonth',
          '请填写 YYYY-MM 或「尚未结清」',
        ),
      );
    const start = row.startDate ? normalizeHistoryDate(row.startDate) : null;
    if (row.startDate === undefined) {
      errors.push(this.error(row.rowNumber, 'startDate', '请填写租约开始日期'));
      return;
    }
    if (!start) return;
    if (
      start > today &&
      !['待入住', '计划退租'].includes(row.handoverState ?? '')
    )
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
    if (
      row.keyHolding != null &&
      (!Number.isSafeInteger(row.keyHolding) ||
        row.keyHolding < 0 ||
        row.keyHolding > 2147483647)
    )
      errors.push(
        this.error(row.rowNumber, 'keyHolding', '持有钥匙数须为非负整数'),
      );
    if (row.leaseRef && (row.keyHolding != null || row.settledThroughMonth))
      errors.push(
        this.error(
          row.rowNumber,
          'leaseRef',
          '已有租约请在日常经营中办理钥匙及出账变更',
        ),
      );
    if (
      row.keyDepositPaidAmount !== undefined &&
      row.keyDepositPaidAmount > (row.keyDepositAmount ?? 0)
    )
      errors.push(
        this.error(
          row.rowNumber,
          'keyDepositPaidAmount',
          '实际余额不能大于钥匙押金应持额',
        ),
      );
    if (row.rentAmount === undefined)
      errors.push(this.error(row.rowNumber, 'rentAmount', '请填写每期租金'));
    for (const { monthly } of standardFeeRates) {
      if (
        !row.leaseRef &&
        row[monthly] != null &&
        row[monthly] * cycleMonths(row.rentCycle) > 99999999.99
      )
        errors.push(
          this.error(
            row.rowNumber,
            monthly,
            '折算后每期金额不能超过 99999999.99 元',
          ),
        );
    }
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

  /**
   * 水电按表计费：单价与上期读数均为必填，用于迁入后接续水电计量；
   * 缺少上期读数会在抄表台产生「缺初始读数」任务，让用户误以为迁入出了问题。
   */
  private validateUtilities(
    row: ImportBatchRow,
    errors: ImportRowError[],
  ): void {
    for (const [price, baseline, label] of [
      ['waterUnitPrice', 'waterBaseline', '水'],
      ['powerUnitPrice', 'powerBaseline', '电'],
    ] as const) {
      if (row[price] === undefined)
        errors.push(
          this.error(
            row.rowNumber,
            price,
            `请填写${label}费单价；迁入按表计费，单价与${label}表上期读数缺一不可`,
          ),
        );
      if (row[baseline] === undefined)
        errors.push(
          this.error(
            row.rowNumber,
            baseline,
            `请填写${label}表上期读数；缺少上期读数将在抄表台产生缺初始读数任务，无法接续水电计量`,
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
