import { IsNumber, Min } from 'class-validator';

/** 为账单录入水电读数请求 */
export class UtilityReadingDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  previousWater: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  currentWater: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  previousPower: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  currentPower: number;
}
