import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';

/** 投资测算方案：物业承包/转租项目的收益测算输入参数（计算在前端完成，本表只做持久化） */
@Entity('investment_scenarios')
export class InvestmentScenario {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 方案名称 */
  @Column()
  name: string;

  /** 承包年限（年，1–30） */
  @Column({ default: 5 })
  holdingYears: number;

  /** 免租期（月，0–11） */
  @Column({ default: 0 })
  rentFreeMonths: number;

  /** 租赁押金（元） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  deposit: number;

  /** 承包/转让费（元） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  transferFee: number;

  /** 装修改造成本（元） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  renovationCost: number;

  /** 其他前期费用（元） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  otherCost: number;

  /** 房间数（间） */
  @Column({ default: 0 })
  roomCount: number;

  /** 单间月租金（元/月） */
  @Column('decimal', {
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  unitRent: number;

  /** 平均出租率（%） */
  @Column('decimal', {
    precision: 5,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  occupancy: number;

  /** 租金递增率（%） */
  @Column('decimal', {
    precision: 5,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  revenueGrowth: number;

  /** 收入每 N 年递增一次（1 表示每年） */
  @Column({ default: 1 })
  revenueGrowthStep: number;

  /** 其他月收入（元） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  otherIncome: number;

  /** 年付承包租金（元/年） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  landlordRent: number;

  /** 承包租金递增率（%） */
  @Column('decimal', {
    precision: 5,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  landlordGrowth: number;

  /** 承包租金每 N 年递增一次（1 表示每年） */
  @Column({ default: 1 })
  landlordGrowthStep: number;

  /** 月运营固定成本（元/月） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  monthlyOpCost: number;

  /** 运营成本率（占收入 %） */
  @Column('decimal', {
    precision: 5,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  opCostRate: number;

  /** 贷款金额（元，0 表示无贷款） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  loanAmount: number;

  /** 贷款年利率（%） */
  @Column('decimal', {
    precision: 5,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  loanRate: number;

  /** 贷款期限（年） */
  @Column({ default: 0 })
  loanYears: number;

  /** 还款方式：等额本息 / 先息后本 */
  @Column({ default: '等额本息' })
  repayMethod: string;

  /** 期末转售/变现收入（元） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  exitPrice: number;

  /** 变现税费率（%） */
  @Column('decimal', {
    precision: 5,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  exitCostRate: number;

  /** 押金是否可退（退出时计入回收） */
  @Column({ default: true })
  depositRefundable: boolean;

  /** 折现率（%） */
  @Column('decimal', {
    precision: 5,
    scale: 2,
    transformer: decimalTransformer,
    default: 0,
  })
  discountRate: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
