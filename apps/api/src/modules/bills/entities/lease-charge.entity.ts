import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';

/** 合同外周期服务；月费按租赁月计收，独立于合同条款。 */
@Entity('lease_charges')
@Index(['leaseId'])
export class LeaseCharge {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') leaseId: string;
  @Column() name: string;
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  monthlyAmount: number;
  @Column('date') startDate: string;
  @Column('date', { nullable: true }) stopDate: string | null;
  /** 旧合同或迁入账单已覆盖的最后一天，停用与重开均沿用此边界。 */
  @Column('date', { nullable: true }) prepaidThrough: string | null;
  @Column('int') nextMonth: number;
  @Column('varchar', { nullable: true }) note: string | null;
  @CreateDateColumn() createdAt: Date;
}
