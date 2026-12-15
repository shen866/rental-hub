/** 系统初始化状态 */
export class SetupStatusDto {
  apartmentMode?: boolean;
  /** 是否已完成首次初始化 */
  initialized: boolean;

  /** 是否需要先完成初始化才能使用系统 */
  setupRequired: boolean;

  /** 初始化是否需要提交 SETUP_TOKEN 令牌 */
  setupTokenRequired: boolean;

  /** 组织名称（初始化向导设置，未初始化时为空字符串） */
  organizationName: string;
}
