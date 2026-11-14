import type { InvestmentModel } from './calc';

const formatMoney = (value: number) =>
  `¥${value.toLocaleString('zh-CN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;

const formatPercent = (value: number | null) =>
  value === null ? '—' : `${value.toFixed(2)}%`;

const formatYears = (value: number | null) =>
  value === null ? '持有期内未回收' : `${value.toFixed(1)} 年`;

/** 投资测算结果的精简指标，完整年度现金流在详情中查看。 */
export function investmentSummary(model: InvestmentModel) {
  return [
    { label: '总投入', value: formatMoney(model.totalInvest) },
    { label: '自有资金', value: formatMoney(model.equity) },
    {
      label: 'IRR',
      value:
        model.irr === null
          ? '持有期内无法转正'
          : formatPercent(model.irr * 100),
    },
    { label: '净现值 NPV', value: formatMoney(model.npv) },
    { label: '静态回收期', value: formatYears(model.staticPayback) },
    { label: '首年 NOI', value: formatMoney(model.year1.noi) },
  ];
}

export function investmentDetailedMetrics(model: InvestmentModel) {
  return [
    {
      label: 'IRR',
      value:
        model.irr === null
          ? '持有期内无法转正'
          : formatPercent(model.irr * 100),
    },
    { label: '净现值 NPV', value: formatMoney(model.npv) },
    { label: '净变现值 NRV', value: formatMoney(model.nrv) },
    { label: '静态回收期', value: formatYears(model.staticPayback) },
    { label: '动态回收期', value: formatYears(model.dynamicPayback) },
    {
      label: '资本化率',
      value: model.capRate === null ? '—' : `${model.capRate.toFixed(2)}%`,
    },
    {
      label: '现金回报率 CoC',
      value:
        model.cashOnCash === null ? '—' : `${model.cashOnCash.toFixed(2)}%`,
    },
    {
      label: '偿债备付率 DSCR',
      value: model.dscr === null ? '—' : model.dscr.toFixed(2),
    },
  ];
}

export function investmentComparisonMetrics(model: InvestmentModel) {
  return [
    { label: '总投入', value: formatMoney(model.totalInvest) },
    { label: '自有资金', value: formatMoney(model.equity) },
    ...investmentDetailedMetrics(model),
  ];
}

export function formatInvestmentMoney(value: number) {
  return formatMoney(value);
}
