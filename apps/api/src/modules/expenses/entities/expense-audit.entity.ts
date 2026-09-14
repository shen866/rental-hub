import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('expense_audits')
export class ExpenseAudit {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') expenseId: string;
  @Column({ type: 'uuid', nullable: true }) operatorId: string | null;
  @Column() action: string;
  @Column() reason: string;
  @Column('jsonb') before: Record<string, unknown>;
  @Column('jsonb') after: Record<string, unknown>;
  @CreateDateColumn() createdAt: Date;
}
