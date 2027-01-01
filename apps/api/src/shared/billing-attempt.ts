import {
  BadRequestException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { diagnostic, isConnectionTimeout } from '../common/utils/diagnostic';
import { DataSource, IsNull } from 'typeorm';
import { BillingAttempt } from './database/billing-attempt.entity';
import { dateKeyOf } from '../common/utils/date.util';

const unfinished = '任务未完成，可安全重试';
const invalidData = '出账数据校验失败，请核对合同和费用设置后重试';
const unavailable = '出账服务暂时不可用，请稍后重试';
const retry = '系统处理出账时发生异常，请重试，若仍失败请联系管理员';

/** 旧失败记录可能包含诊断堆栈，只向操作员返回已知提示。 */
export function billingFailureHint(error: string | null) {
  if (
    error === 'DB_CONNECTION_TIMEOUT' ||
    error === '数据库连接超时，请稍后重试'
  )
    return unavailable;
  return error && [unfinished, invalidData, unavailable].includes(error)
    ? error
    : retry;
}

/** 各目标独立处理；持久化失败也不可用时抛出，避免虚报批量成功。 */
export async function runBillingTarget(
  dataSource: DataSource,
  side: string,
  targetId: string,
  today: Date,
  generate: () => Promise<Array<{ id: string }>>,
  failedIds?: string[],
) {
  const repo = dataSource.getRepository(BillingAttempt);
  const attempt = await repo.save({
    side,
    targetId,
    throughDate: dateKeyOf(today),
    generatedIds: [],
    error: unfinished,
    resolvedAt: null,
  });
  try {
    const results = await generate();
    await repo.update(attempt.id, {
      generatedIds: results.map((item) => item.id),
      error: null,
      resolvedAt: new Date(),
    });
    await repo
      .createQueryBuilder()
      .update()
      .set({ resolvedAt: new Date() })
      .where(
        'side = :side AND "targetId" = :targetId AND "resolvedAt" IS NULL AND "throughDate" <= :day',
        { side, targetId, day: dateKeyOf(today) },
      )
      .execute();
    return results;
  } catch (error) {
    const reason = diagnostic(error);
    Logger.error(
      `出账失败 side=${side} targetId=${targetId} attemptId=${attempt.id} reason=${reason}`,
      'BillingAttempt',
    );
    await repo.update(attempt.id, {
      error: isConnectionTimeout(error)
        ? 'DB_CONNECTION_TIMEOUT'
        : error instanceof BadRequestException
          ? invalidData
          : retry,
    });
    if (!failedIds)
      throw new ServiceUnavailableException('出账重试失败，请检查失败记录');
    failedIds.push(targetId);
    return [];
  }
}

export const pendingBillingAttempts = async (
  dataSource: DataSource,
  side: string,
) => {
  const attempts = await dataSource.getRepository(BillingAttempt).find({
    where: { side, resolvedAt: IsNull() },
    order: { createdAt: 'DESC' },
    take: 100,
  });
  return attempts.map((attempt) => ({
    ...attempt,
    error: billingFailureHint(attempt.error),
  }));
};
