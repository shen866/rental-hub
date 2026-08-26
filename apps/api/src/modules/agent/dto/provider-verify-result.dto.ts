/** 提供商连接验证结果 */
export class ProviderVerifyResultDto {
  /** 验证是否通过 */
  ok: boolean;

  /** 结果说明（成功时为成功提示，失败时为错误原因） */
  message: string;

  /** 验证调用耗时（毫秒） */
  latencyMs?: number;
}
