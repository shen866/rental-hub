export class CheckoutQuoteItemDto {
  name: string;
  amount: number;
}

export class CheckoutPaymentQuoteDto {
  items: CheckoutQuoteItemDto[];

  /** 正数为补收，负数为退付，零表示两清。 */
  netAmount: number;
}
