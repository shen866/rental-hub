import { Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

dayjs.extend(utc);
import {
  HistoryImportCommand,
  HistoryRow,
  UtilityImportLine,
} from '../types/history-row.type';

/** 单条校验错误 */
export interface HistoryValidationError {
  row: number;
  column?: string;
  message: string;
}

/** 月度台账行级校验器 */
@Injectable()
export class HistoryRowValidator {
  private readonly paymentMethodMap: Record<string, PaymentMethod> = {
    现金: PaymentMethod.CASH,
    微信: PaymentMethod.WECHAT,
    支付宝: PaymentMethod.ALIPAY,
    转账: PaymentMethod.BANK_TRANSFER,
    其他: PaymentMethod.OTHER,
  };

  /** 校验所有行，返回有效命令和错误列表 */
  validate(rows: HistoryRow[]): {
    commands: HistoryImportCommand[];
    errors: HistoryValidationError[];
  } {
    const commands: HistoryImportCommand[] = [];
    const errors: HistoryValidationError[] = [];

    for (const row of rows) {
      const rowErrors = this.validateRow(row);
      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
        continue;
      }

      const command = this.mapToCommand(row);
      if (command) {
        commands.push(command);
      }
    }

    return { commands, errors };
  }

  private validateRow(row: HistoryRow): HistoryValidationError[] {
    const errors: HistoryValidationError[] = [];
    const addError = (column: string, message: string) => {
      errors.push({ row: row.rowNumber, column, message });
    };

    if (!row.apartmentName) addError('公寓名称', '公寓名称不能为空');
    if (!row.roomNo) addError('房间号', '房间号不能为空');
    if (!row.tenantName) addError('租客姓名', '租客姓名不能为空');
    if (!row.tenantPhone) {
      addError('租客手机号', '租客手机号不能为空');
    } else if (!/^1\d{10}$/.test(row.tenantPhone)) {
      addError('租客手机号', '手机号格式不正确');
    }

    if (!row.billingMonth) {
      addError('账单年月', '账单年月不能为空');
    } else if (!/^\d{4}-\d{2}$/.test(row.billingMonth)) {
      addError('账单年月', '账单年月格式应为 YYYY-MM');
    } else if (!dayjs(row.billingMonth, 'YYYY-MM', true).isValid()) {
      addError('账单年月', '账单年月不是有效日期');
    }

    if (row.rentAmount === undefined || row.rentAmount === null) {
      addError('租金', '租金不能为空');
    } else if (row.rentAmount < 0) {
      addError('租金', '租金不能小于 0');
    }

    if (row.leaseStartDate && !this.isValidDate(row.leaseStartDate)) {
      addError('租约开始日期', '日期格式应为 YYYY-MM-DD');
    }
    if (row.leaseEndDate && !this.isValidDate(row.leaseEndDate)) {
      addError('租约结束日期', '日期格式应为 YYYY-MM-DD');
    }

    this.validateUtilityLine(
      errors,
      addError,
      row,
      '水费',
      row.waterPreviousReading,
      row.waterCurrentReading,
      row.waterUnitPrice,
      row.waterAmount,
    );
    this.validateUtilityLine(
      errors,
      addError,
      row,
      '电费',
      row.powerPreviousReading,
      row.powerCurrentReading,
      row.powerUnitPrice,
      row.powerAmount,
    );

    // 其他费用校验
    row.otherFees.forEach((fee, index) => {
      const prefix = `其他费用${index + 1}`;
      if (fee.name && !fee.amount && fee.amount !== 0) {
        addError(`${prefix}_金额`, '填写了费用名称时必须填写金额');
      }
      if (fee.amount !== undefined && fee.amount < 0) {
        addError(`${prefix}_金额`, '费用金额不能小于 0');
      }
    });

    if (row.paidAmount !== undefined && row.paidAmount < 0) {
      addError('实收金额', '实收金额不能小于 0');
    }
    if (row.paidAt && !this.isValidDate(row.paidAt)) {
      addError('收款日期', '日期格式应为 YYYY-MM-DD');
    }
    if (row.paymentMethod && !this.paymentMethodMap[row.paymentMethod]) {
      addError('收款方式', '收款方式应为：现金、微信、支付宝、转账、其他');
    }

    return errors;
  }

  private validateUtilityLine(
    errors: HistoryValidationError[],
    addError: (column: string, message: string) => void,
    row: HistoryRow,
    label: string,
    previous?: number,
    current?: number,
    unitPrice?: number,
    amount?: number,
  ): void {
    const hasReading = previous !== undefined || current !== undefined;
    if (hasReading && current === undefined) {
      addError(`${label}_本期读数`, '填写了上期读数时必须填写本期读数');
    }
    if (current !== undefined && previous !== undefined && current < previous) {
      addError(`${label}_本期读数`, '本期读数不能小于上期读数');
    }
    if (unitPrice !== undefined && unitPrice < 0) {
      addError(`${label}_单价`, '单价不能小于 0');
    }
    if (amount !== undefined && amount < 0) {
      addError(`${label}_金额`, '金额不能小于 0');
    }

    // 如果提供了读数和单价，校验金额一致性
    if (
      current !== undefined &&
      previous !== undefined &&
      unitPrice !== undefined &&
      amount !== undefined
    ) {
      const calculated = Math.max(0, current - previous) * unitPrice;
      if (Math.abs(calculated - amount) > 0.01) {
        addError(
          `${label}_金额`,
          `金额与读数*单价不一致，计算值应为 ${calculated.toFixed(2)}`,
        );
      }
    }
  }

  private mapToCommand(row: HistoryRow): HistoryImportCommand | null {
    if (
      !row.apartmentName ||
      !row.roomNo ||
      !row.tenantName ||
      !row.tenantPhone ||
      !row.billingMonth
    ) {
      return null;
    }
    if (row.rentAmount === undefined || row.rentAmount === null) {
      return null;
    }

    const billingDate = dayjs
      .utc(`${row.billingMonth}-01`)
      .startOf('day')
      .toDate();
    const leaseStartDate = row.leaseStartDate
      ? dayjs.utc(row.leaseStartDate).startOf('day').toDate()
      : dayjs.utc(billingDate).startOf('day').toDate();
    const leaseEndDate = row.leaseEndDate
      ? dayjs.utc(row.leaseEndDate).startOf('day').toDate()
      : dayjs
          .utc(leaseStartDate)
          .add(1, 'year')
          .subtract(1, 'day')
          .startOf('day')
          .toDate();

    return {
      rowNumber: row.rowNumber,
      apartmentName: row.apartmentName,
      roomNo: row.roomNo,
      tenantName: row.tenantName,
      tenantPhone: row.tenantPhone,
      billingMonth: row.billingMonth,
      billingDate,
      leaseStartDate,
      leaseEndDate,
      rentAmount: row.rentAmount,
      water: this.buildUtilityLine(
        row.waterPreviousReading,
        row.waterCurrentReading,
        row.waterUnitPrice,
        row.waterAmount,
      ),
      power: this.buildUtilityLine(
        row.powerPreviousReading,
        row.powerCurrentReading,
        row.powerUnitPrice,
        row.powerAmount,
      ),
      otherFees: row.otherFees
        .filter((fee) => fee.name && fee.amount !== undefined)
        .map((fee) => ({ name: fee.name!, amount: fee.amount! })),
      paidAmount: row.paidAmount ?? 0,
      paidAt: row.paidAt
        ? dayjs.utc(row.paidAt).startOf('day').toDate()
        : billingDate,
      paymentMethod: row.paymentMethod,
      note: row.note,
    };
  }

  private buildUtilityLine(
    previous?: number,
    current?: number,
    unitPrice?: number,
    amount?: number,
  ): UtilityImportLine {
    return {
      previousReading: previous,
      currentReading: current,
      unitPrice,
      amount,
    };
  }

  private isValidDate(value: string): boolean {
    return dayjs(value, 'YYYY-MM-DD', true).isValid();
  }

  /** 将字符串收款方式映射为枚举 */
  mapPaymentMethod(method?: string): PaymentMethod | undefined {
    if (!method) return undefined;
    return this.paymentMethodMap[method];
  }
}
