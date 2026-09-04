import { Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  HistoryImportData,
  HistoryLeaseCommand,
  HistoryLeaseRow,
  HistoryParseResult,
  HistoryReadingCommand,
  HistoryReadingRow,
  LEASE_SHEET_NAME,
  READING_SHEET_NAME,
} from '../types/history-row.type';

dayjs.extend(utc);

/** 单条校验错误 */
export interface HistoryValidationError {
  /** 带 Sheet 名前缀的行定位（如「抄表记录 第5行」） */
  row: string;
  column?: string;
  message: string;
}

/** 抄表日期允许偏离租约期间的天数（兼容入住前初始读数） */
const READING_DATE_TOLERANCE_DAYS = 31;

/** 租约结束日期默认值：开始日期 + 6 个月 */
const DEFAULT_LEASE_MONTHS = 6;

/** 租约行号标签 */
export const leaseRowLabel = (rowNumber: number): string =>
  `${LEASE_SHEET_NAME} 第${rowNumber}行`;

/** 抄表行号标签 */
export const readingRowLabel = (rowNumber: number): string =>
  `${READING_SHEET_NAME} 第${rowNumber}行`;

/** 房间分组键（公寓名忽略大小写） */
export const roomKeyOf = (apartmentName: string, roomNo: string): string =>
  `${apartmentName.toLowerCase()}|${roomNo}`;

/** 日历日字符串（命令日期统一为 UTC 零点） */
export const dateKeyOf = (date: Date): string =>
  dayjs.utc(date).format('YYYY-MM-DD');

/** 双 Sheet 行级校验器：纯行校验 + 文件内跨行/跨 Sheet 校验，不查库 */
@Injectable()
export class HistoryRowValidator {
  /**
   * 校验解析结果，返回有效命令与错误列表。
   * 行级校验 → 同手机号姓名一致 → 同房间租约重叠裁剪 → 跨 Sheet 关联 → 读数非递减 → 抄表日期邻近期。
   */
  validate(result: HistoryParseResult): {
    data: HistoryImportData;
    errors: HistoryValidationError[];
  } {
    const errors: HistoryValidationError[] = [];
    const leases: HistoryLeaseCommand[] = [];
    for (const row of result.leases) {
      const command = this.validateLeaseRow(row, errors);
      if (command) leases.push(command);
    }
    const readings: HistoryReadingCommand[] = [];
    for (const row of result.readings) {
      const command = this.validateReadingRow(row, errors);
      if (command) readings.push(command);
    }

    this.assertTenantNameConsistent(leases, errors);
    const clippedOut = this.clipOverlappingLeases(leases, errors);
    this.assertReadingsLinked(readings, leases, errors);
    this.assertReadingsNonDecreasing(readings, errors);
    this.assertReadingDatesNearLease(readings, leases, errors);

    return {
      data: {
        leases: leases.filter((l) => !clippedOut.has(l.rowNumber)),
        readings,
      },
      errors,
    };
  }

