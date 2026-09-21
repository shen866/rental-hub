import type {
  MeterReadingResponseDto,
  MeterReadingRoomDtoReadingStatus,
  MeterTransitionDto,
} from '@rental-hub/api-client';
import type { Rule } from 'antd/es/form';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { type Dayjs } from 'dayjs';
import { formatDateTime, formatMonth } from './format';

/** 距出账日天数（负数 = 已过出账日，0 = 今天，null = 无出账日） */
export function daysUntilBilling(
  date: string | null | undefined,
): number | null {
  if (!date) return null;
  return dayjs(date).startOf('day').diff(dayjs().startOf('day'), 'day');
}

/** 出账倒计时文案：今天出账 / 明天出账 / N 天后出账（已过出账日归入今天） */
export function billingCountdownText(days: number | null): string {
  if (days === null) return '-';
  if (days <= 0) return '今天出账';
  if (days === 1) return '明天出账';
  return `${days} 天后出账`;
}

/**
 * 是否落在「未来 N 天内出账」窗口（含今天与已逾期；无出账日只在不限窗口时显示）。
 * 缺初始读数与任务逾期视为需要立即处理，不论窗口大小都保留显示。
 */
export function withinBillingWindow(
  nextBillingDate: string | null | undefined,
  days: number | null,
  readingStatus?: MeterReadingRoomDtoReadingStatus,
): boolean {
  if (days === null) return true;
  if (readingStatus === 'MISSING_INITIAL' || readingStatus === 'OVERDUE') {
    return true;
  }
  const remaining = daysUntilBilling(nextBillingDate);
  return remaining !== null && remaining <= days;
}

/**
 * 录入读数弹窗的默认抄表月份：缺初始读数补租约/合同起始月，其余任务用当月
 */
export function defaultReadingMonth(
  readingStatus: MeterReadingRoomDtoReadingStatus | undefined,
  startDate: string | null | undefined,
): Dayjs {
  if (readingStatus === 'MISSING_INITIAL' && startDate) {
    return dayjs(startDate);
  }
  return dayjs();
}

/** 批量录入共用的默认抄表月份：取各任务应抄月份中最早的（空列表回落当月） */
export function earliestReadingMonth(
  rooms: {
    readingStatus: MeterReadingRoomDtoReadingStatus;
    startDate?: string | null;
  }[],
): Dayjs {
  return rooms
    .map((room) => defaultReadingMonth(room.readingStatus, room.startDate))
    .reduce(
      (earliest, month) => (month.isBefore(earliest) ? month : earliest),
      dayjs(),
    );
}

/** 读数衔接种类（表单）：NORMAL=正常抄表，提交时不携带衔接信息 */
export type MeterTransitionFormKind = 'NORMAL' | 'REPLACEMENT' | 'RESET';

/** 读数衔接表单值：换表/回零必须提供旧表终值、新表起值与原因（表单必填校验保证） */
export type MeterTransitionFormValues =
  | { kind: 'NORMAL' }
  | {
      kind: 'REPLACEMENT' | 'RESET';
      oldFinalValue: number;
      newInitialValue: number;
      reason: string;
    };

/** 抄表录入表单值（房间分表与总表共用；month 为归属月份，可提前选择下月） */
export interface MeterReadingFormValues {
  month: Dayjs;
  waterValue: number;
  powerValue: number;
  waterTransition?: MeterTransitionFormValues;
  powerTransition?: MeterTransitionFormValues;
  note?: string;
}

/** 抄表录入提交载荷（不含归属方 id） */
export interface MeterReadingPayload {
  month: string;
  waterValue: number;
  powerValue: number;
  waterTransition?: MeterTransitionDto;
  powerTransition?: MeterTransitionDto;
  note?: string;
}

/** 水电用量与金额的实时预览（金额 = 用量 × 单价；读数或单价缺失的表计为 null） */
export interface UtilityUsagePreview {
  waterUsage: number | null;
  powerUsage: number | null;
  waterAmount: number | null;
  powerAmount: number | null;
}

/** 由补录表单的上下期读数与租约单价计算实时预览（读数倒退时用量为负，由展示层标红） */
export function computeUtilityUsagePreview(input: {
  previousWater?: number | null;
  currentWater?: number | null;
  previousPower?: number | null;
  currentPower?: number | null;
  waterUnitPrice?: number | null;
  powerUnitPrice?: number | null;
}): UtilityUsagePreview {
  const usage = (previous?: number | null, current?: number | null) =>
    typeof previous === 'number' && typeof current === 'number'
      ? current - previous
      : null;
  const waterUsage = usage(input.previousWater, input.currentWater);
  const powerUsage = usage(input.previousPower, input.currentPower);
  return {
    waterUsage,
    powerUsage,
    waterAmount:
      waterUsage !== null && input.waterUnitPrice != null
        ? waterUsage * input.waterUnitPrice
        : null,
    powerAmount:
      powerUsage !== null && input.powerUnitPrice != null
        ? powerUsage * input.powerUnitPrice
        : null,
  };
}

/** 表单衔接值 → 提交载荷：正常抄表（含未选择）不携带衔接信息 */
function buildTransitionPayload(
  transition?: MeterTransitionFormValues,
): MeterTransitionDto | undefined {
  if (!transition || transition.kind === 'NORMAL') return undefined;
  return {
    kind: transition.kind,
    oldFinalValue: transition.oldFinalValue,
    newInitialValue: transition.newInitialValue,
    reason: transition.reason,
  };
}

