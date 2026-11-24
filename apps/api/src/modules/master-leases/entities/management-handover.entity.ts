import { Column, Entity, PrimaryColumn } from 'typeorm';

export class HandoverBill {
  ref: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  amount: number;
  paidAmount: number;
  status: string;
}

export class HandoverLease {
  leaseRef: string;
  roomNo: string;
  tenantName: string;
  status: string;
  roomDeposit: number;
  keyDeposit: number;
  unallocatedAmount: number;
  bills: HandoverBill[];
}

/** 确认交割当时的管理档案，历史应收及核销保留原账期。 */
@Entity('management_handovers')
export class ManagementHandover {
  @PrimaryColumn('uuid') masterLeaseId: string;
  @Column('text') recipient: string;
  @Column('text') note: string;
  @Column('uuid') operatorId: string;
  @Column('timestamptz') handedOverAt: Date;
  @Column('jsonb') leases: HandoverLease[];
}
