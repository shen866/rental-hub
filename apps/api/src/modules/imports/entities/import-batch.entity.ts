import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  ImportBatchRow,
  ImportRowError,
  ImportRowOutcome,
  ImportRowWarning,
} from '../types/history-row.type';

/** 导入批次状态：待提交（可继续办理或清除）/ 已迁入 */
export enum ImportBatchStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
}

/** 历史租约迁入批次：一个 Excel 一个批次，提交前可在线编辑，提交即启用经营 */
@Entity('import_batches')
export class ImportBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 来源文件名，同时作为迁入资料的来源标识 */
  @Column({ type: 'varchar', default: '历史批次' })
  fileName: string;

  /** 批次状态 */
  @Column({
    type: 'enum',
    enum: ImportBatchStatus,
    default: ImportBatchStatus.PENDING,
  })
  status: ImportBatchStatus;

  /** 待提交批次的行数据（解析后的模板行）；旧版已完成批次无行数据 */
  @Column({ type: 'jsonb', nullable: true })
  rows: ImportBatchRow[] | null;

  /** 最近一次校验的错误（定位到行与字段） */
  @Column({ type: 'jsonb', nullable: true })
  errors: ImportRowError[] | null;

  /** 自动规则的提示（占位租客、转不定期租约等） */
  @Column({ type: 'jsonb', nullable: true })
  warnings: ImportRowWarning[] | null;

  /** 提交迁入后的逐行结果（含系统生成编号） */
  @Column({ type: 'jsonb', nullable: true })
  result: ImportRowOutcome[] | null;

  /** 总行数 */
  @Column({ type: 'int', default: 0 })
  totalRows: number;

  /** 未通过校验的行数 */
  @Column({ type: 'int', default: 0 })
  failedRows: number;

  /** 操作人 ID */
  @Column({ type: 'varchar', nullable: true })
  operatorId?: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
