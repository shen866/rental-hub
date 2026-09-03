import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';

const buildController = (query: jest.Mock) =>
  new HealthController({ query } as never);

describe('HealthController', () => {
  it('存活探针返回 ok 且不访问数据库', () => {
    const query = jest.fn();
    const result = buildController(query).liveness();

    expect(result.status).toBe('ok');
    expect(query).not.toHaveBeenCalled();
    expect(result.uptime).toBeGreaterThanOrEqual(0);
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
