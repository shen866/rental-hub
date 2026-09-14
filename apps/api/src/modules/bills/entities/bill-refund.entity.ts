import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';

/** 更正多收的关联退款义务；实际现金另记 Payment。 */
@Entity('bill_refunds')
@Index('UQ_bill_refunds_bill', ['billId'], { unique: true })
export class BillRefund {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') billId: string;
  @Column({ type: 'uuid', nullable: true }) auditId: string | null;
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  remainingAmount: number;
  @CreateDateColumn() createdAt: Date;
}
