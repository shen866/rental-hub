import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import { WorkbookReviewDto } from '../dto/workbook-preview.dto';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  MigrationBatchResult,
  MigrationBatchRows,
} from '../types/migration-batch.type';
import type {
  ImportRowError,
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
 * 现行唯一入口为 MIGRATION（单 Excel 四张业务工作表）。
 */
export enum ImportBatchKind {
  TENANT_HISTORY = 'TENANT_HISTORY',
  APARTMENT_MASTER_LEASE = 'APARTMENT_MASTER_LEASE',
  MIGRATION = 'MIGRATION',
}

/** 迁入批次：一个 Excel 一个批次，提交前可在线编辑，提交即启用经营；按工作表记录行数据 */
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
  @Column({ type: 'varchar' })
  fileName: string;

  /** 批次状态 */
  @Column({
    type: 'enum',
    enum: ImportBatchStatus,
    default: ImportBatchStatus.PENDING,
  })
  status: ImportBatchStatus;

  /** 待提交批次按工作表记录待迁入数据。 */
  @Column({ type: 'jsonb', nullable: true })
  rows: MigrationBatchRows | null;

  @ApiHideProperty()
  @Column({ type: 'bytea', nullable: true, select: false })
  sourceFile?: Buffer | null;

  @ApiProperty({ type: () => WorkbookReviewDto, nullable: true })
  @Column({ type: 'jsonb', nullable: true })
  workbookReview: WorkbookReviewDto | null;

  /** 最近一次校验的错误（定位到行与字段） */
  @Column({ type: 'jsonb', nullable: true })
  errors: ImportRowError[] | null;

  /** 自动规则的提示（待补录租客、转不定期租约等） */
  @Column({ type: 'jsonb', nullable: true })
  warnings: ImportRowWarning[] | null;

  /** 提交后按工作表记录迁入结果。 */
  @Column({ type: 'jsonb', nullable: true })
  result: MigrationBatchResult | null;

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
