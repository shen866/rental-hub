import { ApiProperty } from '@nestjs/swagger';
import { Bill } from '../../bills/entities/bill.entity';
import { Checkout } from '../../inspections/entities/checkout.entity';
import { Settlement } from '../entities/settlement.entity';

export class CheckoutDetailDto extends Checkout {
  /** 本次结算对应原租约换出，作废的旧退房单不随之后的换房改变。 */
  isTransferOut: boolean;

  @ApiProperty({ type: () => Settlement, nullable: true })
  settlement: Settlement | null;

  @ApiProperty({ type: () => [Bill] })
  settlementBills: Bill[];
}
