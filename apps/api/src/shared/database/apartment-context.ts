import type { EntityManager } from 'typeorm';

/** 仅在调用方事务中绑定已核验的公寓，提交和回滚时均由 PostgreSQL 清除。 */
export async function bindApartment(
  manager: EntityManager,
  apartmentId: string,
) {
  if (!manager.queryRunner?.isTransactionActive)
    throw new Error('公寓上下文需要活动事务');
  await manager.query("SELECT set_config('app.apartment_id',$1,true)", [
    apartmentId,
  ]);
}
