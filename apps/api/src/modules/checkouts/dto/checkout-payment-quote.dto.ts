import { ApiProperty } from '@nestjs/swagger';

export class CheckoutQuoteItemDto {
  name: string;
  amount: number;
}

export class CheckoutPaymentQuoteDto {
  items: CheckoutQuoteItemDto[];

  /** 本次纳入结算的原账单待收余额，已计入明细和净额。 */
  mergedAmount: number;
  /** 可退押金中用于抵扣本次费用的金额，已在净额内。 */
  depositOffsetAmount: number;

  /** 正数为补收，负数为退付，零表示两清。 */
  netAmount: number;
}

export class CheckoutBalanceDto {
  /** 已出账且需要结清的余额，试算会补齐到退房日的费用。 */
  unpaidAmount: number;
  roomDepositBalance: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: '历史记录可能缺少钥匙数量',
  })
  keyHolding: number | null;
  keyDepositBalance: number;
}
