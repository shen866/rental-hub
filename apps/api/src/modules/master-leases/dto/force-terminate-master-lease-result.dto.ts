import { TerminateMasterLeaseResultDto } from './terminate-master-lease-result.dto';

/** 强制清退时被清退的租约 */
export class ForceTerminatedLeaseItemDto {
  /** 已退租的租约 id */
  leaseId: string;
}

/** 强制清退结果（masterLease.forceTerminate）：退房结果 + 被清退租约列表 */
export class ForceTerminateMasterLeaseResultDto extends TerminateMasterLeaseResultDto {
  /** 被逐个执行退租的租约列表 */
  terminatedLeases: ForceTerminatedLeaseItemDto[];
}
