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
import { Bill } from './bill.entity';

/** 账单条目类别 */
export enum BillCategory {
  RENT = 'RENT',
  UTILITY = 'UTILITY',
  FEE = 'FEE',
  DEPOSIT = 'DEPOSIT',
  OTHER = 'OTHER',
}

/** 账单条目：账单内的一项费用明细 */
@Entity('bill_items')
export class BillItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  billId: string;

  @Column({ type: 'enum', enum: BillCategory })
  category: BillCategory;

  /** 展示名称，如「租金」「水费」 */
  @Column()
  name: string;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  amount: number;

  /** 费用所属周期 */
  @Column({ type: 'date' })
  periodStart: Date;

  @Column({ type: 'date' })
  periodEnd: Date;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Bill, (bill) => bill.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'billId' })
  bill: Bill;

  @CreateDateColumn()
  createdAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
