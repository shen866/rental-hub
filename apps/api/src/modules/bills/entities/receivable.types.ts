import type { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import type { MeterType } from '../../apartments/entities/meter.entity';
import type { BillAdjustmentType } from './bill.entity';

export enum AmountConfirmation {
  CONFIRMED = 'CONFIRMED',
  MISSING_READING = 'MISSING_READING',
  INVALID_READING = 'INVALID_READING',
}

/** 账单类别。 */
export enum BillCategory {
  RENT = 'RENT',
  UTILITY = 'UTILITY',
  FEE = 'FEE',
  REPAIR = 'REPAIR',
  DEPOSIT = 'DEPOSIT',
  OTHER = 'OTHER',
}

/** 自动出账使用的费用展示名称。 */
export const UTILITY_ITEM_NAMES = {
  WATER: '水费',
  POWER: '电费',
} as const;

/** 押金费用展示名称。 */
export const DEPOSIT_ITEM_NAMES = {
  ROOM: '房间押金',
  KEY: '钥匙押金',
} as const;

/** 创建账单时的计算输入，不单独持久化。 */
export type ReceivableDraft = {
  category: BillCategory;
  name: string;
  depositType?: DepositType;
  meterType?: MeterType;
  amount: number | null;
  confirmation?: AmountConfirmation;
  confirmationReason?: string | null;
  correctionId?: string;
  addedFeeName?: string;
  adjustmentCheckoutId?: string | null;
  adjustsBillId?: string | null;
  adjustmentType?: BillAdjustmentType | null;
  periodStart: Date;
  periodEnd: Date;
  note?: string | null;
};
