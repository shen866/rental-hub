/**
 * 投资测算核心计算引擎（移植自 invest 小程序 utils/calc.js，纯函数无 UI 依赖）。
 * 金额单位：元；比率函数参数为小数（如 0.08），返回的小数指标调用方自行 ×100。
 */

/** 还款方式 */
export type RepayMethod = '等额本息' | '先息后本';

/** 测算输入参数（字段全可选，缺省按 0 / 默认值处理） */
export interface InvestmentInputs {
  projectName?: string;
  holdingYears?: number;
  rentFreeMonths?: number;
  deposit?: number;
  transferFee?: number;
  renovationCost?: number;
  otherCost?: number;
  roomCount?: number;
  unitRent?: number;
  occupancy?: number;
  revenueGrowth?: number;
  revenueGrowthStep?: number;
  otherIncome?: number;
  landlordRent?: number;
  landlordGrowth?: number;
  landlordGrowthStep?: number;
  monthlyOpCost?: number;
  opCostRate?: number;
  loanAmount?: number;
  loanRate?: number;
  loanYears?: number;
  repayMethod?: string;
  exitPrice?: number;
  exitCostRate?: number;
  depositRefundable?: boolean;
  discountRate?: number;
}

/** 单年现金流明细 */
export interface CashflowRow {
  year: number;
  revenue: number;
  landlordRent: number;
  opCost: number;
  noi: number;
  debtService: number;
  netCF: number;
  cumulative: number;
}

/** buildModel 返回的完整测算模型 */
export interface InvestmentModel {
  inputs: InvestmentInputs;
  totalInvest: number;
  equity: number;
  balanceRemaining: number;
  year1: {
    revenue: number;
    landlordRent: number;
    opCost: number;
    noi: number;
    debtService: number;
    netCF: number;
  };
  /** 小数值（如 0.2337），null 表示持有期内无法转正 */
  irr: number | null;
  npv: number;
  nrv: number;
  /** 年，null 表示期内未回收 */
  staticPayback: number | null;
  dynamicPayback: number | null;
  /** 百分数值（如 12.34） */
  capRate: number | null;
  cashOnCash: number | null;
  dscr: number | null;
  cashflows: CashflowRow[];
  /** 未取整的净现金流序列（下标 0 为期初投入），供指标计算过程展示取原始值 */
  netCashflows: number[];
  discountedCashflows: number[];
  initialCF: number;
}

