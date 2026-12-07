import { startOfDay } from '../../../common/utils/date.util';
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
  billingAnchorDate?: Date,
  reopenDate?: Date,
  timeline?: {
    changes: NonNullable<Lease['rentChanges']>;
    endDate: string | null;
  },
) {
  const id = locked.id;
  const history = manager.getRepository(LeaseAmendment);
  if ((locked.termsVersionId ?? id) === input.versionId) {
    await manager.getRepository(Lease).update(id, {
      billingAnchorDate,
      nextBillingDate: reopenDate,
      rentAmount: after.rentAmount,
      rentCycle: after.rentCycle,
      depositAmount: after.depositAmount,
      startDate: after.startDate
        ? startOfDay(after.startDate).toDate()
        : undefined,
      rentChanges: timeline?.changes,
      endDate: timeline
        ? timeline.endDate
          ? startOfDay(timeline.endDate).toDate()
          : null
        : undefined,
      signedEndDate:
        input.versionId === id && before.endDate !== after.endDate
          ? after.endDate
            ? startOfDay(after.endDate).toDate()
            : null
          : undefined,
      paymentDay: after.paymentDay,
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
