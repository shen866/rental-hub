import { IsISO8601, IsNumber, Max, Min } from 'class-validator';

export class ApartmentExitDto {
  @IsISO8601({ strict: true })
  exitedAt: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  income: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  expense: number;
}
