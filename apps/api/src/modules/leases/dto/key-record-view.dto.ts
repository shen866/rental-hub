import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/** 钥匙发放和退还的操作记录。 */
export class KeyRecordViewDto {
  id: string;
  action: string;
  /** 发放时对应的押金项目；没有资金项目的操作为空。 */
  depositId: string | null;
  quantity: number;
  amount: number;
  method: PaymentMethod | null;
  note: string | null;
  reversed: boolean;
  createdAt: Date;
}
