import { EntityManager } from 'typeorm';
import { ManagementHandover } from '../entities/management-handover.entity';

export function archiveHandover(
  manager: EntityManager,
  archive: ManagementHandover,
) {
  return manager.getRepository(ManagementHandover).save(archive);
}
