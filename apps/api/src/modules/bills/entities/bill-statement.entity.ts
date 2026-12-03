import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/** 一次出账的单头；首次确认费用时与其明细在同一事务内建立。 */
@Entity('bill_statements')
export class BillStatement {
  @PrimaryColumn('uuid')
  id: string;

  @Column('uuid')
  leaseId: string;

  @Column('date')
  dueDate: Date;

  @Column({
    type: 'text',
    default: () => "('ZD-' || nextval('bill_statement_numbers')::text)",
  })
  ref: string;

  @CreateDateColumn({ type: 'timestamptz' })
  issuedAt: Date;

  @Column({ type: 'bigint', default: () => 'txid_current()', select: false })
  issueTransaction: string;
}
