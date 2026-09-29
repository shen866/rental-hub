import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** 创建投资测算方案请求（计算参数与默认值对齐小程序端计算器） */
export class CreateInvestmentScenarioDto {
  /** 方案名称 */
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;

  /** 承包年限（年） */
  @IsInt()
  @Min(1)
  @Max(30)
  holdingYears: number;

  /** 免租期（月） */
  @IsInt()
  @Min(0)
  @Max(11)
  rentFreeMonths: number;

  /** 租赁押金（元） */
  @IsNumber()
  @Min(0)
  deposit: number;

  /** 承包/转让费（元） */
  @IsNumber()
  @Min(0)
  transferFee: number;

  /** 装修改造成本（元） */
  @IsNumber()
  @Min(0)
  renovationCost: number;

  /** 其他前期费用（元） */
  @IsNumber()
  @Min(0)
  otherCost: number;

  /** 房间数（间） */
  @IsInt()
  @Min(0)
  roomCount: number;

  /** 单间月租金（元/月） */
  @IsNumber()
  @Min(0)
  unitRent: number;

  /** 平均出租率（%） */
  @IsNumber()
  @Min(0)
  @Max(100)
  occupancy: number;

  /** 租金递增率（%） */
  @IsNumber()
  @Min(0)
  revenueGrowth: number;

  /** 收入每 N 年递增一次（1 表示每年） */
  @IsInt()
  @Min(1)
  @Max(10)
  revenueGrowthStep: number;

  /** 其他月收入（元） */
  @IsNumber()
  @Min(0)
  otherIncome: number;

  /** 年付承包租金（元/年） */
  @IsNumber()
  @Min(0)
  landlordRent: number;

  /** 承包租金递增率（%） */
  @IsNumber()
  @Min(0)
  landlordGrowth: number;

  /** 承包租金每 N 年递增一次（1 表示每年） */
  @IsInt()
  @Min(1)
  @Max(10)
  landlordGrowthStep: number;

  /** 月运营固定成本（元/月） */
  @IsNumber()
  @Min(0)
  monthlyOpCost: number;

  /** 运营成本率（占收入 %） */
  @IsNumber()
  @Min(0)
  opCostRate: number;

  /** 贷款金额（元，0 表示无贷款） */
  @IsNumber()
  @Min(0)
  loanAmount: number;

  /** 贷款年利率（%） */
  @IsNumber()
  @Min(0)
  loanRate: number;

  /** 贷款期限（年） */
  @IsInt()
  @Min(0)
  loanYears: number;

  /** 还款方式 */
  @IsIn(['等额本息', '先息后本'])
  repayMethod: string;

  /** 期末转售/变现收入（元） */
  @IsNumber()
  @Min(0)
  exitPrice: number;

  /** 变现税费率（%） */
  @IsNumber()
  @Min(0)
  exitCostRate: number;

  /** 押金是否可退 */
  @IsBoolean()
  depositRefundable: boolean;

  /** 折现率（%） */
  @IsNumber()
  @Min(0)
  discountRate: number;
}
