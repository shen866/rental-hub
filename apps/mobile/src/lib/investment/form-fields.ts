export const investmentNumericFields = [
  ['holdingYears', '承包年限（年）', 1, 30],
  ['rentFreeMonths', '免租期（月）', 0, 11],
  ['deposit', '租赁押金（元）', 0],
  ['transferFee', '承包/转让费（元）', 0],
  ['renovationCost', '装修改造成本（元）', 0],
  ['otherCost', '其他前期费用（元）', 0],
  ['roomCount', '房间数（间）', 0],
  ['unitRent', '单间月租金（元）', 0],
  ['occupancy', '平均出租率（%）', 0, 100],
  ['revenueGrowth', '租金递增率（%）', 0],
  ['revenueGrowthStep', '收入递增周期（年）', 1, 10],
  ['otherIncome', '其他月收入（元）', 0],
  ['landlordRent', '年付承包租金（元/年）', 0],
  ['landlordGrowth', '承包租金递增率（%）', 0],
  ['landlordGrowthStep', '承包租金递增周期（年）', 1, 10],
  ['monthlyOpCost', '月运营固定成本（元）', 0],
  ['opCostRate', '运营成本率（%）', 0],
  ['loanAmount', '贷款金额（元）', 0],
  ['loanRate', '贷款年利率（%）', 0],
  ['loanYears', '贷款期限（年）', 0],
  ['exitPrice', '期末转售/变现收入（元）', 0],
  ['exitCostRate', '变现税费率（%）', 0],
  ['discountRate', '折现率（%）', 0],
] as const;

export type InvestmentNumericField =
  (typeof investmentNumericFields)[number][0];

export const primaryInvestmentFields: InvestmentNumericField[] = [
  'holdingYears',
  'roomCount',
  'unitRent',
  'occupancy',
  'landlordRent',
];

export const advancedInvestmentFields = investmentNumericFields
  .map(([field]) => field)
  .filter((field) => !primaryInvestmentFields.includes(field));
