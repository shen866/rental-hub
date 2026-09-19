import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { FeeType } from './fee-type.entity';
import { Lease } from './lease.entity';

/** 租约附加费用分类（遗留字段，用于账单归类与历史导入导出列） */
export enum LeaseFeeCategory {
  MANAGEMENT = 'MANAGEMENT',
  SANITATION = 'SANITATION',
  ELEVATOR = 'ELEVATOR',
  PROPERTY = 'PROPERTY',
  NETWORK = 'NETWORK',
  OTHER = 'OTHER',
}

/** 租约附加费用：随租金按同一周期预付（管理费、卫生费等） */
@Entity('lease_fees')
export class LeaseFee {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  leaseId: string;

  /**
   * 附加费类型字典 id。
   * 用户自定义类型用其字典快照，历史导入数据可能为空。
   */
  @Column({ nullable: true })
  feeTypeId?: string | null;

  @ManyToOne(() => FeeType, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'feeTypeId' })
  feeType?: FeeType | null;

  /** 遗留分类：新签约的字典类型为空（账单归入附加费），历史数据保留原值 */
  @Column({ type: 'enum', enum: LeaseFeeCategory, nullable: true })
  type: LeaseFeeCategory | null;

  /** 展示名称快照，如「管理费」（类型改名后历史租约仍显示原名称） */
  @Column()
  name: string;

  /** 每期金额 */
  @Column('decimal', {
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  @ManyToOne(() => Lease, (lease) => lease.fees, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'leaseId' })
  lease: Lease;

  @CreateDateColumn()
  createdAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
