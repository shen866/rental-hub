import type { EntityManager } from 'typeorm';
import { businessContext } from './business-context';

/** 在写入事务中锁定公寓内的请求编号。 */
export async function requestRecordId(
  manager: EntityManager,
  kind:
    | 'maintenance_work_orders'
    | 'bookings'
    | 'bills'
    | 'key_records'
    | 'expenses'
    | 'room_deposits',
  requestId: string,
) {
  if (!businessContext.getStore()) throw new Error('请求编号需要公寓上下文');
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
