import { IsInt, Max, Min } from 'class-validator';

/** 更新全局业务配置。 */
export class UpdateSystemSettingsDto {
  /** 抄表任务到期前多少天进入待办；0 表示仅到期或逾期后提醒 */
  @IsInt()
  @Min(0)
  @Max(30)
  meterReadingReminderDays: number;
}
