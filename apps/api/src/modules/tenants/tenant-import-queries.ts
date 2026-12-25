import type { EntityManager } from 'typeorm';
import { Tenant } from './entities/tenant.entity';
export function sourceTenant(manager: EntityManager, id: string) {
  return manager.findOneBy(Tenant, { id });
}
export function lockImportedTenant(manager: EntityManager, id: string) {
  return manager
    .getRepository(Tenant)
    .findOneOrFail({ where: { id }, lock: { mode: 'pessimistic_write' } });
}
