import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { diagnostic } from '../common/utils/diagnostic';
import { DataSource, IsNull } from 'typeorm';
import { BillingAttempt } from './database/billing-attempt.entity';
import { dateKeyOf } from '../common/utils/date.util';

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
    error: '任务未完成，可安全重试',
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
    await repo.update(attempt.id, { error: reason });
    if (!failedIds)
      throw new ServiceUnavailableException('出账重试失败，请检查失败记录');
    failedIds.push(targetId);
    return [];
  }
}

export const pendingBillingAttempts = (dataSource: DataSource, side: string) =>
  dataSource.getRepository(BillingAttempt).find({
    where: { side, resolvedAt: IsNull() },
    order: { createdAt: 'DESC' },
    take: 100,
  });
