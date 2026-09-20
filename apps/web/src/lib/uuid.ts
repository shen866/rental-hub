/**
 * 生成幂等请求 ID（UUID v4）。
 * crypto.randomUUID 仅在安全上下文（HTTPS / localhost）可用；
 * 服务器 IP + HTTP 的内网部署会兜底到随机数实现，避免页面渲染期抛错。
 */
export function createRequestId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const nibble = Math.floor(Math.random() * 16);
    const value = char === 'x' ? nibble : (nibble & 0x3) | 0x8;
    return value.toString(16);
  });
}
