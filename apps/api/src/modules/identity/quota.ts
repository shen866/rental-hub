import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { QuotaDto } from './dto/access.dto';

/** 新建和接收所有权共用用户锁。锁后按当前所有者统计，停用仍占用。 */
export async function reserveOwnership(
  manager: EntityManager,
  id: string,
  incomingApartment?: string,
) {
  await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,2))', [
    id,
  ]);
  const [quota] = await manager.query<
    (QuotaDto & { owned: number; ownedRooms: number })[]
  >('SELECT * FROM effective_quotas WHERE id=$1', [id]);
  if (!quota) throw new ForbiddenException('账号不可用');
  if (quota.apartments >= 0 && quota.owned >= quota.apartments)
    throw new ConflictException('已达到公寓数量上限，请联系系统管理员');
  if (incomingApartment && quota.rooms >= 0) {
    const [usage] = await manager.query<{ roomCount: number }[]>(
      'SELECT "roomCount" FROM apartment_usage WHERE "apartmentId"=$1',
      [incomingApartment],
    );
    if (usage.roomCount > Math.max(0, quota.rooms - quota.ownedRooms))
      throw new ConflictException('接收方的剩余房间额度不足，无法接收整栋公寓');
  }
  return quota;
}

/** 邀请不预占名额，接受前在公寓写锁内再次检查。 */
export async function checkMemberLimit(manager: EntityManager, id: string) {
  const [usage] = await manager.query<
    { members: number; memberCount: number }[]
  >(
    'SELECT members,"memberCount" FROM apartment_usage WHERE "apartmentId"=$1',
    [id],
  );
  if (usage.members >= 0 && usage.memberCount >= usage.members)
    throw new ConflictException('已达到成员数量上限，请联系系统管理员');
}
