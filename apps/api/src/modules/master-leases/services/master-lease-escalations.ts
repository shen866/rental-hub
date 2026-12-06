import type { DeepPartial, EntityManager } from 'typeorm';
import {
  MasterLease,
  type MasterLeaseEscalation,
} from '../entities/master-lease.entity';

export type MasterLeaseTerms = Omit<DeepPartial<MasterLease>, 'escalations'> & {
  escalations?: MasterLeaseEscalation[];
};

/** 签约和迁入在各自事务内创建合同及全部递增条款，同周期档位按录入顺序执行。 */
export async function insertMasterLease(
  manager: EntityManager,
  input: MasterLeaseTerms,
) {
  const { escalations = [], ...terms } = input;
  const repo = manager.getRepository(MasterLease);
  const lease = await repo.save(repo.create(terms));
  if (escalations.length)
    await manager.query(
      `INSERT INTO master_lease_escalations ("masterLeaseId",position,"startCycle",type,value)
      SELECT $1, position, (item->>'startCycle')::integer, item->>'type', (item->>'value')::numeric
      FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY e(item,position)`,
      [lease.id, JSON.stringify(escalations)],
    );
  lease.escalations = escalations;
  return lease;
}
