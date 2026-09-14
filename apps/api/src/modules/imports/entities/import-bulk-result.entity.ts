import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 批量操作逐项结果；进程中断后仍能查询已提交项和未完成项。 */
@Entity('import_bulk_results')
@Index('IDX_import_bulk_run', ['runId', 'createdAt'])
export class ImportBulkResult {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') runId: string;
  @Column('uuid') leaseId: string;
  /** 逐账单批量操作（如核实期初已收）的结果回指账单；按租约的批量操作留空 */
  @Column({ type: 'uuid', nullable: true }) billId: string | null;
  @Column('uuid') operatorId: string;
  @Column() action: string;
  @Column() status: string;
  @Column({ type: 'varchar', nullable: true }) error: string | null;
  @CreateDateColumn() createdAt: Date;
}
