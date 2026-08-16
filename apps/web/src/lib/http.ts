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
