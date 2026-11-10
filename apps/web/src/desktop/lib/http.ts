import { ApiError } from '@rental-hub/api-client';
import { App } from 'antd';

/** 从 mutation/query 错误中提取可展示的消息 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return '操作失败，请稍后重试';
}

/** mutation onError 统一处理：message.error(getErrorMessage(err)) */
export function useErrorMessage() {
  const { message } = App.useApp();
  return (error: unknown) => {
    message.error(getErrorMessage(error));
  };
}

type MessageInstance = ReturnType<typeof App.useApp>['message'];

// antd message 实例由 App.tsx 中的 GlobalMessageBridge 在 AntdApp 上下文内注入，
// 供 QueryClient（在 React 树外创建）的全局错误处理使用。
let messageInstance: MessageInstance | null = null;

export function setMessageInstance(instance: MessageInstance): void {
  messageInstance = instance;
}

/** 全局错误提示：用于 QueryCache 的 onError。
 *  401 已由 custom-instance 跳转登录页处理，此处跳过避免登录页前闪现弹窗。 */
export function notifyError(error: unknown): void {
  if (error instanceof ApiError && error.status === 401) {
    return;
  }
  messageInstance?.error(getErrorMessage(error));
}
