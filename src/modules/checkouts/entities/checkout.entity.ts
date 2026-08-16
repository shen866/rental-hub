import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';

/** 验收单状态 */
export enum CheckoutStatus {
  PENDING = 'PENDING',
  INSPECTED = 'INSPECTED',
  SETTLED = 'SETTLED',
}

/** 退租/退房验收单（双侧共用）：leaseId 与 masterLeaseId 二选一 */
@Entity('checkouts')
@Index(['organizationId', 'status'])
export class Checkout {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  /** 租客侧退租 */
  @Column({ type: 'varchar', nullable: true })
  leaseId?: string | null;

  /** 房东侧退房 */
  @Column({ type: 'varchar', nullable: true })
  masterLeaseId?: string | null;

  @Column({
    type: 'enum',
    enum: CheckoutStatus,
    default: CheckoutStatus.PENDING,
  })
  status: CheckoutStatus;

  /** 验收说明 */
  @Column({ type: 'text', nullable: true })
  inspectionNote?: string | null;

  /** 损坏扣款（验收录入的输入事实） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  damageDeduction: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
