import { DataSource, IsNull } from 'typeorm';
import { BillingAttempt } from '../../shared/database/billing-attempt.entity';
import { dateKeyOf } from './date.util';

/** 各目标独立处理；持久化失败也不可用时抛出，避免虚报批量成功。 */
export async function runBillingTarget(
  dataSource: DataSource,
  side: string,
  targetId: string,
  today: Date,
  generate: () => Promise<Array<{ id: string }>>,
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
    await repo.update(attempt.id, {
      error: error instanceof Error ? error.message : '出账失败，请重试',
    });
    return [];
  }
}

export const pendingBillingAttempts = (dataSource: DataSource, side: string) =>
  dataSource.getRepository(BillingAttempt).find({
    where: { side, resolvedAt: IsNull() },
    order: { createdAt: 'DESC' },
    take: 100,
  });
