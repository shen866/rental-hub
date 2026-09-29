import { buildModel } from '../../lib/investment/calc';
import { DEFAULT_INPUTS } from '../../lib/investment/defaults';
import {
  buildCompareRows,
  COMPARE_ROW_DEFS,
  fmtDiff,
  fmtValue,
  scoreOf,
} from './compare-rows';

describe('compare-rows', () => {
  const modelA = buildModel(DEFAULT_INPUTS);
  // B：出租率更高 → IRR / NPV 更优
  const modelB = buildModel({ ...DEFAULT_INPUTS, occupancy: 95 });

  it('金额行折算为万元、IRR 行换算为百分数', () => {
    const totalRow = COMPARE_ROW_DEFS.find((r) => r.key === 'totalInvest')!;
    expect(fmtValue(totalRow, modelA.totalInvest)).toBe('42.00');
    const irrRow = COMPARE_ROW_DEFS.find((r) => r.key === 'irr')!;
    expect(fmtValue(irrRow, -0.1536)).toBe('-15.36');
    expect(fmtValue(irrRow, null)).toBe('无法转正');
    const paybackRow = COMPARE_ROW_DEFS.find((r) => r.key === 'staticPayback')!;
    expect(fmtValue(paybackRow, null)).toBe('—');
  });

  it('差值列 = B − A（万元）', () => {
    const row = COMPARE_ROW_DEFS.find((r) => r.key === 'npv')!;
    const diff = Number(fmtDiff(row, modelA.npv, modelB.npv).replace(/,/g, ''));
    expect(diff).toBeCloseTo((modelB.npv - modelA.npv) / 10000, 2);
    expect(fmtDiff(row, null, modelB.npv)).toBe('—');
  });

  it('收益类指标高者优、回收期短者优', () => {
    const rows = buildCompareRows(modelA, modelB);
    expect(rows.find((r) => r.key === 'irr')?.better).toBe('b');
    expect(rows.find((r) => r.key === 'npv')?.better).toBe('b');
    // A、B 均期内无法回收：回收期同分，不标优
    expect(rows.find((r) => r.key === 'staticPayback')?.better).toBe('');
  });

  it('回收期缺失值以 Infinity 参与比较，更短者优', () => {
    const modelC = buildModel({ ...DEFAULT_INPUTS, landlordRent: 300000 });
    const rows = buildCompareRows(modelA, modelC);
    // C 累计转正、A 未转正 → C 优
    expect(rows.find((r) => r.key === 'staticPayback')?.better).toBe('b');
  });

  it('scoreOf 处理缺失值', () => {
    const irrRow = COMPARE_ROW_DEFS.find((r) => r.key === 'irr')!;
    expect(scoreOf(irrRow, null)).toBe(-Infinity);
    const npvRow = COMPARE_ROW_DEFS.find((r) => r.key === 'npv')!;
    expect(scoreOf(npvRow, undefined)).toBeNull();
  });
});
