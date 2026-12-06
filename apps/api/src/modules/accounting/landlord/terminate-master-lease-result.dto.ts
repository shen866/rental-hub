import { Checkout } from '../../inspections/entities/checkout.entity';
import { Settlement } from '../../checkouts/entities/settlement.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';

/** 退房结果（masterLease.terminate） */
export class TerminateMasterLeaseResultDto {
  /** 已置为 TERMINATED 的拿房合同（含公寓、房东） */
  masterLease: MasterLease;

  /** 验收单（SETTLED） */
  checkout: Checkout;

  /** 清算单（SETTLED 只读快照） */
  settlement: Settlement;
}
