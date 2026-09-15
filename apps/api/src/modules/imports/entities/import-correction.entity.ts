import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 错误行在线修正覆盖层：文件仍是事实源，
 * 此处按 batchId + sheetName + rowNumber + field 行级唯一记录覆盖值，
 * 预览试跑、refresh 重校验、confirm 正式导入三处解析后统一套用。
 */
@Entity('import_corrections')
@Index('IDX_import_corrections_batch', ['batchId'])
@Unique('UQ_import_corrections_cell', [
  'batchId',
  'sheetName',
  'rowNumber',
  'field',
])
export class ImportCorrection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  batchId: string;

  /** 内部业务工作表名（租约台账/历史账单/抄表记录） */
  @Column()
  sheetName: string;

  @Column({ type: 'int' })
  rowNumber: number;

  /** 行字段名（列定义中的 field） */
  @Column()
  field: string;

  /** 覆盖后的原值（jsonb，含 null） */
  @Column({ type: 'jsonb' })
  value: unknown;

  @Column({ type: 'uuid' })
  operatorId: string;

  @Column({ type: 'varchar', nullable: true })
  reason: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
