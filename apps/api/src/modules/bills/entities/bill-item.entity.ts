import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Bill } from './bill.entity';

export enum AmountConfirmation {
  CONFIRMED = 'CONFIRMED',
  MISSING_READING = 'MISSING_READING',
  INVALID_READING = 'INVALID_READING',
}

/** 账单条目类别 */
export enum BillCategory {
  RENT = 'RENT',
  UTILITY = 'UTILITY',
  FEE = 'FEE',
  REPAIR = 'REPAIR',
  DEPOSIT = 'DEPOSIT',
  OTHER = 'OTHER',
}

/**
 * 水电条目的标准名称。
 * 引擎按「category === UTILITY && name === 常量」查找水电条目（bills/expenses/checkouts/ledger
 * 多处使用），名称即查找键：修改文案会直接改变匹配逻辑，必须只通过本常量引用。
 */
export const UTILITY_ITEM_NAMES = {
  WATER: '水费',
  POWER: '电费',
} as const;

/**
 * 押金条目的标准名称（首期账单合并口径）。引擎与退租清算按
 * 「category === DEPOSIT && name === 常量」定位押金条目，名称即查找键。
 */
export const DEPOSIT_ITEM_NAMES = {
  ROOM: '房间押金',
  KEY: '钥匙押金',
} as const;

/** 账单条目：账单内的一项费用明细 */
@Entity('bill_items')
// 退租结算调整条目幂等防重（与迁移 1788660000000 的索引定义保持一致，名称须完全相同）
@Index(
  'UQ_checkout_rent_adjustment',
  ['adjustmentCheckoutId', 'adjustsItemId'],
  {
    unique: true,
    where: '"adjustmentCheckoutId" IS NOT NULL AND "deletedAt" IS NULL',
  },
)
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

  @Column({
    type: 'enum',
    enum: AmountConfirmation,
    default: AmountConfirmation.CONFIRMED,
  })
  confirmation: AmountConfirmation;

  @Column({ type: 'varchar', nullable: true })
  confirmationReason?: string | null;

  /** 退租结算账单内租金调整条目关联的验收单（幂等防重）；撤销随整张结算账单作废 */
  @Column({ type: 'uuid', nullable: true })
  adjustmentCheckoutId?: string | null;

  /** 被调整的原始租金明细 */
  @Column({ type: 'uuid', nullable: true })
  adjustsItemId?: string | null;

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
