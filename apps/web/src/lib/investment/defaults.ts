import type {
  CreateInvestmentScenarioDto,
  InvestmentScenarioDto,
} from '@rental-hub/api-client';
import type { InvestmentInputs, RepayMethod } from './calc';

/** 新建方案的默认参数（对齐小程序端默认值） */
export const DEFAULT_INPUTS: Required<Omit<InvestmentInputs, 'repayMethod'>> & {
  repayMethod: RepayMethod;
} = {
  projectName: '未命名项目',
  holdingYears: 5,
  rentFreeMonths: 0,
  deposit: 100000,
  transferFee: 0,
  renovationCost: 300000,
  otherCost: 20000,
  roomCount: 20,
  unitRent: 2500,
  occupancy: 90,
  revenueGrowth: 2,
  revenueGrowthStep: 1,
  otherIncome: 0,
  landlordRent: 400000,
  landlordGrowth: 2,
  landlordGrowthStep: 1,
  monthlyOpCost: 8000,
  opCostRate: 5,
  loanAmount: 0,
  loanRate: 4.9,
  loanYears: 5,
  repayMethod: '等额本息',
  exitPrice: 0,
  exitCostRate: 0,
  depositRefundable: true,
  discountRate: 8,
};

/** 表单值：与创建 DTO 同构（名称字段为 name） */
export type ScenarioFormValues = Omit<
  CreateInvestmentScenarioDto,
  'repayMethod'
> & {
  repayMethod: RepayMethod;
};

const { projectName: defaultProjectName, ...defaultRest } = DEFAULT_INPUTS;

/** 表单默认值（对齐小程序端 DEFAULTS） */
export const FORM_DEFAULT_VALUES: ScenarioFormValues = {
  name: defaultProjectName,
  ...defaultRest,
  repayMethod: DEFAULT_INPUTS.repayMethod,
};

/** 把后端方案 DTO 转换为计算引擎输入（name → projectName） */
export function scenarioToInputs(
  scenario: InvestmentScenarioDto,
): InvestmentInputs {
  return {
    projectName: scenario.name,
    holdingYears: scenario.holdingYears,
    rentFreeMonths: scenario.rentFreeMonths,
    deposit: scenario.deposit,
    transferFee: scenario.transferFee,
    renovationCost: scenario.renovationCost,
    otherCost: scenario.otherCost,
    roomCount: scenario.roomCount,
    unitRent: scenario.unitRent,
    occupancy: scenario.occupancy,
    revenueGrowth: scenario.revenueGrowth,
    revenueGrowthStep: scenario.revenueGrowthStep,
    otherIncome: scenario.otherIncome,
    landlordRent: scenario.landlordRent,
    landlordGrowth: scenario.landlordGrowth,
    landlordGrowthStep: scenario.landlordGrowthStep,
    monthlyOpCost: scenario.monthlyOpCost,
    opCostRate: scenario.opCostRate,
    loanAmount: scenario.loanAmount,
    loanRate: scenario.loanRate,
    loanYears: scenario.loanYears,
    repayMethod: scenario.repayMethod,
    exitPrice: scenario.exitPrice,
    exitCostRate: scenario.exitCostRate,
    depositRefundable: scenario.depositRefundable,
    discountRate: scenario.discountRate,
  };
}

/** 把后端方案 DTO 转换为表单初始值 */
export function scenarioToFormValues(
  scenario: InvestmentScenarioDto,
): ScenarioFormValues {
  return {
    name: scenario.name,
    holdingYears: scenario.holdingYears,
    rentFreeMonths: scenario.rentFreeMonths,
    deposit: scenario.deposit,
    transferFee: scenario.transferFee,
    renovationCost: scenario.renovationCost,
    otherCost: scenario.otherCost,
    roomCount: scenario.roomCount,
    unitRent: scenario.unitRent,
    occupancy: scenario.occupancy,
    revenueGrowth: scenario.revenueGrowth,
    revenueGrowthStep: scenario.revenueGrowthStep,
    otherIncome: scenario.otherIncome,
    landlordRent: scenario.landlordRent,
    landlordGrowth: scenario.landlordGrowth,
    landlordGrowthStep: scenario.landlordGrowthStep,
    monthlyOpCost: scenario.monthlyOpCost,
    opCostRate: scenario.opCostRate,
    loanAmount: scenario.loanAmount,
    loanRate: scenario.loanRate,
    loanYears: scenario.loanYears,
    repayMethod: scenario.repayMethod as RepayMethod,
    exitPrice: scenario.exitPrice,
    exitCostRate: scenario.exitCostRate,
    depositRefundable: scenario.depositRefundable,
    discountRate: scenario.discountRate,
  };
}
