import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Role } from '../../roles/entities/role.entity';

/** 用户账号 */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 登录手机号，全局唯一 */
  @Column({ unique: true })
  phone: string;

  @Column()
  username: string;

  @Column()
  passwordHash: string;

  /** 关联角色（独立部署模式下，角色为系统全局配置） */
  @Column({ nullable: true })
  roleId?: string | null;

  @ManyToOne(() => Role, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'roleId' })
  role?: Role | null;

  /** 密码最后修改时间，早于该时间签发的 JWT 一律失效 */
  @Column({ type: 'timestamptz', nullable: true })
  passwordChangedAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
