import { useMemo } from 'react';
import { EChart } from '../../../components';
import type { EChartOption } from '../../../components';
import type { CashflowRow } from '../../../lib/investment/calc';

const COLOR_POS = '#52c41a';
const COLOR_NEG = '#ff4d4f';
const COLOR_LINE = '#1677ff';

/** 金额格式化为万元显示（对齐小程序图表刻度） */
export function formatWan(v: number): string {
  const wan = v / 10000;
  if (Math.abs(wan) >= 100) return String(Math.round(wan));
  if (Math.abs(wan) >= 10) return String(Math.round(wan * 10) / 10);
  return String(Math.round(wan * 100) / 100);
}

/** 由年度现金流构建 echarts option：净现金流柱状（正绿负红）+ 累计现金流折线 */
export function buildCashflowOption(cashflows: CashflowRow[]): EChartOption {
  const years = cashflows.map((cf) => `${cf.year}年`);
  const netCFs = cashflows.map((cf) => cf.netCF);
  const cumulatives = cashflows.map((cf) => cf.cumulative);
  return {
    legend: { data: ['净现金流', '累计现金流'], top: 0 },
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
    series: [
      {
        name: '净现金流',
        type: 'bar',
        data: netCFs,
        barMaxWidth: 36,
        itemStyle: {
          color: (params) =>
            Number(params.value) >= 0 ? COLOR_POS : COLOR_NEG,
        },
      },
      {
        name: '累计现金流',
        type: 'line',
        data: cumulatives,
        itemStyle: { color: COLOR_LINE },
        lineStyle: { width: 2 },
      },
    ],
  };
}

interface CashflowChartProps {
  cashflows: CashflowRow[];
  height?: number;
}

/** 年度现金流图：净现金流柱状 + 累计现金流折线（小程序详情页图表的 echarts 实现） */
export default function CashflowChart({
  cashflows,
  height,
}: CashflowChartProps) {
  const option = useMemo(() => buildCashflowOption(cashflows), [cashflows]);
  return <EChart option={option} height={height} />;
}
