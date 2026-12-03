import { Matches } from 'class-validator';

export class PaymentSummaryQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period: string;
}

export class PaymentSummaryDto {
  /** 上海业务月的经营净实收，计入当月收款、冲正和退款中的非押金部分。 */
  amount: number;
}
