import { ApiProperty } from '@nestjs/swagger';
import { Check, Column, Entity, PrimaryColumn } from 'typeorm';

export class HandoverBill {
  ref: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  amount: number | null;
  paidAmount: number;
  status: string;
}

export class HandoverLease {
  leaseRef: string;
  roomNo: string;
  tenantName: string | null;
  status: string;
  roomDeposit: number;
  keyDeposit: number;
  unallocatedAmount: number;
  bills: HandoverBill[];
}

/** 确认交割当时的管理档案，历史应收及核销保留原账期。 */
@Entity('management_handovers')
@Check('CHK_handover_note', "note IS NULL OR note ~ '[^[:space:]]'")
export class ManagementHandover {
  @PrimaryColumn('uuid') masterLeaseId: string;
  @Column('text') recipient: string;
  @ApiProperty({ type: String, nullable: true })
  @Column('text', { nullable: true })
  note: string | null;
  @Column('uuid') operatorId: string;
  @Column('timestamptz') handedOverAt: Date;
  @Column('jsonb') leases: HandoverLease[];
}
