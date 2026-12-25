import type { EntityManager } from 'typeorm';
import { Landlord } from './entities/landlord.entity';
function byName(manager: EntityManager, name: string) {
  return manager
    .getRepository(Landlord)
    .createQueryBuilder('l')
    .where('LOWER(l.name) = LOWER(:name)', { name });
}
export function landlordsNamed(manager: EntityManager, name: string) {
  return byName(manager, name).getMany();
}
export function landlordByName(manager: EntityManager, name: string) {
  return byName(manager, name).getOne();
}
