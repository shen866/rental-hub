import { Transform } from 'class-transformer';
import { IsIn, IsNumber, Matches, Max, Min } from 'class-validator';

export class UtilityStatementDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month: string;
  @IsIn(['WATER', 'POWER']) kind: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() ? Number(value) : value,
  )
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99999999999.999)
  usage: number;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() ? Number(value) : value,
  )
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  amount: number;
}
