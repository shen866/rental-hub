import { ApiError } from '@rental-hub/api-client';
import { errorMessage } from './format';

describe('接口异常文案', () => {
  it('优先展示后端业务错误', () => {
    expect(errorMessage(new ApiError(400, '房号已存在', {}))).toBe(
      '房号已存在',
    );
  });

  it('为网络和服务端异常提供可操作的提示', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toBe(
      '网络连接失败，请检查网络后重试',
    );
    expect(errorMessage(new ApiError(503, 'Service Unavailable', {}))).toBe(
      '服务暂时不可用，请稍后重试',
    );
    expect(errorMessage(new ApiError(403, 'Forbidden', {}))).toBe(
      '没有执行此操作的权限，请联系管理员',
    );
  });
});
