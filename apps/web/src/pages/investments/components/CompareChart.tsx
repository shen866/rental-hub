import { useMemo } from 'react';
import { EChart } from '../../../components';
import type { EChartOption } from '../../../components';
import type { CashflowRow } from '../../../lib/investment/calc';
import { formatWan } from './CashflowChart';

const COLOR_A = '#1677ff';
const COLOR_B = '#fa8c16';

export interface CompareSeries {
  name: string;
  cashflows: CashflowRow[];
}

/** 由两方案的累计现金流构建 echarts option（A 主色、B 橙色折线） */
export function buildCompareOption(
  seriesA: CompareSeries,
  seriesB: CompareSeries,
): EChartOption {
  const n = Math.max(seriesA.cashflows.length, seriesB.cashflows.length);
  const years = Array.from({ length: n }, (_, i) => {
    const cf = seriesA.cashflows[i] ?? seriesB.cashflows[i];
    return `${cf?.year ?? i + 1}年`;
  });
  const toLine = (series: CompareSeries, color: string) => ({
    name: series.name,
    type: 'line' as const,
    data: series.cashflows.map((cf) => cf.cumulative),
    itemStyle: { color },
    lineStyle: { width: 2 },
  });
  return {
    legend: { data: [seriesA.name, seriesB.name], top: 0 },
    grid: { left: 12, right: 20, top: 36, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value) => `${Number(value).toLocaleString('zh-CN')} 元`,
    },
    xAxis: { type: 'category', data: years },
    yAxis: {
      type: 'value',
      axisLabel: { formatter: (value: number) => formatWan(value) + '万' },
    },
    series: [toLine(seriesA, COLOR_A), toLine(seriesB, COLOR_B)],
  };
}

interface CompareChartProps {
  seriesA: CompareSeries;
  seriesB: CompareSeries;
  height?: number;
}

/** 两方案累计现金流对比折线图 */
export default function CompareChart({
  seriesA,
  seriesB,
  height,
}: CompareChartProps) {
  const option = useMemo(
    () => buildCompareOption(seriesA, seriesB),
    [seriesA, seriesB],
  );
  return <EChart option={option} height={height} />;
}