  /** 校验单行租约并映射为命令；失败返回 null 并记录错误 */
  private validateLeaseRow(
    row: HistoryLeaseRow,
    errors: HistoryValidationError[],
  ): HistoryLeaseCommand | null {
    const before = errors.length;
    const addError = (column: string, message: string) =>
      errors.push({ row: leaseRowLabel(row.rowNumber), column, message });

    if (!row.apartmentName) addError('公寓名称', '公寓名称不能为空');
    if (!row.roomNo) addError('房间号', '房间号不能为空');
    const tenantName = row.tenantName?.trim() || undefined;
    const tenantPhone = row.tenantPhone?.trim() || undefined;
    const hasTenantName = !!tenantName;
    const hasTenantPhone = !!tenantPhone;
    if (hasTenantName !== hasTenantPhone) {
      addError('租客信息', '租客姓名与手机号必须同时填写或同时留空');
    }
    if (tenantPhone && !/^1\d{10}$/.test(tenantPhone)) {
      addError('租客手机号', '手机号格式不正确');
    }
    if (!row.startDate) {
      addError('租约开始日期', '租约开始日期不能为空');
    } else if (!this.isValidDate(row.startDate)) {
      addError(
        '租约开始日期',
        '日期格式不正确，支持 YYYY-MM-DD、YYYY/MM/DD、YYYY年M月D日',
      );
    }
    if (row.endDate && !this.isValidDate(row.endDate)) {
      addError(
        '租约结束日期',
        '日期格式不正确，支持 YYYY-MM-DD、YYYY/MM/DD、YYYY年M月D日',
      );
    }
    if (row.rentAmount === undefined || row.rentAmount === null) {
      addError('租金', '租金不能为空');
    } else if (row.rentAmount < 0) {
      addError('租金', '租金不能小于 0');
    }
    this.assertNonNegative(addError, [
      ['管理费', row.managementFee],
      ['网费', row.networkFee],
      ['卫生费', row.sanitationFee],
      ['押金', row.depositAmount],
      ['钥匙押金', row.keyDepositAmount],
    ]);
    this.assertPositive(addError, [
      ['水费单价', row.waterUnitPrice],
      ['电费单价', row.powerUnitPrice],
    ]);
    if (errors.length > before) return null;

    const startDate = this.parseDate(row.startDate);
    const endDate = row.endDate
      ? this.parseDate(row.endDate)
      : startDate.add(DEFAULT_LEASE_MONTHS, 'month');
    if (!endDate.isAfter(startDate, 'day')) {
      addError('租约结束日期', '租约结束日期必须晚于开始日期');
      return null;
    }

    return {
      rowNumber: row.rowNumber,
      apartmentName: row.apartmentName!,
      roomNo: row.roomNo!,
      tenantName,
      tenantPhone,
      startDate: startDate.toDate(),
      endDate: endDate.toDate(),
      rentAmount: row.rentAmount!,
      managementFee: row.managementFee ?? 0,
      networkFee: row.networkFee ?? 0,
      sanitationFee: row.sanitationFee ?? 0,
      depositAmount: row.depositAmount ?? 0,
      keyDepositAmount: row.keyDepositAmount ?? 0,
      waterUnitPrice: row.waterUnitPrice ?? 1,
      powerUnitPrice: row.powerUnitPrice ?? 1,
      note: row.note,
    };
  }

  /** 校验单行抄表并映射为命令；失败返回 null 并记录错误 */
  private validateReadingRow(
    row: HistoryReadingRow,
    errors: HistoryValidationError[],
  ): HistoryReadingCommand | null {
    const before = errors.length;
    const addError = (column: string, message: string) =>
      errors.push({ row: readingRowLabel(row.rowNumber), column, message });

    if (!row.apartmentName) addError('公寓名称', '公寓名称不能为空');
    if (!row.roomNo) addError('房间号', '房间号不能为空');
    if (!row.readingDate) {
      addError('抄表日期', '抄表日期不能为空');
    } else if (!this.isValidDate(row.readingDate)) {
      addError(
        '抄表日期',
        '日期格式不正确，支持 YYYY-MM-DD、YYYY/MM/DD、YYYY年M月D日',
      );
    }
    this.assertNonNegative(addError, [
      ['水表读数', row.waterValue],
      ['电表读数', row.powerValue],
    ]);
    if (row.waterValue === undefined && row.powerValue === undefined) {
      addError('水表读数', '水表读数与电表读数至少填写一项');
    }
    if (errors.length > before) return null;

    return {
      rowNumber: row.rowNumber,
      apartmentName: row.apartmentName!,
      roomNo: row.roomNo!,
      readingDate: this.parseDate(row.readingDate).toDate(),
      waterValue: row.waterValue,
      powerValue: row.powerValue,
      note: row.note,
    };
  }

