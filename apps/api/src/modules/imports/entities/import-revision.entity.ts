import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 暂存数据纠错和撤销的不可覆盖版本。 */
@Entity('import_revisions')
@Index('IDX_import_revision_lease', ['leaseId', 'createdAt'])
export class ImportRevision {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') leaseId: string;
  @Column('int') version: number;
  @Column() action: string;
  @Column('uuid') operatorId: string;
  @Column() reason: string;
  @Column('jsonb') before: Record<string, unknown>;
  @Column('jsonb') after: Record<string, unknown>;
  @CreateDateColumn() createdAt: Date;
}
