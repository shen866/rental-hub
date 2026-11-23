import {
  IsInt,
  IsNumber,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** 调整单项应收金额，版本和原因防止覆盖并发修改。 */
export class AdjustBillDto {
  @IsInt() @Min(0) revision: number;
  @IsString() @MinLength(1) @MaxLength(1000) reason: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amount: number;
}
