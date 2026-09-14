import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 账单变更事实：调整前后金额/条目、操作者与原因均不可覆盖。 */
@Entity('bill_audits')
@Index('IDX_bill_audits_bill_created', ['billId', 'createdAt'])
export class BillAudit {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') billId: string;
  @Column() action: string;
  @Column({ type: 'uuid', nullable: true }) operatorId: string | null;
  @Column() reason: string;
  @Column('jsonb') before: Record<string, unknown>;
  @Column('jsonb') after: Record<string, unknown>;
  @CreateDateColumn() createdAt: Date;
}
