import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum OperationAuditOutcome {
  SUCCESS = 'SUCCESS',
  FAILURE = 'FAILURE',
}

@Entity('operation_audits')
export class OperationAudit {
  @Column({ type: 'uuid', nullable: true }) apartmentId?: string | null;
  @Column({ type: 'uuid', nullable: true }) membershipId?: string | null;
  @Column({ type: 'text', nullable: true }) scope?: string | null;
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_operation_audits_action')
  @Column({ type: 'varchar', length: 100 })
  action: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: OperationAuditOutcome.SUCCESS,
  })
  outcome: OperationAuditOutcome;

  @Index('IDX_operation_audits_actorId')
  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  targetType: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  targetId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  details: Record<string, unknown> | null;

  @Index('IDX_operation_audits_createdAt')
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
