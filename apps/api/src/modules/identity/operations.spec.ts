import { mkdtemp, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readOperations } from './operations';

describe('运维脱敏记录', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rh-ops-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const time = '2026-12-20T02:05:00Z';
  it('发布、备份、恢复核对分别返回，不泄露镜像仓库', async () => {
    await writeFile(join(dir, 'release'), 'success ' + time + '\n');
    await writeFile(join(dir, 'backup'), 'failure ' + time + '\n');
    await writeFile(join(dir, 'restore'), 'difference ' + time + '\n');
    expect(await readOperations('private/api:local.Abc12345', dir)).toEqual({
      version: 'local.Abc12345',
      collectedAt: expect.any(String),
      release: { result: 'success', completedAt: time },
      backup: { result: 'failure', completedAt: time },
      restore: { result: 'difference', completedAt: time },
    });
  });
  it('缺失和异常分开，不读取链接、不透传额外字段或非法日期', async () => {
    await writeFile(join(dir, 'backup'), 'success ' + time + '\nsecret');
    await symlink(join(dir, 'backup'), join(dir, 'restore'));
    const result = await readOperations('private/api:secret', dir);
    expect(result).toMatchObject({
      release: { result: 'missing' },
      backup: { result: 'unavailable' },
      restore: { result: 'unavailable' },
    });
    expect(JSON.stringify(result)).not.toContain('secret');
    await writeFile(join(dir, 'release'), 'success 2026-02-31T00:00:00Z\n');
    expect((await readOperations('', dir)).release.result).toBe('unavailable');
  });
});
