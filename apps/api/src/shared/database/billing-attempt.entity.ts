import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 每个合同/租约独立的出账执行记录；失败可被后续幂等重试解决。 */
@Entity('billing_attempts')
@Index('IDX_billing_attempt_pending', ['side', 'resolvedAt'])
export class BillingAttempt {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() side: string;
  @Column('uuid') targetId: string;
  @Column('date') throughDate: string;
  @Column({ type: 'text', array: true, default: '{}' }) generatedIds: string[];
  @Column({ type: 'varchar', nullable: true }) error: string | null;
  @Column({ type: 'timestamptz', nullable: true }) resolvedAt: Date | null;
  @CreateDateColumn() createdAt: Date;
}
