import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class AdjustBillItemDto {
  @IsUUID() itemId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amount: number;
}

/** 金额调整必须明确原因及用户看到的版本，避免覆盖并发修改。 */
export class AdjustBillDto {
  @IsInt() @Min(0) revision: number;
  @IsString() @MinLength(1) @MaxLength(1000) reason: string;
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AdjustBillItemDto)
  items: AdjustBillItemDto[];
}
