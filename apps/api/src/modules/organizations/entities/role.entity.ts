import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Organization } from './organization.entity';

/** 角色：一组权限串的集合；system 为预置角色，否则归属某个组织 */
@Entity('roles')
export class Role {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 角色编码，全局唯一（预置角色为 owner/manager/readonly） */
  @Column({ unique: true })
  code: string;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  description?: string | null;

  /** 权限串数组，'*' 表示全部权限 */
  @Column('text', { array: true })
  permissions: string[];

  @Column({ default: false })
  system: boolean;

  @Column({ type: 'varchar', nullable: true })
  organizationId?: string | null;

  @ManyToOne(() => Organization, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organizationId' })
  organization?: Organization | null;

  @CreateDateColumn()
  createdAt: Date;
}
