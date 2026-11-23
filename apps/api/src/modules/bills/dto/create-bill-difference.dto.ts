import {
  IsEnum,
  IsInt,
  IsNumber,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { BillAdjustmentType } from '../entities/bill.entity';

/** 金额为本次差额的绝对值，类型决定收退方向；请求键防止重试重复开单。 */
export class CreateBillDifferenceDto {
  @IsUUID() requestId: string;
  @IsInt() @Min(0) revision: number;
  @IsEnum(BillAdjustmentType) type: BillAdjustmentType;
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999.99)
  amount: number;
  @IsString() @MinLength(1) @MaxLength(1000) reason: string;
}
