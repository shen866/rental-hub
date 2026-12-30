import { CheckoutBalanceDto } from './checkout-payment-quote.dto';
import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class TransferUtilityContextQueryDto {
  @IsDateString({ strict: true })
  terminateDate: string;
}

export class FinalMeterContextDto {
  /** 当前租约最近的表盘读数，无历史记录时取表计初值。 */
  @ApiProperty({ type: Number, nullable: true })
  previousValue: number | null;

  @ApiProperty({ type: String, nullable: true })
  previousMonth: string | null;

  /** 尾期计费用量等于终读数减去此值，已考虑出账月份和换表衔接量。 */
  @ApiProperty({ type: Number, nullable: true })
  billingStartValue: number | null;

  unitPrice: number;
}

export class TransferUtilityContextDto {
  water: FinalMeterContextDto;
  power: FinalMeterContextDto;
}

export class CheckoutMeterBalanceDto extends CheckoutBalanceDto {
  water: FinalMeterContextDto;
  power: FinalMeterContextDto;
}

export class TransferHandoverDto extends CheckoutMeterBalanceDto {
  handoverDate: string;
}
