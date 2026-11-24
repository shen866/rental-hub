import { In } from 'typeorm';
import { LeaseContractStatus } from '../dto/lease-response.dto';
import { Lease, LeaseStatus } from '../entities/lease.entity';

/** 对外交割与解约分别展示，退租任务进度单独返回。 */
export function presentLease<T extends Pick<Lease, 'status' | 'endDate'>>(
  lease: T,
) {
  const status =
    lease.status === LeaseStatus.HANDED_OVER
      ? LeaseContractStatus.HANDED_OVER
      : [
            LeaseStatus.TERMINATED,
            LeaseStatus.TERMINATED_EARLY,
            LeaseStatus.VOID,
            LeaseStatus.RENEWED,
            LeaseStatus.DRAFT,
          ].includes(lease.status)
        ? LeaseContractStatus.TERMINATED
        : [LeaseStatus.EXPIRED, LeaseStatus.TERMINATING].includes(lease.status)
          ? LeaseContractStatus.PENDING_CHECKOUT
          : lease.status === LeaseStatus.RENEWING || lease.endDate === null
            ? LeaseContractStatus.RENEWING
            : LeaseContractStatus.ACTIVE;
  return {
    ...lease,
    status,
    isTerminating: lease.status === LeaseStatus.TERMINATING,
  };
}

/** 将对外合同状态映射为内部财务、结算流程的查询条件。 */
export function leaseStatusFilter(status: LeaseContractStatus) {
  switch (status) {
    case LeaseContractStatus.HANDED_OVER:
      return LeaseStatus.HANDED_OVER;
    case LeaseContractStatus.ACTIVE:
      return In([LeaseStatus.ACTIVE, LeaseStatus.PENDING_PAYMENT]);
    case LeaseContractStatus.PENDING_CHECKOUT:
      return In([LeaseStatus.EXPIRED, LeaseStatus.TERMINATING]);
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
