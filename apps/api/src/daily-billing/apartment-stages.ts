import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { Logger } from '@nestjs/common';
import { businessContext } from '../shared/database/business-context';
import { diagnostic } from '../common/utils/diagnostic';

/** 每个阶段独立领取。中断后租约到期可接管，旧执行者不能覆盖新结果。 */
export async function runApartmentStage(
  db: DataSource,
  day: string,
  stage: string,
  execute: (failed?: ReadonlySet<string>) => Promise<string[] | void>,
) {
  const context = businessContext.getStore();
  if (!context) throw new Error('未绑定任务公寓');
  const { apartmentId } = context;
  const claim = randomUUID();
  const args = [apartmentId, day, stage, claim];
  const [row] = await db.query<{ failedIds: string[] | null }[]>(
    `INSERT INTO apartment_jobs ("apartmentId",day,stage,"claimId","claimedUntil",attempts) VALUES ($1,$2,$3,$4,now()+interval '15 minutes',1)
 ON CONFLICT ("apartmentId",day,stage) DO UPDATE SET "claimId"=$4,"claimedUntil"=excluded."claimedUntil",attempts=apartment_jobs.attempts+1
 WHERE apartment_jobs."finishedAt" IS NULL AND (apartment_jobs."claimedUntil" IS NULL OR apartment_jobs."claimedUntil"<now())
 RETURNING "failedIds"`,
    args,
  );
  if (!row)
    return (
      (
        await db.query<unknown[]>(
          'SELECT 1 FROM apartment_jobs WHERE "apartmentId"=$1 AND day=$2 AND stage=$3 AND "finishedAt" IS NOT NULL',
          args.slice(0, 3),
        )
      ).length > 0
    );
  let failed = row.failedIds;
  let done = false;
  try {
    const result = await businessContext.run(
      {
        ...context,
        authorizeAndBind: async (manager) => {
          await context.authorizeAndBind(manager);
          const active = await manager.query<unknown[]>(
            'SELECT 1 FROM apartment_jobs WHERE "apartmentId"=$1 AND day=$2 AND stage=$3 AND "claimId"=$4 AND "claimedUntil">now() FOR SHARE',
            args,
          );
          if (!active.length) throw new Error('任务领取已过期');
        },
      },
      () => execute(failed?.length ? new Set(failed) : undefined),
    );
    failed = result ?? null;
    done = !failed?.length;
  } catch (error) {
    Logger.error(
      `${apartmentId} ${day} ${stage} ${diagnostic(error)}`,
      'ApartmentBilling',
    );
  }
  const rows = await db.query<unknown[]>(
    `WITH finished AS (UPDATE apartment_jobs SET "claimId"=NULL,"claimedUntil"=NULL,"finishedAt"=CASE WHEN $5 THEN now() END,"failedIds"=$6
 WHERE "apartmentId"=$1 AND day=$2 AND stage=$3 AND "claimId"=$4 RETURNING "apartmentId")
 INSERT INTO operation_audits(scope,"apartmentId",action,outcome,details) SELECT 'system',"apartmentId",'billing.stage',CASE WHEN $5 THEN 'SUCCESS' ELSE 'FAILURE' END,jsonb_build_object('day',$2::date,'stage',$3::text,'failedIds',$6::uuid[]) FROM finished RETURNING id`,
    [...args, done, failed],
  );
  return done && rows.length > 0;
}
