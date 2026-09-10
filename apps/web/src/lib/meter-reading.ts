import type { MeterReading, MeterTransitionDto } from '@rental-hub/api-client';
import type { Rule } from 'antd/es/form';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import { formatDate } from './format';

/** 抄表录入表单值（房间分表与总表共用） */
export interface MeterReadingFormValues {
  readingDate: Dayjs;
  waterValue: number;
  powerValue: number;
  waterTransition?: MeterTransitionDto;
  powerTransition?: MeterTransitionDto;
  note?: string;
}

/** 抄表录入提交载荷（不含归属方 id） */
export interface MeterReadingPayload {
  readingDate: string;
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

/** 已校验表单值 → 提交载荷：日期格式化、换表/回零字段未选类型时剔除、空备注剔除 */
export function buildReadingPayload(
  values: MeterReadingFormValues,
): MeterReadingPayload {
  return {
    readingDate: values.readingDate.format('YYYY-MM-DD'),
    waterValue: values.waterValue,
    powerValue: values.powerValue,
    waterTransition: values.waterTransition?.kind
      ? values.waterTransition
      : undefined,
    powerTransition: values.powerTransition?.kind
      ? values.powerTransition
      : undefined,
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

/** 历史读数行：同一天的水/电两条记录合并为一行 */
export interface MergedReadingRow {
  key: string;
  readingDate: string;
  waterValue?: number;
  powerValue?: number;
  note?: string | null;
}

/** 按抄表日期合并水电读数（备注以「；」连接），按日期倒序返回 */
export function mergeReadingsByDate(
  readings: MeterReading[],
): MergedReadingRow[] {
  const rows = new Map<string, MergedReadingRow>();
  for (const reading of readings) {
    const row = rows.get(reading.readingDate) ?? {
      key: reading.readingDate,
      readingDate: reading.readingDate,
    };
    if (reading.meter?.type === 'WATER') {
      row.waterValue = reading.value;
    } else if (reading.meter?.type === 'POWER') {
      row.powerValue = reading.value;
    }
    row.note = [row.note, reading.note].filter(Boolean).join('；') || null;
    rows.set(reading.readingDate, row);
  }
  return [...rows.values()].sort((a, b) =>
    b.readingDate.localeCompare(a.readingDate),
  );
}

/** 历史读数表格列（抄表管理 / 总表抄表 / 拿房合同抄表 Tab 共用） */
export const readingHistoryColumns: ColumnsType<MergedReadingRow> = [
  {
    title: '抄表日期',
    dataIndex: 'readingDate',
    width: 115,
    render: formatDate,
  },
  {
    title: '水表读数',
    dataIndex: 'waterValue',
    width: 110,
    align: 'right',
    render: (v: number | undefined) => v ?? '-',
  },
  {
    title: '电表读数',
    dataIndex: 'powerValue',
    width: 110,
    align: 'right',
    render: (v: number | undefined) => v ?? '-',
  },
  {
    title: '备注',
    dataIndex: 'note',
    ellipsis: true,
    render: (v: string | null | undefined) => v || '-',
  },
];
