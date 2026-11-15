import {
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  Matches,
} from 'class-validator';

/** 退租时逐项确认的合同外费用。 */
export class CheckoutExtraFeeDto {
  @IsString()
  @Matches(/\S/, { message: '费用名称不能为空白' })
  @MinLength(1)
  @MaxLength(50)
  name: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
