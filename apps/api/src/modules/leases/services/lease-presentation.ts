import { In } from 'typeorm';
import { LeaseContractStatus } from '../dto/lease-response.dto';
import {
  Lease,
  LeaseStatus,
  TRANSFER_OUT_STATUSES,
} from '../entities/lease.entity';

/** 结合合同生命周期及固定期限返回对外状态。 */
function contractStatusOf(lease: Pick<Lease, 'status' | 'endDate'>) {
  switch (lease.status) {
    case LeaseStatus.PENDING_START:
      return LeaseContractStatus.PENDING_START;
    case LeaseStatus.TRANSFER_OUT:
    case LeaseStatus.TRANSFER_OUT_EARLY:
      return LeaseContractStatus.TRANSFER_OUT;
    case LeaseStatus.HANDED_OVER:
      return LeaseContractStatus.HANDED_OVER;
    case LeaseStatus.TERMINATED:
    case LeaseStatus.TERMINATED_EARLY:
    case LeaseStatus.VOID:
    case LeaseStatus.RENEWED:
    case LeaseStatus.DRAFT:
      return LeaseContractStatus.TERMINATED;
    case LeaseStatus.EXPIRED:
      return LeaseContractStatus.PENDING_CHECKOUT;
    case LeaseStatus.RENEWING:
      return LeaseContractStatus.RENEWING;
    default:
      return lease.endDate === null
        ? LeaseContractStatus.RENEWING
        : LeaseContractStatus.ACTIVE;
  }
}

export function presentLease<T extends Pick<Lease, 'status' | 'endDate'>>(
  lease: T,
) {
  return { ...lease, status: contractStatusOf(lease) };
}

/** 将对外合同状态映射为内部财务、结算流程的查询条件。 */
export function leaseStatusFilter(status: LeaseContractStatus) {
  switch (status) {
    case LeaseContractStatus.TRANSFER_OUT:
      return In(TRANSFER_OUT_STATUSES);
    case LeaseContractStatus.PENDING_START:
      return LeaseStatus.PENDING_START;
    case LeaseContractStatus.HANDED_OVER:
      return LeaseStatus.HANDED_OVER;
    case LeaseContractStatus.ACTIVE:
      return In([LeaseStatus.ACTIVE, LeaseStatus.PENDING_PAYMENT]);
    case LeaseContractStatus.PENDING_CHECKOUT:
      return LeaseStatus.EXPIRED;
    case LeaseContractStatus.TERMINATED:
      return In([
        LeaseStatus.TERMINATED,
        LeaseStatus.TERMINATED_EARLY,
        LeaseStatus.RENEWED,
        LeaseStatus.VOID,
        LeaseStatus.DRAFT,
      ]);
    case LeaseContractStatus.RENEWING:
      return LeaseStatus.RENEWING;
  }
}
