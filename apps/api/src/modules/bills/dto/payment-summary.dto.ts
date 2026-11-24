import { Matches } from 'class-validator';

export class PaymentSummaryQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period: string;
}

export class PaymentSummaryDto {
  /** 上海业务月内收款流水的有符号金额合计。 */
  amount: number;
}
