import { IsNumber, IsOptional, Min } from 'class-validator';

/** 为账单录入水电读数请求；上期读数省略时取数据库中该期的已有读数 */
export class UtilityReadingDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  previousWater?: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  currentWater: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  previousPower?: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  currentPower: number;
}

/** 账单抄表上下文：上期读数回显（未记录时为 null） */
export class UtilityReadingContextDto {
  /** 本期读数归属月份（YYYY-MM，出账日所在月） */
  currentMonth: string;

  /** 上期读数归属月份（YYYY-MM，前推一个付款周期） */
  previousMonth: string;

  /** 上期水表读数（数据库未记录时为 null） */
  previousWater: number | null;

  /** 上期电表读数（数据库未记录时为 null） */
  previousPower: number | null;
}
