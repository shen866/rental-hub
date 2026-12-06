import {
  Column,
  VirtualColumn,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ApiHideProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Lease } from './lease.entity';

/** 租约合同照片归属侧：租客持有的合同 / 房东（业主）持有的合同 */
export enum LeaseContractSide {
  TENANT = 'TENANT',
  LANDLORD = 'LANDLORD',
}

/**
 * 租约合同照片：租约的纸质合同影像件，按归属侧（租客侧/房东侧）分组保存。
 * 文件内容以 bytea 直接入库（无独立对象存储），下载/预览走专用端点。
 */
@Entity('lease_contracts')
@Index('IDX_lease_contracts_lease_side', ['leaseId', 'side'])
export class LeaseContract {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  leaseId: string;

  @ApiPropertyOptional({ enum: LeaseContractSide, description: '合同归属侧' })
  @Column({ type: 'enum', enum: LeaseContractSide })
  side: LeaseContractSide;

  /** 原始文件名（留痕展示用） */
  @Column({ type: 'varchar' })
  originalName: string;

  /** 图片 MIME 类型（image/jpeg | image/png | image/webp） */
  @Column({ type: 'varchar' })
  contentType: string;

  /** 文件字节数 */
  @VirtualColumn({
    type: 'int',
    query: (contract) => `octet_length(${contract}.data)`,
  })
  size: number;

  /** 文件内容；select: false —— 列表/详情不加载，仅预览端点显式取出；不出现在 API 契约 */
  @ApiHideProperty()
  @Column({ type: 'bytea', select: false })
  data: Buffer;

  @ManyToOne(() => Lease, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'leaseId',
    foreignKeyConstraintName: 'FK_lease_contracts_lease',
  })
  lease: Lease;

  @CreateDateColumn()
  createdAt: Date;
}
