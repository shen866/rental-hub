import { ApiError } from '@rental-hub/api-client';
const messages: Partial<Record<number, string>> = {
  400: '请求参数有误，请检查后重试',
  401: '登录已失效，请重新登录',
  403: '当前岗位无权执行此操作，请联系管理员',
  404: '未找到对应记录，请返回列表核对',
  409: '公寓组合或数据已变化，请重新加载',
  422: '数据校验未通过，请检查输入',
  429: '请求过于频繁，请稍后重试',
};
/**
 * 请求失败的用户文案。4xx 优先展示后端的具体业务说明，缺省时按状态码回退；
 * 网络故障、超时和服务端故障使用统一提示。Notice 与 OperationError 共用此入口。
 */
export function errorPresentation(error: unknown) {
  if (error instanceof ApiError) {
    const { status } = error;
    if (status >= 500) return '服务暂时不可用，请稍后重试';
    if (status === 0) return '加载失败，请检查网络';
    if (
      messages[status] &&
      (!error.message ||
        /^(Forbidden|Unauthorized|Not Found|Bad Request|请求失败，请稍后重试)$/i.test(
          error.message,
        ))
    )
      return messages[status];
    return error.message || messages[status] || '请求失败，请稍后重试';
  }
  if (
    error instanceof TypeError &&
    /failed to fetch|networkerror|load failed|network request failed/i.test(
      error.message,
    )
  )
    return '加载失败，请检查网络';
  if (error instanceof Error && error.name === 'TimeoutError')
    return '请求超时，请重新加载';
  return '加载失败，请稍后重试';
}
