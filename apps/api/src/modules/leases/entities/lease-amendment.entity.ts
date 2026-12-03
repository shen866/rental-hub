import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('lease_amendments')
export class LeaseAmendment {
  /** 录入更正关联的条款版本及请求指纹，旧记录均为续约。 */
  @Column({ type: 'jsonb', nullable: true })
  correction?: {
    versionId: string;
    reason: string;
    statementId?: string;
    requestHash: string;
  } | null;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  leaseId: string;

  @Column({ type: 'jsonb' })
  before: Record<string, unknown>;

  @Column({ type: 'jsonb' })
  after: Record<string, unknown>;

  @Column({ type: 'uuid' })
  operatorId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
