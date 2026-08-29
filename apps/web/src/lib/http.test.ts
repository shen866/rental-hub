import { ApiError } from '@rental-hub/api-client';
import type { MessageInstance } from 'antd/es/message/interface';
import { getErrorMessage, notifyError, setMessageInstance } from './http';

describe('getErrorMessage', () => {
  it('ApiError 返回其后端消息', () => {
    const error = new ApiError(400, '租约不存在', {});
    expect(getErrorMessage(error)).toBe('租约不存在');
  });

  it('普通 Error 返回其 message', () => {
    expect(getErrorMessage(new Error('网络异常'))).toBe('网络异常');
  });

  it('非 Error 值返回兜底文案', () => {
    expect(getErrorMessage('随便一个字符串')).toBe('操作失败，请稍后重试');
    expect(getErrorMessage(undefined)).toBe('操作失败，请稍后重试');
  });
});

describe('notifyError', () => {
  let message: { error: ReturnType<typeof vi.fn> };
  let instance: MessageInstance;

  beforeEach(() => {
    message = { error: vi.fn() };
    instance = message as unknown as MessageInstance;
    setMessageInstance(instance);
  });

  afterEach(() => {
    setMessageInstance(null);
  });

  it('401 的 ApiError 不弹提示（跳转登录页前避免闪现弹窗）', () => {
    notifyError(new ApiError(401, 'Unauthorized', {}));
    expect(message.error).not.toHaveBeenCalled();
  });

  it('非 401 的 ApiError 弹出错误消息', () => {
    notifyError(new ApiError(500, '服务器错误', {}));
    expect(message.error).toHaveBeenCalledWith('服务器错误');
  });

  it('普通 Error 弹出错误消息', () => {
    notifyError(new Error('超时'));
    expect(message.error).toHaveBeenCalledWith('超时');
  });

  it('未注入 message 实例时静默跳过', () => {
    setMessageInstance(null);
    expect(() => notifyError(new Error('x'))).not.toThrow();
  });
});
