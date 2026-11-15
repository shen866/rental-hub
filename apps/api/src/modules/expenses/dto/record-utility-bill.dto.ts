import { IsNumber, IsOptional, IsString, Min } from 'class-validator';

/** 补录外部水电账单请求（实报实销） */
export class RecordUtilityBillDto {
  /** 房东水费账单金额 */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  waterAmount: number;

  /** 房东电费账单金额 */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  powerAmount: number;

  /** 备注（写入水电条目） */
  @IsOptional()
  @IsString()
  note?: string;
}
