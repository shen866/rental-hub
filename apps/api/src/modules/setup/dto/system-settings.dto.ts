/** 抄表提醒与工单流程等全局业务配置。 */
export class SystemSettingsDto {
  /** 抄表任务到期前多少天进入待办；0 表示仅到期或逾期后提醒 */
  meterReadingReminderDays: number;

  /** 执行负责人标记完成后是否跳过验收并直接完成工单 */
  skipWorkOrderAcceptance: boolean;
}
