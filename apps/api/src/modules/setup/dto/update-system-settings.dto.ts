import { IsBoolean, IsInt, Max, Min, ValidateIf } from 'class-validator';

/** 更新全局业务配置。 */
export class UpdateSystemSettingsDto {
  /** 抄表任务到期前多少天进入待办；0 表示仅到期或逾期后提醒 */
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(30)
  meterReadingReminderDays?: number;

  /** 执行负责人标记完成后是否跳过验收并直接完成工单 */
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  skipWorkOrderAcceptance?: boolean;
}