interface LoanParams {
  amount: number;
  rate: number;
  years: number;
  method: RepayMethod;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

/** NPV：sum cf_t / (1+rate)^t，t 从 0 起 */
export function npv(rate: number, cashflows: number[]): number {
  let sum = 0;
  for (let t = 0; t < cashflows.length; t++) {
    sum += cashflows[t] / Math.pow(1 + rate, t);
  }
  return sum;
}

/**
 * IRR：对 f(r) = sum cf_t/(1+r)^t 在 (-0.99, 10) 二分求根，
 * 先以步长 0.01 扫描变号区间，找不到返回 null。
 * @returns 小数值（如 0.2337）
 */
export function irr(cashflows: number[]): number | null {
  const f = (r: number) => npv(r, cashflows);
  const lo = -0.99;
  const hi = 10;
  const step = 0.01;
  let prevR = lo;
  let prevV = f(prevR);
  for (let r = lo + step; r <= hi; r += step) {
    const v = f(r);
    if (prevV === 0) return prevR;
    if (v === 0) return r;
    if (prevV * v < 0) {
      let a = prevR;
      let b = r;
      let fa = prevV;
      for (let i = 0; i < 200; i++) {
        const m = (a + b) / 2;
        const fm = f(m);
        if (Math.abs(fm) < 1e-10 || b - a < 1e-7) {
          return m;
        }
        if (fa * fm < 0) {
          b = m;
        } else {
          a = m;
          fa = fm;
        }
      }
      return (a + b) / 2;
    }
    prevR = r;
    prevV = v;
  }
  return null;
}

/** 等额本息月供（ratePct 为年利率 %） */
export function monthlyPmt(
  amount: number,
  ratePct: number,
  years: number,
): number {
  const n = years * 12;
  if (n <= 0) return 0;
  const i = ratePct / 1200;
  if (i === 0) return amount / n;
  const pow = Math.pow(1 + i, n);
  return (amount * i * pow) / (pow - 1);
}

/** 等额本息 k 个月后剩余本金 */
function annuityBalance(
  amount: number,
  ratePct: number,
  years: number,
  k: number,
): number {
  const n = years * 12;
  const i = ratePct / 1200;
  if (i === 0) return amount * (1 - k / n);
  const pow = Math.pow(1 + i, k);
  const pmt = monthlyPmt(amount, ratePct, years);
  return amount * pow - (pmt * (pow - 1)) / i;
}

/** 某年还本付息合计（loan.rate 为年利率 %，y 从 1 起） */
export function annualDebtService(loan: LoanParams | null, y: number): number {
  if (!loan || !loan.amount || loan.amount <= 0) return 0;
  const { amount, rate: ratePct, years } = loan;
  if (loan.method === '先息后本') {
    if (y < years) return (amount * ratePct) / 100;
    if (y === years) return (amount * ratePct) / 100 + amount;
    return 0;
  }
  if (y <= years) return monthlyPmt(amount, ratePct, years) * 12;
  return 0;
}

/** k 个月后剩余本金 */
export function loanBalanceAfterMonths(
  loan: LoanParams | null,
  months: number,
): number {
  if (!loan || !loan.amount || loan.amount <= 0) return 0;
  const { amount, rate: ratePct, years } = loan;
  if (years <= 0) return amount;
  if (loan.method === '先息后本') {
    return months >= years * 12 ? 0 : amount;
  }
  return annuityBalance(amount, ratePct, years, months);
}

/** 静态/动态回收期（线性插值，年）；动态回收期传入已折现的现金流 */
export function paybackPeriod(cashflows: number[]): number | null {
  let cum = cashflows[0];
  for (let y = 1; y < cashflows.length; y++) {
    const prev = cum;
    cum += cashflows[y];
    if (cum >= 0) {
      const cf = cashflows[y];
      if (cf <= 0) return y;
      return y - 1 + Math.abs(prev) / cf;
    }
  }
  return null;
}

/** 由输入参数构建完整测算模型 */
export function buildModel(inputs: InvestmentInputs): InvestmentModel {
  const holdingYears = Math.max(
    1,
    Math.min(30, Math.round(inputs.holdingYears || 5)),
  );
  const rentFreeMonths = Math.max(0, Math.min(11, inputs.rentFreeMonths || 0));

  const deposit = inputs.deposit || 0;
  const transferFee = inputs.transferFee || 0;
  const renovationCost = inputs.renovationCost || 0;
  const otherCost = inputs.otherCost || 0;

  const roomCount = inputs.roomCount || 0;
  const unitRent = inputs.unitRent || 0;
  const occupancy = inputs.occupancy || 0;
  const revenueGrowth = inputs.revenueGrowth || 0;
  const revenueGrowthStep = Math.max(
    1,
    Math.round(inputs.revenueGrowthStep) || 1,
  );
  const otherIncome = inputs.otherIncome || 0;

  const landlordRent = inputs.landlordRent || 0;
  const landlordGrowth = inputs.landlordGrowth || 0;
  const landlordGrowthStep = Math.max(
    1,
    Math.round(inputs.landlordGrowthStep) || 1,
  );
  const monthlyOpCost = inputs.monthlyOpCost || 0;
  const opCostRate = inputs.opCostRate || 0;

  const loanAmount = inputs.loanAmount || 0;
  const loan: LoanParams | null =
    loanAmount > 0
      ? {
          amount: loanAmount,
          rate: inputs.loanRate || 0,
          years: inputs.loanYears || 0,
          method: inputs.repayMethod === '先息后本' ? '先息后本' : '等额本息',
        }
      : null;

  const exitPrice = inputs.exitPrice || 0;
  const exitCostRate = inputs.exitCostRate || 0;
  const depositRefundable = inputs.depositRefundable !== false;
  const discountRate = (inputs.discountRate || 0) / 100;

  const monthFactor = (12 - rentFreeMonths) / 12;

  const totalInvest = deposit + transferFee + renovationCost + otherCost;
  const equity = totalInvest - loanAmount;

  const balanceMonths = Math.min(holdingYears * 12, loan ? loan.years * 12 : 0);
  const balanceRemaining = loan
    ? loanBalanceAfterMonths(loan, balanceMonths)
    : 0;

  const exitNet =
    exitPrice * (1 - exitCostRate / 100) -
    balanceRemaining +
    (depositRefundable ? deposit : 0);

  const cashflows: CashflowRow[] = [];
  const cfs: number[] = [-equity];
  const discountedCfs: number[] = [-equity];
  let cumulative = -equity;

  for (let y = 1; y <= holdingYears; y++) {
    const yearFactor = y === 1 ? monthFactor : 1;
    const revenue =
      (roomCount * unitRent * (occupancy / 100) + otherIncome) *
      12 *
      yearFactor *
      Math.pow(
        1 + revenueGrowth / 100,
        Math.floor((y - 1) / revenueGrowthStep),
      );
    const landlord =
      landlordRent *
      yearFactor *
      Math.pow(
        1 + landlordGrowth / 100,
        Math.floor((y - 1) / landlordGrowthStep),
      );
    const opCost = monthlyOpCost * 12 + (opCostRate / 100) * revenue;
    const noi = revenue - landlord - opCost;
    const ds = annualDebtService(loan, y);
    let netCF = noi - ds;
    if (y === holdingYears) netCF += exitNet;
    cumulative += netCF;

    cashflows.push({
      year: y,
      revenue: round2(revenue),
      landlordRent: round2(landlord),
      opCost: round2(opCost),
      noi: round2(noi),
      debtService: round2(ds),
      netCF: round2(netCF),
      cumulative: round2(cumulative),
    });
    cfs.push(netCF);
    discountedCfs.push(netCF / Math.pow(1 + discountRate, y));
  }

  const noi1 = cashflows[0].noi;
  const ds1 = cashflows[0].debtService;

  const irrValue = irr(cfs);
  const npvValue = npv(discountRate, cfs);

  return {
    inputs: { ...inputs },
    totalInvest: round2(totalInvest),
    equity: round2(equity),
    balanceRemaining: round2(balanceRemaining),
    year1: {
      revenue: cashflows[0].revenue,
      landlordRent: cashflows[0].landlordRent,
      opCost: cashflows[0].opCost,
      noi: cashflows[0].noi,
      debtService: cashflows[0].debtService,
      netCF: cashflows[0].netCF,
    },
    irr: irrValue === null ? null : Math.round(irrValue * 1e6) / 1e6,
    npv: round2(npvValue),
    nrv: round2(exitNet),
    staticPayback: paybackPeriod(cfs),
    dynamicPayback: paybackPeriod(discountedCfs),
    capRate:
      totalInvest > 0 ? round2((noi1 / totalInvest) * 10000) / 100 : null,
    cashOnCash:
      equity > 0 && loanAmount > 0
        ? round2(((noi1 - ds1) / equity) * 10000) / 100
        : null,
    dscr: ds1 > 0 ? round2((noi1 / ds1) * 100) / 100 : null,
    cashflows,
    netCashflows: cfs.slice(),
    discountedCashflows: discountedCfs.slice(),
    initialCF: round2(-equity),
  };
}
