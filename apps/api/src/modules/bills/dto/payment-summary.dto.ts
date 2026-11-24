import { Matches } from 'class-validator';

export class PaymentSummaryQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period: string;
}

export class PaymentSummaryDto {
  /** 上海业务月内的净实收，含负向流水，扣除当月发生的原收款退款。 */
  amount: number;
}
