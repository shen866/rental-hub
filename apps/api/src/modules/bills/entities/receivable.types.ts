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

/**
 * 水电条目的标准名称。
 * 引擎按「category === UTILITY && name === 常量」查找水电条目（bills/expenses/checkouts/ledger
 * 多处使用），名称即查找键：修改文案会直接改变匹配逻辑，必须只通过本常量引用。
 */
export const UTILITY_ITEM_NAMES = {
  WATER: '水费',
  POWER: '电费',
} as const;

/** 押金费用标准名称，用于关联押金台账。 */
export const DEPOSIT_ITEM_NAMES = {
  ROOM: '房间押金',
  KEY: '钥匙押金',
} as const;

/** 创建账单时的计算输入，不单独持久化。 */
export type ReceivableDraft = {
  category: BillCategory;
  name: string;
  amount: number;
  confirmation?: AmountConfirmation;
  confirmationReason?: string | null;
  adjustmentCheckoutId?: string | null;
  adjustsBillId?: string | null;
  adjustmentType?: BillAdjustmentType | null;
  periodStart: Date;
  periodEnd: Date;
  note?: string | null;
};
