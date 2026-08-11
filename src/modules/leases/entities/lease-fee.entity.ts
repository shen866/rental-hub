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
import { Lease } from './lease.entity';

/** 租约附加费用类型 */
export enum FeeType {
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

  @Column({ type: 'enum', enum: FeeType })
  type: FeeType;

  /** 展示名称，如「管理费」 */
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
