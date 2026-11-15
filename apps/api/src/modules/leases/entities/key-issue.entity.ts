import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';

/** 历史钥匙批次，仅用于旧资料展示和撤销兼容；新操作保存在 key_records。 */
@Entity('key_issues')
@Index(['leaseId'])
export class KeyIssue {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') leaseId: string;
  @Column('uuid', { unique: true }) depositId: string;
  @Column('int') quantity: number;
  @Column('int', { default: 0 }) returned: number;
  @Column('int', { default: 0 }) lost: number;
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  unitPrice: number;
  @CreateDateColumn() createdAt: Date;
}
