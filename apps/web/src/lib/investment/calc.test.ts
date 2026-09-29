import {
  annualDebtService,
  buildModel,
  irr,
  loanBalanceAfterMonths,
  monthlyPmt,
  npv,
  paybackPeriod,
} from './calc';
import { DEFAULT_INPUTS } from './defaults';

describe('monthlyPmt', () => {
  it('利率为 0 时均摊本金', () => {
    expect(monthlyPmt(120000, 0, 5)).toBe(2000);
  });

  it('期限非正数时返回 0', () => {
    expect(monthlyPmt(120000, 4.9, 0)).toBe(0);
  });

  it('等额本息 60 期后剩余本金归 0', () => {
    const amount = 1000000;
    const years = 5;
    const pmt = monthlyPmt(amount, 4.9, years);
    // 月供 ≈ 本金，逐月余额公式在 k=n 时应恰好为 0（浮点近似）
    const i = 4.9 / 1200;
    const n = years * 12;
    const balance =
      amount * Math.pow(1 + i, n) - (pmt * (Math.pow(1 + i, n) - 1)) / i;
    expect(Math.abs(balance)).toBeLessThan(1e-6);
  });
});

describe('npv / irr', () => {
  it('npv 按复利折现求和', () => {
    expect(npv(0.1, [-1000, 550, 605])).toBeCloseTo(
      -1000 + 550 / 1.1 + 605 / 1.21,
      6,
    );
  });

  it('irr 使 npv 收敛到 0', () => {
    const cfs = [-1000, 500, 600];
    const value = irr(cfs);
    expect(value).not.toBeNull();
    // 二分收敛精度：区间宽度 < 1e-7，NPV 足够接近 0
    expect(Math.abs(npv(value as number, cfs))).toBeLessThan(1e-3);
  });

  it('现金流始终为负时 irr 返回 null', () => {
    expect(irr([-1000, -100, -100])).toBeNull();
  });
});

describe('paybackPeriod', () => {
  it('线性插值计算回收期', () => {
    expect(paybackPeriod([-100, 60, 60])).toBeCloseTo(1 + 40 / 60, 6);
  });

  it('期内未回收返回 null', () => {
    expect(paybackPeriod([-100, 10, 10])).toBeNull();
  });
});

describe('annualDebtService / loanBalanceAfterMonths', () => {
  const annuityLoan = {
    amount: 1000000,
    rate: 4.9,
    years: 5,
    method: '等额本息' as const,
  };
  const interestOnlyLoan = {
    amount: 1000000,
    rate: 6,
    years: 3,
    method: '先息后本' as const,
  };

  it('等额本息期限内每年还本付息 = 月供 × 12，期限外为 0', () => {
    const ds = monthlyPmt(1000000, 4.9, 5) * 12;
    expect(annualDebtService(annuityLoan, 1)).toBeCloseTo(ds, 6);
    expect(annualDebtService(annuityLoan, 5)).toBeCloseTo(ds, 6);
    expect(annualDebtService(annuityLoan, 6)).toBe(0);
  });

  it('先息后本到期年额外归还本金', () => {
    expect(annualDebtService(interestOnlyLoan, 1)).toBe(60000);
    expect(annualDebtService(interestOnlyLoan, 3)).toBe(1060000);
    expect(annualDebtService(interestOnlyLoan, 4)).toBe(0);
  });

  it('先息后本到期后剩余本金为 0，未到期保持全额', () => {
    expect(loanBalanceAfterMonths(interestOnlyLoan, 24)).toBe(1000000);
    expect(loanBalanceAfterMonths(interestOnlyLoan, 36)).toBe(0);
  });

  it('无贷款时还本付息与余额均为 0', () => {
    expect(annualDebtService(null, 1)).toBe(0);
    expect(loanBalanceAfterMonths(null, 12)).toBe(0);
  });
});

describe('buildModel', () => {
  it('默认参数（无贷款）：总投入、首年经营数据与指标', () => {
    const m = buildModel(DEFAULT_INPUTS);
    expect(m.totalInvest).toBe(420000);
    expect(m.equity).toBe(420000);
    expect(m.cashflows).toHaveLength(5);
    // 首年收入 = (20 × 2500 × 0.9 + 0) × 12 = 540000
    expect(m.year1.revenue).toBe(540000);
    // 承包租金 400000；运营费 = 8000×12 + 5%×540000 = 123000；NOI = 17000
    expect(m.year1.landlordRent).toBe(400000);
    expect(m.year1.opCost).toBe(123000);
    expect(m.year1.noi).toBe(17000);
    // 无贷款：DSCR / CoC 不适用；IRR 为负（约 -15.36%），静态/动态回收期内无法回收
    expect(m.dscr).toBeNull();
    expect(m.cashOnCash).toBeNull();
    expect(m.irr).toBeCloseTo(-0.1536, 4);
    expect(m.staticPayback).toBeNull();
    expect(m.dynamicPayback).toBeNull();
    // 资本化率 = 17000 ÷ 420000 ≈ 4.05%
    expect(m.capRate).toBeCloseTo(4.05, 2);
    // 无退出变现：NRV = 押金可退 100000，计入第 5 年净现金流
    expect(m.nrv).toBe(100000);
    expect(m.cashflows[4].netCF).toBe(m.cashflows[4].noi + 100000);
  });

  it('免租期只影响首年收入与承包租金', () => {
    const m = buildModel({ ...DEFAULT_INPUTS, rentFreeMonths: 3 });
    const factor = 9 / 12;
    expect(m.year1.revenue).toBe(540000 * factor);
    expect(m.year1.landlordRent).toBe(400000 * factor);
    expect(m.cashflows[1].revenue).toBe(540000 * (1 + 0.02));
  });

  it('有贷款时计算自有资金、CoC 与 DSCR', () => {
    const m = buildModel({
      ...DEFAULT_INPUTS,
      loanAmount: 200000,
      loanRate: 4.9,
      loanYears: 5,
    });
    expect(m.totalInvest).toBe(420000);
    expect(m.equity).toBe(220000);
    const ds1 = m.year1.debtService;
    expect(ds1).toBeCloseTo(monthlyPmt(200000, 4.9, 5) * 12, 2);
    // CoC = (NOI − 还本付息) ÷ 自有资金
    expect(m.cashOnCash).toBeCloseTo(
      Math.round(((17000 - ds1) / 220000) * 10000) / 100,
      2,
    );
    expect(m.dscr).toBeCloseTo(Math.round((17000 / ds1) * 100) / 100, 2);
    // 退出年净现金流 = 当年 NOI − 当年还本付息 + 退出回收（押金可退，无变现收入，贷款余额未清）
    const last = m.cashflows[4];
    expect(last.netCF).toBeCloseTo(
      last.noi - last.debtService + 100000 - m.balanceRemaining,
      1,
    );
  });

  it('退出变现与税费计入最后一年', () => {
    const m = buildModel({
      ...DEFAULT_INPUTS,
      exitPrice: 500000,
      exitCostRate: 10,
      depositRefundable: false,
    });
    expect(m.nrv).toBe(450000);
    expect(m.cashflows[4].netCF).toBe(m.cashflows[4].noi + 450000);
  });

  it('递增周期控制租金递增节奏', () => {
    const m = buildModel({
      ...DEFAULT_INPUTS,
      revenueGrowth: 10,
      revenueGrowthStep: 2,
    });
    expect(m.cashflows[0].revenue).toBe(540000);
    expect(m.cashflows[1].revenue).toBe(540000);
    expect(m.cashflows[2].revenue).toBeCloseTo(540000 * 1.1, 2);
  });
});
