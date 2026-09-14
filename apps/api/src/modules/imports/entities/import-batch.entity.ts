import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 导入批次状态 */
export enum ImportBatchStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

/** 历史数据导入批次审计表 */
@Entity('import_batches')
export class ImportBatch {
  @Column({ type: 'jsonb', nullable: true })
  options?: {
    sourceName: string;
    /** 数据截止日：旧台账收款快照锚点与计费接续默认起点 */
    cutoffDate: string;
    mode: 'INITIAL' | 'SUPPLEMENT';
  } | null;

  @Column({ type: 'varchar', nullable: true })
  contextHash?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  warnings?: Array<{ row: string; column?: string; message: string }> | null;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 导入类型 */
  @Column({ type: 'varchar', default: 'history' })
  type: string;

  /** 批次状态 */
  @Column({
    type: 'enum',
    enum: ImportBatchStatus,
    default: ImportBatchStatus.PENDING,
  })
  status: ImportBatchStatus;

  /** 原始文件存储路径或标识 */
  @Column({ type: 'varchar', nullable: true })
  filePath?: string | null;

  /** 总行数 */
  @Column({ type: 'int', default: 0 })
  totalRows: number;

  /** 成功行数 */
  @Column({ type: 'int', default: 0 })
  successRows: number;

  /** 失败行数 */
  @Column({ type: 'int', default: 0 })
  failedRows: number;

  /** 结果统计（JSON：{ apartments: 1, rooms: 2, ... }） */
  @Column({ type: 'jsonb', nullable: true })
  stats?: Record<string, number> | null;

  /** 错误明细（JSON：[{ row: '抄表记录 第5行', column: '租金', message: '...' }]） */
  @Column({ type: 'jsonb', nullable: true })
  errors?: Array<{ row: string; column?: string; message: string }> | null;

  /** 操作人 ID */
  @Column({ type: 'varchar', nullable: true })
  operatorId?: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
