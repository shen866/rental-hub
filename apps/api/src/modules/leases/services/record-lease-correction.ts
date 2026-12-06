import type { EntityManager } from 'typeorm';
import { Lease } from '../entities/lease.entity';
import { LeaseAmendment } from '../entities/lease-amendment.entity';
import type {
  ConfirmLeaseCorrectionDto,
  CorrectableTermsDto,
} from '../dto/lease-correction.dto';
import { replaceLeaseFees } from './leases.service';

/** 保存选定版本的更正；只有当前版本影响生效中的条款。 */
export async function recordLeaseCorrection(
  manager: EntityManager,
  locked: Lease,
  input: ConfirmLeaseCorrectionDto,
  before: CorrectableTermsDto,
  after: CorrectableTermsDto,
  operatorId: string,
  requestHash: string,
  hasStatement: boolean,
) {
  const id = locked.id;
  const history = manager.getRepository(LeaseAmendment);
  if ((locked.termsVersionId ?? id) === input.versionId) {
    await manager.getRepository(Lease).update(id, {
      rentAmount: after.rentAmount,
      waterUnitPrice: after.waterUnitPrice,
      powerUnitPrice: after.powerUnitPrice,
      note: after.note || null,
    });
    if (JSON.stringify(before.fees) !== JSON.stringify(after.fees))
      await replaceLeaseFees(manager, id, after.fees);
  }
  const reason = input.reason.trim();
  await history.save({
    id: input.requestId,
    leaseId: id,
    before: { ...before },
    after: { ...after },
    operatorId,
    correction: {
      versionId: input.versionId,
      reason,
      requestHash,
      statementId: hasStatement ? input.requestId : undefined,
    },
  });
}