/** 已校验表单值 → 提交载荷：月份格式化（YYYY-MM）、正常抄表剔除衔接、空备注剔除 */
export function buildReadingPayload(
  values: MeterReadingFormValues,
): MeterReadingPayload {
  return {
    month: values.month.format('YYYY-MM'),
    waterValue: values.waterValue,
    powerValue: values.powerValue,
    waterTransition: buildTransitionPayload(values.waterTransition),
    powerTransition: buildTransitionPayload(values.powerTransition),
    note: values.note || undefined,
  };
}

/** 读数小于上次读数时的弱校验警告（不阻断提交） */
export function readingRegressionWarning(
  label: string,
  lastValue: number | null | undefined,
): Rule {
  return {
    warningOnly: true,
    validator: (_, value: number | undefined) =>
      value !== undefined && lastValue != null && value < lastValue
        ? Promise.reject(new Error(`小于最近${label}读数，请确认是否录入错误`))
        : Promise.resolve(),
  };
}

/** 历史读数行：同月的水/电两条记录合并为一行（保留各自记录 id 供更正） */
export interface MergedReadingRow {
  key: string;
  /** 归属月份（读数记录的 month，ISO 日期字符串） */
  month: string;
  waterValue?: number;
  powerValue?: number;
  waterReadingId?: string;
  powerReadingId?: string;
  /** 任一读数最近一次被修改（更正/终读覆盖）的时间 */
  updatedAt?: string | null;
  /** 该月任一读数最近一次被更正的时间（未被更正为空） */
  correctedAt?: string | null;
  note?: string | null;
}

/** 取两个可空时间中较晚的一个，用于合并同月两条读数的修改时间 */
const latestInstant = (a?: string | null, b?: string | null): string | null => {
  if (!a) return b ?? null;
  if (!b) return a;
  return a >= b ? a : b;
};

/** 按归属月份合并水电读数（备注以「；」连接），按月份倒序返回 */
export function mergeReadingsByMonth(
  readings: MeterReadingResponseDto[],
): MergedReadingRow[] {
  const rows = new Map<string, MergedReadingRow>();
  for (const reading of readings) {
    const row = rows.get(reading.month) ?? {
      key: reading.month,
      month: reading.month,
    };
    if (reading.meterType === 'WATER') {
      row.waterValue = reading.value;
      row.waterReadingId = reading.id;
    } else if (reading.meterType === 'POWER') {
      row.powerValue = reading.value;
      row.powerReadingId = reading.id;
    }
    row.updatedAt = latestInstant(row.updatedAt, reading.updatedAt);
    row.correctedAt = latestInstant(row.correctedAt, reading.correctedAt);
    row.note =
      [
        row.note,
        reading.note,
        reading.correctionNote ? `更正原因：${reading.correctionNote}` : null,
      ]
        .filter(Boolean)
        .join('；') || null;
    rows.set(reading.month, row);
  }
  return [...rows.values()].sort((a, b) => b.month.localeCompare(a.month));
}

/** 更正表单值（房间分表；水电读数可能只有一项有记录） */
export interface ReadingCorrectionValues {
  month: Dayjs;
  waterValue?: number;
  powerValue?: number;
  reason: string;
}

/** 单条读数的更正提交项（仅有改动的读数才会出现在提交列表里） */
export interface ReadingCorrectionItem {
  readingId: string;
  value: number;
  /** 仅当归属月份也被改动时携带 */
  month?: string;
}

/** 对比历史行与更正表单，产出实际改动的 PATCH 提交项（无改动返回空数组） */
export function buildReadingCorrection(
  row: MergedReadingRow,
  values: Partial<ReadingCorrectionValues>,
): ReadingCorrectionItem[] {
  const monthKey = values.month?.format('YYYY-MM');
  const monthChanged = !!monthKey && monthKey !== formatMonth(row.month);
  const items: ReadingCorrectionItem[] = [];
  const push = (
    readingId: string | undefined,
    originalValue: number | undefined,
    nextValue: number | undefined,
  ) => {
    if (!readingId || nextValue === undefined) return;
    if (!monthChanged && nextValue === originalValue) return;
    items.push({
      readingId,
      value: nextValue,
      ...(monthChanged ? { month: monthKey } : {}),
    });
  };
  push(row.waterReadingId, row.waterValue, values.waterValue);
  push(row.powerReadingId, row.powerValue, values.powerValue);
  return items;
}

/** 历史读数表格列（抄表管理 / 总表抄表 / 拿房合同抄表 Tab 共用） */
export const readingHistoryColumns: ColumnsType<MergedReadingRow> = [
  {
    title: '月份',
    dataIndex: 'month',
    width: 90,
    render: formatMonth,
  },
  {
    title: '水表读数',
    dataIndex: 'waterValue',
    width: 100,
    align: 'right',
    render: (v: number | undefined) => v ?? '-',
  },
  {
    title: '电表读数',
    dataIndex: 'powerValue',
    width: 100,
    align: 'right',
    render: (v: number | undefined) => v ?? '-',
  },
  {
    title: '更新时间',
    dataIndex: 'updatedAt',
    width: 130,
    render: formatDateTime,
  },
  {
    title: '备注',
    dataIndex: 'note',
    ellipsis: true,
    render: (v: string | null | undefined) => v || '-',
  },
];
