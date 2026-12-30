import { ApiProperty } from '@nestjs/swagger';
import {
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum TenantProfileStatus {
  PENDING = 'PENDING',
  COMPLETE = 'COMPLETE',
}

export function tenantProfileStatus(name: string | null) {
  return name?.trim()
    ? TenantProfileStatus.COMPLETE
    : TenantProfileStatus.PENDING;
}

/** 租客：组织维度管理的租户档案 */
@Entity('tenants')
@Check(
  'CHK_tenant_profile_fields',
  `("profileStatus" = 'COMPLETE') = (name IS NOT NULL)`,
)
export class Tenant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', nullable: true })
  @ApiProperty({ type: String, nullable: true })
  name: string | null;

  @Column({ type: 'varchar', nullable: true })
  @ApiProperty({ type: String, nullable: true })
  phone: string | null;

  /** 身份证号（可选） */
  @Column({ type: 'varchar', nullable: true })
  idNumber?: string | null;

  @Column({ type: 'varchar', nullable: true })
  emergencyContact?: string | null;

  /** 租客资料补录状态 */
  @Column({ type: 'varchar', default: TenantProfileStatus.COMPLETE })
  profileStatus: TenantProfileStatus;

  /** 由历史导入新建时记录批次；managedAt 为空时仅在导入模块可见。 */
  @Column({ type: 'varchar', nullable: true })
  importBatchId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  managedAt?: Date | null;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
