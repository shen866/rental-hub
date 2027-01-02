import type { EntityManager } from 'typeorm';
import { bindApartment } from '../../shared/database/apartment-context';
import { APARTMENT_ROLE_PRESETS } from './roles.service';

/** 只同步预置岗位的规范权限，保留已分配的岗位编号。 */
export async function syncApartmentRoles(
  manager: EntityManager,
  apartmentId: string,
) {
  for (const role of APARTMENT_ROLE_PRESETS) {
    await manager.query(
      `INSERT INTO apartment_roles ("apartmentId",code,name,permissions,system) VALUES ($1,$2,CASE WHEN EXISTS(SELECT FROM apartment_roles WHERE "apartmentId"=$1 AND name=$3 AND code<>$2 AND "retiredAt" IS NULL) THEN $3||' · '||$2 ELSE $3 END,$4,true)
   ON CONFLICT ("apartmentId",code) DO UPDATE SET name=excluded.name, permissions=excluded.permissions,"retiredAt"=NULL
   WHERE apartment_roles.system AND (apartment_roles.name<>excluded.name OR apartment_roles.permissions<>excluded.permissions OR apartment_roles."retiredAt" IS NOT NULL)`,
      [apartmentId, role.code, role.name, role.permissions],
    );
  }
}

/** 新建与存量样例共用初始化事务。只使用明确指定的所有者，不继承账号全局岗位。 */
export async function initializeApartmentAccess(
  manager: EntityManager,
  apartmentId: string,
  ownerId: string,
  requestId: string,
  key: string,
) {
  await bindApartment(manager, apartmentId);
  const [owner] = await manager.query<{ id: string }[]>(
    `INSERT INTO apartment_members ("apartmentId","userId") SELECT $1,id FROM users WHERE id=$2 AND "disabledAt" IS NULL AND "activatedAt" IS NOT NULL RETURNING id`,
    [apartmentId, ownerId],
  );
  if (!owner) throw new Error('所有者账号不可用');
  await manager.query(
    'INSERT INTO apartment_access ("apartmentId","ownerMembershipId","createdBy","requestId","requestDigest") VALUES ($1,$2,$3,$4,$5)',
    [apartmentId, owner.id, ownerId, requestId, key],
  );
  await manager.query(
    'INSERT INTO apartment_settings ("apartmentId") VALUES ($1)',
    [apartmentId],
  );
  await manager.query(
    'INSERT INTO fee_types (name) SELECT name FROM apartment_fee_defaults ON CONFLICT DO NOTHING',
  );
  await syncApartmentRoles(manager, apartmentId);
  await manager.query(
    `INSERT INTO apartment_member_roles SELECT $1,$2,id,true FROM apartment_roles WHERE "apartmentId"=$1 AND code='administrator' AND system`,
    [apartmentId, owner.id],
  );
  return owner.id;
}
