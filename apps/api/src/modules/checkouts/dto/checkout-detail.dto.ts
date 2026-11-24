import { ApiProperty } from '@nestjs/swagger';
import { Bill } from '../../bills/entities/bill.entity';
import { Checkout } from '../entities/checkout.entity';
import { Settlement } from '../entities/settlement.entity';

export class CheckoutDetailDto extends Checkout {
  @ApiProperty({ type: () => Settlement, nullable: true })
  settlement: Settlement | null;

  @ApiProperty({ type: () => [Bill] })
  settlementBills: Bill[];
}
