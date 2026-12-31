import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import type { OperationsDto, TaskResultDto } from './dto/operations.dto';

type Task = 'release' | 'backup' | 'restore';

/** 只读取专用目录中的固定记录。拒绝软链接、异常长度和未约定字段，不转发宿主机文本。 */
async function taskResult(
  directory: string,
  task: Task,
): Promise<TaskResultDto> {
  try {
    const file = await open(
      join(directory, task),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > 64) return { result: 'unavailable' };
      const fields =
        /^(success|failure|difference) (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\n$/.exec(
          await file.readFile('utf8'),
        );
      if (!fields) return { result: 'unavailable' };
      const [, result, completedAt] = fields;
      if (
        result !== 'success' &&
        result !== 'failure' &&
        !(result === 'difference' && task === 'restore')
      )
        return { result: 'unavailable' };
      if (
        new Date(completedAt).toISOString() !==
        completedAt.replace('Z', '.000Z')
      )
        return { result: 'unavailable' };
      return { result, completedAt };
    } finally {
      await file.close();
    }
  } catch (error: unknown) {
    return {
      result:
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ENOENT'
          ? 'missing'
          : 'unavailable',
    };
  }
}

export async function readOperations(
  image: string,
  directory = '/run/rental-hub-ops',
): Promise<OperationsDto> {
  const [release, backup, restore] = await Promise.all([
    taskResult(directory, 'release'),
    taskResult(directory, 'backup'),
    taskResult(directory, 'restore'),
  ]);
  // 仅返回本地发布号、提交号或语义版本，隐藏私有仓库地址。
  const version =
    /:((?:local\.[A-Za-z0-9]{8}|[a-f0-9]{7,40}|v?\d+\.\d+\.\d+))$/.exec(
      image,
    )?.[1];
  return {
    version,
    collectedAt: new Date().toISOString(),
    release,
    backup,
    restore,
  };
}
