/** 系统初始化状态 */
export class SetupStatusDto {
  /** 是否已完成首次初始化 */
  initialized: boolean;

  /** 是否启用短信注册与改密 */
  smsEnabled: boolean;

  /** 是否需要先完成初始化才能使用系统 */
  setupRequired: boolean;

  /** 初始化是否需要提交 SETUP_TOKEN 令牌 */
  setupTokenRequired: boolean;
}
