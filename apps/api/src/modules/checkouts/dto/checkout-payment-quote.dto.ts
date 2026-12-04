export class CheckoutPaymentQuoteDto {
  /** 正数为补收，负数为退付，零表示两清。 */
  netAmount: number;
}
