import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsNumber,
  Min,
  Max,
  ValidateIf,
  Matches,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class FeeTypeNameDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999.99)
  defaultPrice?: number | null;
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(12)
  @Matches(/^\S+$/)
  unit?: string;
  @ValidateIf((_, v) => v !== undefined) @IsIn(['ONCE', 'MONTHLY']) cycle?:
    'ONCE' | 'MONTHLY';
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() enabled?: boolean;
}
export class FeeOptionDto {
  id: string;
  name: string;
  defaultPrice: number | null;
  unit: string;
  cycle: 'ONCE' | 'MONTHLY';
  enabled: boolean;
}
