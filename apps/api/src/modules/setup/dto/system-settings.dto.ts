/** 抄表提醒等全局业务配置。 */
export class SystemSettingsDto {
  /** 抄表任务到期前多少天进入待办；0 表示仅到期或逾期后提醒 */
  meterReadingReminderDays: number;
}