  /** 同一手机号的租客姓名必须一致（空手机号跳过） */
  private assertTenantNameConsistent(
    leases: HistoryLeaseCommand[],
    errors: HistoryValidationError[],
  ): void {
    const nameByPhone = new Map<string, string>();
    for (const lease of leases) {
      if (!lease.tenantPhone) continue;
      const existing = nameByPhone.get(lease.tenantPhone);
      if (existing === undefined) {
        nameByPhone.set(lease.tenantPhone, lease.tenantName ?? '');
      } else if (existing !== (lease.tenantName ?? '')) {
        errors.push({
          row: leaseRowLabel(lease.rowNumber),
          column: '租客姓名',
          message: `手机号 ${lease.tenantPhone} 已对应租客「${existing}」，与「${lease.tenantName ?? ''}」不一致`,
        });
      }
    }
  }

  /**
   * 同房间租约按开始日期排序，前段结束日期裁剪到后段开始前一天（重叠视为提前退租）；
   * 裁剪后结束日期早于开始日期则报错并剔除，返回被剔除的行号集合。
   */
  private clipOverlappingLeases(
    leases: HistoryLeaseCommand[],
    errors: HistoryValidationError[],
  ): Set<number> {
    const clippedOut = new Set<number>();
    const byRoom = new Map<string, HistoryLeaseCommand[]>();
    for (const lease of leases) {
      const key = roomKeyOf(lease.apartmentName, lease.roomNo);
      byRoom.set(key, [...(byRoom.get(key) ?? []), lease]);
    }
    for (const group of byRoom.values()) {
      const sorted = [...group].sort(
        (a, b) => a.startDate.getTime() - b.startDate.getTime(),
      );
      for (let i = 0; i < sorted.length - 1; i++) {
        const current = sorted[i];
        const clipped = dayjs.utc(sorted[i + 1].startDate).subtract(1, 'day');
        if (clipped.isBefore(dayjs.utc(current.endDate), 'day')) {
          current.endDate = clipped.startOf('day').toDate();
        }
        if (
          dayjs
            .utc(current.endDate)
            .isBefore(dayjs.utc(current.startDate), 'day')
        ) {
          clippedOut.add(current.rowNumber);
          errors.push({
            row: leaseRowLabel(current.rowNumber),
            column: '租约结束日期',
            message: '与后一段租约重叠，裁剪后结束日期早于开始日期',
          });
        }
      }
    }
    return clippedOut;
  }

  /** 抄表行的 公寓名称+房间号 必须出现在租约台账中 */
  private assertReadingsLinked(
    readings: HistoryReadingCommand[],
    leases: HistoryLeaseCommand[],
    errors: HistoryValidationError[],
  ): void {
    const roomKeys = new Set(
      leases.map((l) => roomKeyOf(l.apartmentName, l.roomNo)),
    );
    for (const reading of readings) {
      if (!roomKeys.has(roomKeyOf(reading.apartmentName, reading.roomNo))) {
        errors.push({
          row: readingRowLabel(reading.rowNumber),
          column: '房间号',
          message: `房间「${reading.apartmentName}/${reading.roomNo}」未在租约台账中出现`,
        });
      }
    }
  }

  /** 同房间同类型读数按日期必须非递减 */
  private assertReadingsNonDecreasing(
    readings: HistoryReadingCommand[],
    errors: HistoryValidationError[],
  ): void {
    const groups = new Map<string, HistoryReadingCommand[]>();
    for (const reading of readings) {
      const key = roomKeyOf(reading.apartmentName, reading.roomNo);
      groups.set(key, [...(groups.get(key) ?? []), reading]);
    }
    for (const [key, group] of groups) {
      const sorted = [...group].sort(
        (a, b) => a.readingDate.getTime() - b.readingDate.getTime(),
      );
      this.assertSeriesNonDecreasing(key, sorted, 'water', errors);
      this.assertSeriesNonDecreasing(key, sorted, 'power', errors);
    }
  }

