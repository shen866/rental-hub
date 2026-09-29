/**
 * 两方案对比的行定义与取值（移植自 invest 小程序 pages/compare/compare.js 的纯逻辑部分）。
 * 金额统一折算为万元展示，单元格只放数字避免全角/半角宽度错位。
 */
import type { InvestmentModel } from '../../lib/investment/calc';

export type CompareMetricKey = keyof Pick<
  InvestmentModel,
  | 'totalInvest'
  | 'equity'
  | 'irr'
  | 'npv'
  | 'nrv'
  | 'staticPayback'
  | 'dynamicPayback'
  | 'capRate'
  | 'cashOnCash'
  | 'dscr'
>;

type RowType = 'money' | 'pct' | 'year' | 'ratio';

interface CompareRowDef {
  key: CompareMetricKey;
  label: string;
  type: RowType;
  /** pct 行的换算系数（calc 返回的 IRR 是小数，需 ×100） */
  scale?: number;
  better?: 'high' | 'low';
  /** 缺失值（期内无法回收/转正）参与比较时的替代分值 */
  nullScore?: number;
}

export const COMPARE_ROW_DEFS: CompareRowDef[] = [
  { key: 'totalInvest', label: '总投入（万元）', type: 'money' },
  { key: 'equity', label: '自有资金（万元）', type: 'money' },
  {
    key: 'irr',
    label: 'IRR（%）',
    type: 'pct',
    scale: 100,
    better: 'high',
    nullScore: -Infinity,
  },
  { key: 'npv', label: 'NPV（万元）', type: 'money', better: 'high' },
  { key: 'nrv', label: 'NRV（万元）', type: 'money', better: 'high' },
  {
    key: 'staticPayback',
    label: '静态回收期（年）',
    type: 'year',
    better: 'low',
    nullScore: Infinity,
  },
  {
    key: 'dynamicPayback',
    label: '动态回收期（年）',
    type: 'year',
    better: 'low',
    nullScore: Infinity,
  },
  { key: 'capRate', label: '资本化率（%）', type: 'pct', better: 'high' },
  { key: 'cashOnCash', label: '现金回报率（%）', type: 'pct', better: 'high' },
  { key: 'dscr', label: 'DSCR', type: 'ratio', better: 'high' },
];

/** 千分位 + 固定位小数 */
export function fixed(v: number, digits: number): string {
  const sign = v < 0 ? '-' : '';
  const parts = Math.abs(v).toFixed(digits).split('.');
  return (
    sign +
    parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') +
    (parts[1] ? '.' + parts[1] : '')
  );
}

/** 单元格取值：null/undefined 显示占位（IRR 缺失显示「无法转正」，其余显示 —） */
export function fmtValue(
  row: CompareRowDef,
  v: number | null | undefined,
): string {
  if (v === null || v === undefined) {
    return row.key === 'irr' ? '无法转正' : '—';
  }
  if (row.type === 'money') return fixed(v / 10000, 2);
  if (row.type === 'pct') return fixed(v * (row.scale ?? 1), 2);
  return fixed(v, 2);
}

/** 差值列（B − A） */
export function fmtDiff(
  row: CompareRowDef,
  a: number | null | undefined,
  b: number | null | undefined,
): string {
  if (typeof a !== 'number' || typeof b !== 'number') return '—';
  const d = b - a;
  const sign = d > 0 ? '+' : '';
  if (row.type === 'money') return sign + fixed(d / 10000, 2);
  if (row.type === 'pct') return sign + fixed(d * (row.scale ?? 1), 2);
  return sign + fixed(d, 2);
}

/** 缺失值参与比较的替代分值 */
export function scoreOf(
  row: CompareRowDef,
  v: number | null | undefined,
): number | null {
  if (typeof v === 'number') return v;
  return row.nullScore === undefined ? null : row.nullScore;
}

export interface CompareRowView {
  key: CompareMetricKey;
  label: string;
  a: string;
  b: string;
  diff: string;
  /** 该指标更优的一侧：'a' | 'b' | '' */
  better: '' | 'a' | 'b';
}

/** 由两个测算模型构建对比表行 */
export function buildCompareRows(
  modelA: InvestmentModel,
  modelB: InvestmentModel,
): CompareRowView[] {
  return COMPARE_ROW_DEFS.map((row) => {
    const va = modelA[row.key];
    const vb = modelB[row.key];
    let better: '' | 'a' | 'b' = '';
    if (row.better) {
      const sa = scoreOf(row, va);
      const sb = scoreOf(row, vb);
      if (sa !== null && sb !== null && sa !== sb) {
        better = (row.better === 'high' ? sa > sb : sa < sb) ? 'a' : 'b';
      }
    }
    return {
      key: row.key,
      label: row.label,
      a: fmtValue(row, va),
      b: fmtValue(row, vb),
      diff: fmtDiff(row, va, vb),
      better,
    };
  });
}
