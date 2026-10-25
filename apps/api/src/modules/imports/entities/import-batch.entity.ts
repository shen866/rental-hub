import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  ApartmentImportOutcome,
  ApartmentImportRow,
} from '../types/apartment-row.type';
import type {
  MigrationBatchResult,
  MigrationBatchRows,
} from '../types/migration-batch.type';
import type {
  ImportBatchRow,
  ImportRowError,
  ImportRowOutcome,
  ImportRowWarning,
} from '../types/history-row.type';

/** 导入批次状态：待提交（可继续办理或清除）/ 已迁入；FAILED 为存量状态 */
export enum ImportBatchStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

/**
 * 迁入类型。存量批次保留 TENANT_HISTORY / APARTMENT_MASTER_LEASE 记录，
 * 现行唯一入口为 MIGRATION（单 Excel 双工作表：公寓台账 + 租约台账）。
 */
export enum ImportBatchKind {
  TENANT_HISTORY = 'TENANT_HISTORY',
  APARTMENT_MASTER_LEASE = 'APARTMENT_MASTER_LEASE',
  MIGRATION = 'MIGRATION',
}

/** 迁入批次：一个 Excel 一个批次，提交前可在线编辑，提交即启用经营；行结构按 kind 解释 */
@Entity('import_batches')
export class ImportBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * 迁入类型：决定行结构、校验规则与提交动作。
   * 现行入口一律显式写入 MIGRATION；列缺省值保持 TENANT_HISTORY
   * （PG 不允许在同一事务内使用新枚举值，改缺省值需独立维护，收益为零）。
   */
  @Column({
    type: 'enum',
    enum: ImportBatchKind,
    default: ImportBatchKind.TENANT_HISTORY,
  })
  kind: ImportBatchKind;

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

  /** 待提交批次的行数据；现行合并批次为双工作表结构，旧版单表批次为行数组 */
  @Column({ type: 'jsonb', nullable: true })
  rows: ImportBatchRow[] | ApartmentImportRow[] | MigrationBatchRows | null;

  /** 最近一次校验的错误（定位到行与字段） */
  @Column({ type: 'jsonb', nullable: true })
  errors: ImportRowError[] | null;

  /** 自动规则的提示（占位租客、转不定期租约等） */
  @Column({ type: 'jsonb', nullable: true })
  warnings: ImportRowWarning[] | null;

  /** 提交迁入后的逐行结果；现行合并批次为双工作表结构，旧版单表批次为结果数组 */
  @Column({ type: 'jsonb', nullable: true })
  result:
    ImportRowOutcome[] | ApartmentImportOutcome[] | MigrationBatchResult | null;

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
