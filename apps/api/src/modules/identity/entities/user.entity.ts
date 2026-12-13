import { ApiHideProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  ManyToMany,
  JoinTable,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Role } from './role.entity';

/** 用户账号 */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 登录账号，全局唯一 */
  @Column({ unique: true })
  account: string;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column()
  username: string;

  @Column({ select: false })
  passwordHash: string;

  /** 关联角色（独立部署模式下，角色为系统全局配置） */
  @Column({ nullable: true })
  roleId?: string | null;

  @ManyToOne(() => Role, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'roleId' })
  role?: Role | null;

  @ManyToMany(() => Role)
  @JoinTable({
    name: 'user_additional_roles',
    joinColumn: { name: 'userId' },
    inverseJoinColumn: { name: 'roleId' },
  })
  additionalRoles?: Role[];

  /** 停用或改密时递增，重新启用后旧会话仍然失效。 */
  @ApiHideProperty()
  @Column({ default: 0, select: false })
  sessionVersion: number;

  /** 密码最后修改时间，早于该时间签发的 JWT 一律失效 */
  @Column({ type: 'timestamptz', nullable: true })
  passwordChangedAt?: Date | null;

  /** 停用时间；非空时禁止登录并立即使既有 JWT 失效 */
  @Column({ type: 'timestamptz', nullable: true })
  disabledAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
