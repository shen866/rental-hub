import type { EntityManager } from 'typeorm';
import { businessContext } from './business-context';

/** 在写入事务中锁定公寓内的请求编号。旧版单组织库仍按原始主键重放。 */
export async function requestRecordId(
  manager: EntityManager,
  kind: 'bookings' | 'bills' | 'key_records',
  requestId: string,
) {
  if (!businessContext.getStore()) return requestId;
  if (!manager.queryRunner?.isTransactionActive)
    throw new Error('请求编号必须和业务记录一起提交');
  const [record] = await manager.query<{ id: string }[]>(
    `INSERT INTO apartment_request_records (kind,"requestId") VALUES ($1,$2)
     ON CONFLICT ("scopeId",kind,"requestId") DO UPDATE SET "requestId"=EXCLUDED."requestId"
     RETURNING "recordId" AS id`,
    [kind, requestId],
  );
  return record.id;
}
