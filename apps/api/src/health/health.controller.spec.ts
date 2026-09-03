import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';

const buildController = (query: jest.Mock) =>
  new HealthController({ query } as never);

describe('HealthController', () => {
  const originalVersion = process.env.APP_VERSION;
  const originalCommit = process.env.GIT_SHA;

  afterEach(() => {
    process.env.APP_VERSION = originalVersion;
    process.env.GIT_SHA = originalCommit;
  });

  it('存活探针返回 ok 且不访问数据库', () => {
    const query = jest.fn();
    const result = buildController(query).liveness();

    expect(result.status).toBe('ok');
    expect(query).not.toHaveBeenCalled();
    expect(result.uptime).toBeGreaterThanOrEqual(0);
  });

  it('存活探针回显构建版本与 commit', () => {
    process.env.APP_VERSION = '1.2.3';
    process.env.GIT_SHA = 'abc1234';

    const result = buildController(jest.fn()).liveness();

    expect(result.version).toBe('1.2.3');
    expect(result.commit).toBe('abc1234');
  });

  it('数据库可达时就绪探针返回 ok', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);

    await expect(buildController(query).readiness()).resolves.toMatchObject({
      status: 'ok',
    });
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('数据库不可用时就绪探针抛 503', async () => {
    const query = jest.fn().mockRejectedValue(new Error('connection refused'));

    await expect(buildController(query).readiness()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
