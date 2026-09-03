import { ExecutionContext, ServiceUnavailableException } from '@nestjs/common';
import { SystemReadyGuard } from './system-ready.guard';

const buildContext = (path: string): ExecutionContext =>
  ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ path }) }),
  }) as unknown as ExecutionContext;

describe('SystemReadyGuard', () => {
  const buildGuard = (initialized: boolean) =>
    new SystemReadyGuard({
      isInitialized: jest.fn().mockResolvedValue(initialized),
    } as never);

  it('系统已初始化时放行业务请求', async () => {
    await expect(
      buildGuard(true).canActivate(buildContext('/api/v1/staff/apartments')),
    ).resolves.toBe(true);
  });

  it('放行 setup 初始化接口', async () => {
    await expect(
      buildGuard(false).canActivate(buildContext('/api/v1/setup/status')),
    ).resolves.toBe(true);
  });

  it('放行健康检查存活探针', async () => {
    await expect(
      buildGuard(false).canActivate(buildContext('/api/health')),
    ).resolves.toBe(true);
  });

  it('放行健康检查就绪探针（首次部署系统未初始化时不阻断探活）', async () => {
    await expect(
      buildGuard(false).canActivate(buildContext('/api/health/ready')),
    ).resolves.toBe(true);
  });

  it('系统未初始化时拦截业务请求', async () => {
    await expect(
      buildGuard(false).canActivate(buildContext('/api/v1/staff/apartments')),
    ).rejects.toThrow(ServiceUnavailableException);
  });
});