  /** 校验单条读数序列（水/电）非递减 */
  private assertSeriesNonDecreasing(
    roomKey: string,
    sorted: HistoryReadingCommand[],
    type: 'water' | 'power',
    errors: HistoryValidationError[],
  ): void {
    const column = type === 'water' ? '水表读数' : '电表读数';
    const valueOf = (r: HistoryReadingCommand) =>
      type === 'water' ? r.waterValue : r.powerValue;
    let previous: HistoryReadingCommand | null = null;
    for (const reading of sorted) {
      if (valueOf(reading) === undefined) continue;
      if (
        previous &&
        valueOf(previous) !== undefined &&
        valueOf(reading)! < valueOf(previous)!
      ) {
        errors.push({
          row: readingRowLabel(reading.rowNumber),
          column,
          message: `房间「${roomKey}」${column}不能小于之前日期的读数`,
        });
      }
      previous = reading;
    }
  }

  /** 抄表日期须落在某段裁剪后租约期间内，或紧邻前后 31 天内（兼容入住前初始读数） */
  private assertReadingDatesNearLease(
    readings: HistoryReadingCommand[],
    leases: HistoryLeaseCommand[],
    errors: HistoryValidationError[],
  ): void {
    const leasesByRoom = new Map<string, HistoryLeaseCommand[]>();
    for (const lease of leases) {
      const key = roomKeyOf(lease.apartmentName, lease.roomNo);
      leasesByRoom.set(key, [...(leasesByRoom.get(key) ?? []), lease]);
    }
    for (const reading of readings) {
      const group =
        leasesByRoom.get(roomKeyOf(reading.apartmentName, reading.roomNo)) ??
        [];
      if (group.length === 0) continue;
      const readingDay = dayjs.utc(reading.readingDate);
      const covered = group.some((lease) => {
        const lower = dayjs
          .utc(lease.startDate)
          .subtract(READING_DATE_TOLERANCE_DAYS, 'day');
        const upper = dayjs
          .utc(lease.endDate)
          .add(READING_DATE_TOLERANCE_DAYS, 'day');
        return (
          !readingDay.isBefore(lower, 'day') &&
          !readingDay.isAfter(upper, 'day')
        );
      });
      if (!covered) {
        errors.push({
          row: readingRowLabel(reading.rowNumber),
          column: '抄表日期',
          message: `抄表日期不在房间「${reading.apartmentName}/${reading.roomNo}」任何租约期间内（允许前后 ${READING_DATE_TOLERANCE_DAYS} 天）`,
        });
      }
    }
  }

  /** 数值列非负校验 */
  private assertNonNegative(
    addError: (column: string, message: string) => void,
    entries: Array<[string, number | undefined]>,
  ): void {
    for (const [column, value] of entries) {
      if (value !== undefined && value < 0) {
        addError(column, `${column}不能小于 0`);
      }
    }
  }

  /** 单价列必须大于 0 */
  private assertPositive(
    addError: (column: string, message: string) => void,
    entries: Array<[string, number | undefined]>,
  ): void {
    for (const [column, value] of entries) {
      if (value !== undefined && value <= 0) {
        addError(column, `${column}必须大于 0`);
      }
    }
  }

  /** 把支持的日期字符串解析为 dayjs UTC 零点对象 */
  private parseDate(value: string | undefined): dayjs.Dayjs {
    if (!value) {
      throw new Error('日期格式不正确');
    }
    const parts = this.tryParseDateParts(value);
    if (!parts) {
      throw new Error('日期格式不正确');
    }
    const { year, month, day } = parts;
    return dayjs
      .utc(
        `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      )
      .startOf('day');
  }

  /** 支持的日期格式：YYYY-MM-DD / YYYY/MM/DD / YYYY年M月D日 */
  private tryParseDateParts(
    value: string,
  ): { year: number; month: number; day: number } | null {
    const match =
      /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(value) ||
      /^(\d{4})年(\d{1,2})月(\d{1,2})日$/.exec(value);
    if (!match) return null;
    return {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
    };
  }

  /** 日期格式与合法性校验（如 2024-02-30 视为非法） */
  private isValidDate(value: string): boolean {
    const parts = this.tryParseDateParts(value);
    if (!parts) return false;
    const { year, month, day } = parts;
    const date = new Date(year, month - 1, day);
    return (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    );
  }
}
