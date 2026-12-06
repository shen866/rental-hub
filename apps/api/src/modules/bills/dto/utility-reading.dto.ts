import { IsNumber, IsOptional, Min } from 'class-validator';
import { MeterType } from '../../apartments/entities/meter-reading.entity';

/** 仅录入当前账单对应的表计读数。 */
export class UtilityReadingDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  previousReading?: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  currentReading: number;
}

/** 单项水费/电费的抄表上下文。 */
export class UtilityReadingContextDto {
  meterType: MeterType;
  currentMonth: string;
  previousMonth: string;
  previousReading: number | null;
}
