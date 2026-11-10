import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('lease_amendments')
export class LeaseAmendment {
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
